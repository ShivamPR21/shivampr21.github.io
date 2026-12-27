import { bookIDs, books, readingPages, type OpenBook } from '../../lib/ashby';
import { row } from './notebook';
import type { Pages } from './typeset';

export function search(openEditions: boolean, getBrain: () => Pages | undefined) {
  const query = document.querySelector<HTMLInputElement>('#query')!;
  const results = document.getElementById('results')!;
  const status = document.getElementById('search-status')!;
  const text: Partial<Record<OpenBook,Pages>> = {};
  let indexing = false;
  const unavailable: string[] = [];
  let indexed = false;
  const update = async () => {
    const term = query.value.trim().normalize('NFKC').toLowerCase();
    results.replaceChildren();
    if (term.length < 2) {
      status.textContent = 'Search all three guides' + (openEditions ? ' and both open texts' : '') + (getBrain() ? ', including the unlocked Brain transcription.' : '.');
      return;
    }
    for (const id of bookIDs) {
      books[id].chapters.forEach((c,i) => {
        const source = Object.values(c).map(item => typeof item === 'object' ? Object.values(item).join(' ') : item).join(' ');
        if (source.toLowerCase().includes(term)) {
          results.append(row('#'+id+'/'+c.page+'/guide','Ch. '+(i+1),c.title,books[id].title+' · Guide'));
        }
      });
    }
    if (openEditions && !indexed) {
      status.textContent = 'Searching the original editions…';
      if (!indexing) {
        indexing = true;
        await Promise.all((['cybernetics','wiener'] as const).map(async id => {
          try { text[id] = await (await import('./typeset')).publicText(id); }
          catch { unavailable.push(books[id].title); }
        }));
        indexed = true;
        await update();
      }
      return;
    }
    for (const id of bookIDs) {
      const pages = id === 'brain' ? getBrain() : text[id];
      if (!pages) continue;
      for (const {page, label} of readingPages[id]) {
        const content = (pages[page] || '').replace(/\{\{scan\}\}|[#*_]/g,'').replace(/\s+/g,' ');
        const start = content.toLowerCase().indexOf(term);
        if (start < 0) continue;
        const excerpt = (start > 35 ? '…' : '') + content.slice(Math.max(0,start-35),start+70) + (content.length > start+70?'…':'');
        results.append(row('#'+id+'/'+page+'/text','p. '+label,books[id].title,excerpt));
      }
    }
    const count = results.childElementCount;
    status.textContent = count + (count === 1 ? ' match' : ' matches') + (unavailable.length ? ' · Text unavailable for ' + unavailable.join(', ') : '');
  };
  query.oninput = update;
  return () => { query.focus(); query.select(); void update(); };
}
