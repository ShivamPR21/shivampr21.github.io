import './labs';
import { bookContents, heading, partStarts, revealPosition } from './contents';
import { stopBar, positionBar, positionTools, closeActions } from './turnbar';
import { resetMap, paintMap } from './chapter-map';
import { showShare } from './share';
import { bookIDs, books, readingPages, resolvePage, type OpenBook, type Book } from '../../lib/ashby';
import { askForCopy, clearAccess } from './access';
import { load, save, notebook, toast } from './notebook';
import { search } from './search';
import type { PDFDocumentProxy } from 'pdfjs-dist';

type Mode = 'book' | 'guide' | 'text';
type Spot = { id: Book; page: number; mode: Mode };
const el = (id: string) => document.getElementById(id)!;
const button = (id: string) => el(id) as HTMLButtonElement;
const panel = el('panel') as HTMLDialogElement;
const pageInput = el('page') as HTMLInputElement;
const surface = el('surface');
const openEditions = document.documentElement.dataset.intro === 'yes';
const startTitle = document.title;
const scans: Partial<Record<OpenBook,Promise<PDFDocumentProxy>>> = {};
let brain: PDFDocumentProxy | undefined;
let privateText: Record<string,string> | undefined;
const diagram = el('illustration') as HTMLDetailsElement;
let openPlate = '';
async function showPlate(id:Book, index:number) {
  const key = id + index;
  if (openPlate === key) return;
  openPlate = key;
  const typeset = await import('./typeset');
  if (openPlate === key) await typeset.draw(id,index);
}
let active: Spot | undefined;
let version = 0;
let idle: number;
let expires = 0;
const idleLimit = 15 * 60 * 1000;
const zoom = {book:1, guide:1, text:1, ...load('zoom',{})};
const hash = (id: Book, page:number, mode: Mode) => '#' + id + '/' + page + '/' + mode;
const two = (n: number) => String(n).padStart(2,'0');

function openScan(id:OpenBook) {
  return scans[id] ??= (async () => {
    const pdf = await import('./pdf');
    const response = await fetch('/ashby/edition/' + id + '.pdf', {mode:'same-origin'});
    if (!response.ok) throw new Error('Archive unavailable.');
    return pdf.openPDF(id,new Uint8Array(await response.arrayBuffer()));
  })().catch(e => { delete scans[id]; throw e; });
}
function focusReading(enabled: boolean) {
  if (enabled === document.documentElement.classList.contains('immersive')) return;
  const column=el('reading-column');
  const offset=column.getBoundingClientRect().top;
  document.documentElement.classList.toggle('immersive',enabled);
  positionTools(enabled);
  if (!enabled && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  if (window.scrollY && offset < 0) window.scrollBy(0,column.getBoundingClientRect().top-offset);
  else window.scrollTo(0,0);
  el(enabled ? 'actions-trigger' : 'expand').focus({preventScroll:true});
}
el('expand').onclick = () => {
  focusReading(true);
  // Also support a clean reading layout in browsers without Fullscreen API support.
  if (document.fullscreenEnabled) {
    void document.documentElement.requestFullscreen({navigationUI:'hide'}).catch(() => {});
  }
};
el('exit-full').onclick = () => focusReading(false);
document.addEventListener('fullscreenchange',() => {
  if (!document.fullscreenElement) focusReading(false);
});

function lock() {
  clearTimeout(idle);
  expires = 0;
  if (brain) {
    comparison = undefined;
    resetMap();
    void brain.loadingTask.destroy();
    brain = undefined;
    privateText = undefined;
    el('prose').replaceChildren();
    el('raw-md').replaceChildren();
    el('results').replaceChildren();
    (el('query') as HTMLInputElement).value = '';
    surface.replaceChildren();
  }
  el('forget-file').hidden = true;
}
function expire() {
  if (!brain) return;
  lock();
  void display();
  toast('Book locked after 15 minutes of inactivity.');
}
function refreshLock() {
  if (!brain) return;
  if (expires && Date.now() >= expires) return expire();
  if (document.hidden && expires) return;
  expires = Date.now() + idleLimit;
  clearTimeout(idle);
  idle = window.setTimeout(expire, idleLimit);
}
// Suspended mobile tabs can resume long after the timer was due.
document.addEventListener('visibilitychange', () => {
  if (expires && Date.now() >= expires) expire();
});
for (const event of ['keydown','scroll','pointerdown','touchstart']) {
  window.addEventListener(event,refreshLock,{passive:true});
}
window.addEventListener('pagehide', () => { ++version; lock(); clearAccess(); });
window.addEventListener('pageshow', e => { if (e.persisted) void display(); });
el('forget-file').onclick = () => { lock(); void display(); };

const panelNames = {share:'Share', labs:'Experiments', saved:'Notebook', chapters:'Contents', writing:'Page note', search:'Search', sources:'Sources & rights'};
type Panel = keyof typeof panelNames;
const notes = notebook(openPanel);
const startSearch = search(openEditions, () => privateText);
function openPanel(id: Panel) {
  closeActions();
  const cancel = el('get-copy').querySelector<HTMLButtonElement>('[data-cancel]');
  if (cancel && !cancel.hidden) cancel.click();
  for (const name of Object.keys(panelNames)) el(name).hidden = name !== id;
  el('panel-title').textContent = panelNames[id];
  if (id === 'saved') notes.list();
  if (id === 'share') showShare(active?.id,active?.page,active?.mode);
  panel.showModal();
  panel.scrollTop = 0;
  if (id === 'search') startSearch();
}
document.querySelectorAll<HTMLElement>('[data-panel]').forEach(b => {
  b.onclick = () => openPanel(b.dataset.panel as Panel);
});
el('close').onclick = () => panel.close();
panel.addEventListener('click', event => {
  const target = event.target as HTMLElement;
  if (target.closest('.row')) panel.close();
  if (target === panel) {
    const r = panel.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) panel.close();
  }
});
function contents(id: Book) {
  const mode = active?.id === id ? active.mode : id !== 'brain' && openEditions ? 'text' : 'guide';
  bookContents(id, mode, active?.id === id ? active.page : undefined);
  openPanel('chapters');
  revealPosition();
}
document.querySelectorAll<HTMLElement>('[data-contents]').forEach(b => {
  b.onclick = () => contents(b.dataset.contents as Book);
});

function updateShelf() {
  for (const id of bookIDs) {
    const last = load<Spot | null>('position-' + id, null);
    if (!last || !readingPages[id].some(l => l.page === last.page)) continue;
    if (id === 'brain' && last.mode !== 'guide') {
      const link = document.querySelector<HTMLAnchorElement>('.owner')!;
      link.href = hash(id,last.page,last.mode);
      continue;
    }
    const article = document.querySelector<HTMLElement>('[data-book='+id+']')!;
    const link = hash(id,last.page,last.mode);
    article.querySelector<HTMLAnchorElement>('.cover')!.href = link;
    article.querySelector<HTMLAnchorElement>('.start')!.href = link;
    article.querySelector<HTMLElement>('.start span')!.textContent =
      last.mode === 'guide' ? 'Resume guide' : 'Continue';
  }
}
function applyZoom() {
  if (!active) return;
  const scale = zoom[active.mode];
  button('smaller').disabled = scale <= .8;
  button('larger').disabled = scale >= 1.8;
  surface.style.setProperty('--width','min('+scale*100+'%, '+Math.round(665*scale)+'px)');
  el('reflow').style.setProperty('--zoom',String(scale));
  el('guide').style.setProperty('--zoom',String(scale));
}
function changeZoom(delta: number) {
  if (!active) return;
  const mode = active.mode;
  zoom[mode] = Math.max(.8, Math.min(1.8, Math.round((zoom[mode] + delta)*10)/10));
  applyZoom();
  save('zoom',zoom);
}
el('smaller').onclick = () => changeZoom(-.1);
el('larger').onclick = () => changeZoom(.1);
el('focus-theme').onclick = el('theme').onclick = () => {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === 'night' ? 'paper' : 'night';
  save('theme',root.dataset.theme);
};
document.documentElement.dataset.theme = load('theme','paper');

function place(spot: Spot) {
  const url = hash(spot.id, spot.page, spot.mode);
  if (!active || spot.id !== active.id) location.hash = url;
  else {
    history.replaceState(null,'',url);
    void display();
  }
}
// A comparison is temporary. Remember the text position for the return trip,
// including comparisons opened from an inline figure or a formula.
let comparison: {id:Book; page:number; y:number} | undefined;
function turnSheet(direction:number) {
  if (!direction || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const column=el('reading-column');
  column.animate([
    {transform:'perspective(1300px) translateX('+direction*13+'px) rotateY('+direction*2+'deg)',opacity:.68},
    {transform:'none',opacity:1},
  ], {duration:235,easing:'cubic-bezier(.2,.75,.25,1)'});
}
function controls(spot: Spot, chapterIndex:number) {
  const {id, page, mode} = spot;
  const isBook = mode !== 'guide';
  const chapters = books[id].chapters;
  const items = isBook ? readingPages[id] : chapters;
  const index = isBook ? items.findIndex(l => l.page === page) : chapterIndex;
  const leaf = readingPages[id].find(l => l.page === page)!;
  el('mode-book').setAttribute('aria-pressed',String(mode === 'book'));
  el('mode-text').setAttribute('aria-pressed',String(mode === 'text'));
  el('mode-text').onclick = () => { if (mode!=='text') place({...spot,mode:'text'}); };
  el('mode-guide').setAttribute('aria-pressed',String(!isBook));
  el('mode-guide').onclick = () => { if (isBook) place({...spot,mode:'guide'}); };
  const scan = mode==='book';
  el('mode-book').title = scan ? 'Return to digital text (S)' : 'Compare the original scan (S)';
  el('mode-book').querySelector('span')!.textContent = scan ? 'Back to text' : 'Scan';
  el('mode-book').onclick = () => {
    if (mode==='text') comparison={id,page,y:window.scrollY};
    place({...spot,mode:scan?'text':'book'});
  };
  const folio = el('folio');
  const locked = id==='brain' && !brain && isBook;
  folio.hidden=!isBook || locked;
  folio.classList.toggle('scan-active',scan);
  el('facsimile').before(folio);
  el('folio-number').textContent=String(page);
  el('md-source').hidden=mode!=='text' || locked;
  el('chapter-link').onclick = el('folio-contents').onclick = () => contents(id);
  const after=chapters[chapterIndex+1];
  const advance=el('next-chapter');
  advance.hidden=locked || !after || items[index+1]?.page!==after.page || scan;
  if (!advance.hidden) {
    advance.querySelector('small')!.textContent='Next · Chapter '+two(chapterIndex+2);
    advance.querySelector('strong')!.textContent=heading(id,chapterIndex+1,!isBook);
    advance.onclick=()=>place({id,mode,page:after.page});
  }
  el('open-chapter').hidden = id === 'brain' ? !brain : !openEditions;
  el('open-chapter').onclick = () => place({id,mode:'text',page:chapters[chapterIndex].page});
  el('contents').onclick = () => contents(id);
  el('jump').querySelector('label')!.textContent = isBook ? 'Page' : 'Chapter';
  pageInput.value = isBook ? leaf.label : String(chapterIndex+1);
  const max = isBook ? books[id].last : items.length;
  el('total').textContent = 'of '+max;
  if (!el('reader').querySelector<HTMLElement>('.turn')!.hidden) {
    positionBar(id,!isBook,index,page=>place({...spot,page}));
  }
  button('next').disabled = index === items.length-1;
  button('previous').disabled = index === 0;
  el('next').onclick = () => place({...spot,page:items[index+1].page});
  el('previous').onclick = () => place({...spot,page:items[index-1].page});
  pageInput.onfocus = () => pageInput.select();
  el('jump').onsubmit = event => {
    event.preventDefault();
    const value = pageInput.value.trim().toLowerCase();
    const target = isBook ? readingPages[id].find(l => l.label.toLowerCase() === value) : items[Number(value)-1];
    if (target) { pageInput.blur(); place({...spot,page:target.page}); }
    else { toast(isBook ? 'No such page in this edition. Blank pages are skipped.' : 'Choose a chapter from 1 to ' + max); pageInput.select(); }
  };
  applyZoom();
  // Shared annotations from restricted pages open alongside the public guide.
  const exact = notes.hasEntry(id,page)?.mode === 'guide';
  const notePage = isBook || exact ? page : chapters[chapterIndex].page;
  notes.bind(id,notePage,mode,isBook ? leaf.label : String(notePage));
}

async function display() {
  const ticket = ++version;
  closeActions();
  resetMap();
  const [name, number, view] = location.hash.slice(1).split('/');
  const id = name as Book;
  const leaf = bookIDs.includes(id) && resolvePage(id,Number(number));
  if (leaf && Number(number)<=0) {
    history.replaceState(null,'',hash(id,leaf.page,view==='guide'||view==='book'?view:'text'));
  }
  const returnY = comparison?.id===id && leaf && comparison.page===leaf.page && view==='text' ? comparison.y : undefined;
  if (!leaf || comparison?.id!==id || comparison.page!==leaf.page || view!=='book') comparison=undefined;
  const direction = leaf && active?.id===id && active.mode===view ? Math.sign(leaf.page-active.page) : 0;
  const wasReading = !!active;
  clearAccess();
  if (panel.open) panel.close();
  surface.replaceChildren();
  el('prose').replaceChildren();
  el('raw-md').replaceChildren();
  (el('md-source') as HTMLDetailsElement).open = false;
  diagram.hidden = true;
  diagram.open = false;
  surface.scrollLeft = 0;
  if (id !== 'brain' || !leaf) lock();
  el('library').hidden = !!leaf;
  el('reader').hidden = !leaf;
  if (!leaf) {
    stopBar();
    focusReading(false);
    active = undefined;
    el('library-link').setAttribute('aria-current','page');
    document.title = startTitle;
    updateShelf();
    if (name === 'notebook') {
      history.replaceState(null,'','#library');
      openPanel('saved');
    }
    window.scrollTo(0,0);
    return;
  }
  el('library-link').removeAttribute('aria-current');
  const book = books[id];
  const page = leaf.page;
  const mode = view === 'guide' ? 'guide' : view === 'book' ? 'book' : 'text';
  const spot: Spot = { id,page,mode };
  const needsQR = id === 'brain' && !brain;
  el('mode-text').title = needsQR ? 'Unlock the full book with a private QR' : 'Read digital text';
  el('mode-text').classList.toggle('needs-qr', needsQR);
  el('mode-text').querySelector('span')!.textContent = needsQR ? 'Unlock' : 'Text';
  const chapterIndex = Math.max(0,book.chapters.filter(c => c.page <= page).length-1);
  const chapter = book.chapters[chapterIndex];
  active = spot;
  const locked = id === 'brain' && mode !== 'guide' && !brain;
  if (!locked) save('position-'+id,spot);
  const chapterName = 'Chapter ' + two(chapterIndex+1);
  el('book-title').textContent = el('full-title').textContent = book.title;
  document.title = book.title + ' · ' + (mode !== 'guide' ? leaf.label : chapterName) + ' · Immortal Machine';
  const part = id==='cybernetics' ? partStarts.get(page) : undefined;
  const end = id==='cybernetics' && page>=273 ? (page===273?'References':page<289?'Answers':'Index') :
    id==='wiener' && page>=97 ? 'Index' : undefined;
  el('chapter').textContent=mode==='guide' ? 'Reading guide · '+chapterName :
    part || end || (id==='wiener' ? chapterName : chapterName+' · '+heading(id,chapterIndex,false));
  el('reading-column').dataset.book=id;
  el('prose').classList.toggle('chapter-start',chapter.page===page && !part);
  el('prose').classList.toggle('part-start',!!part);
  el('edition').textContent = id === 'wiener' ? 'Norbert Wiener · © 1964 Massachusetts Institute of Technology' :
    id === 'cybernetics' ? '© 1956, 1999 The Estate of W. Ross Ashby' : '© W. Ross Ashby 1960';
  el('cc-note').hidden = id !== 'wiener';
  el('share-page').title = id === 'brain' ? 'Share the public guide' : 'Share QR code';
  el('share-page').setAttribute('aria-label', el('share-page').title);
  el('archive-label').textContent = id === 'wiener' ? 'MIT Press' : 'ashby.info';
  (el('original') as HTMLAnchorElement).href = book.url + (id === 'cybernetics' ? '#page=' + leaf.sheet : '');
  (el('use-guide') as HTMLAnchorElement).href = hash(id,chapter.page,'guide');
  if (locked) { stopBar(); focusReading(false); }
  el('reflow').hidden = mode !== 'text' || locked;
  el('chapter-source').textContent = mode === 'guide' ?
    'Reading ' + book.title + ' · ' + (id === 'brain' ? 1960 : book.year) + ' · Chapter ' + (chapterIndex+1) + ', p. ' + chapter.page + ' onwards' : '';
  el('chapter-source').hidden = mode !== 'guide';
  diagram.hidden = locked || mode === 'book' || (mode === 'text' && (page !== chapter.page || id === 'wiener'));
  diagram.open = mode === 'guide';
  diagram.ontoggle = () => { if (diagram.open && !diagram.hidden) void showPlate(id,chapterIndex); };
  if (diagram.open) void showPlate(id,chapterIndex);
  el('expand').hidden = locked;
  el('facsimile').hidden = mode !== 'book' || locked;
  el('guide').hidden = mode !== 'guide';
  el('get-copy').hidden = true;
  el('forget-file').hidden = !brain;
  el('reader').querySelector<HTMLElement>('.turn')!.hidden = locked;
  controls(spot,chapterIndex);
  for (const target of ['mark','note','smaller','larger']) el(target).hidden = locked;
  window.scrollTo(0,0);
  if (!wasReading) el('book-title').focus({preventScroll:true});
  if (mode === 'guide') {
    paintMap(id,chapterIndex,page,leaf.label,true);
    turnSheet(direction);
    el('guide-title').textContent = chapter.title;
    el('intro').textContent = chapter.intro;
    el('body').replaceChildren(...chapter.body.map(text => {
      const p = document.createElement('p'); p.textContent = text; return p;
    }));
    el('question').textContent = chapter.question;
    const guide = id === 'brain' ? books.brain.chapters[chapterIndex] : null;
    const reading = guide?.reading;
    el('close-reading').hidden = !reading;
    if (reading) {
      el('excerpt').textContent = '“' + reading.quote + '”';
      el('citation').textContent = 'W. Ross Ashby, Design for a Brain (1960), §' + reading.section + ', p. ' + chapter.page;
      el('commentary').textContent = reading.commentary;
    }
    const answer = 'answer' in chapter ? chapter.answer : '';
    el('solution').hidden = !answer;
    (el('solution') as HTMLDetailsElement).open = false;
    el('answer').textContent = answer;

    el('try-lab').hidden = id === 'wiener';
    el('try-lab').onclick = () => {
      const variety = id === 'cybernetics' ? [6,7,8,9,10,11].includes(chapterIndex+1) : [10,11,15,16].includes(chapterIndex+1);
      (el('variety-lab') as HTMLDetailsElement).open = variety;
      (el('adaptation-lab') as HTMLDetailsElement).open = !variety;
      openPanel('labs');
    };
    return;
  }
  if (locked) {
    askForCopy((doc,pages) => { privateText = pages; brain = doc; refreshLock(); void display(); });
    return;
  }
  el('pdf-status').textContent = 'Opening page ' + leaf.label + '…';
  try {
    if (id !== 'brain' && !openEditions) throw new Error('Use the archive');
    if (mode === 'text') {
      el('prose').textContent = 'Opening text…';
      const type = await import('./typeset');
      if (ticket !== version) return;
      const source = id === 'brain' ? privateText! : await type.publicText(id);
      if (ticket !== version) return;
      el('raw-md').textContent = source[page] || '';
      const prose = await type.pageText(source[page] || '{{scan}}', () => button('mode-book').click());
      if (ticket === version) {
        el('prose').replaceChildren(prose);
        paintMap(id,chapterIndex,page,leaf.label,false,source);
        if (returnY!==undefined) window.scrollTo(0,returnY);
        turnSheet(direction);
      }
      return;
    }
    const doc = id === 'brain' ? brain! : await openScan(id);
    const pdf = await import('./pdf');
    if (ticket !== version) return;
    const element = await pdf.renderLeaf(doc,leaf);
    if (ticket !== version) return;
    surface.replaceChildren(element);
    turnSheet(direction);
    el('pdf-status').textContent = '';
    // A scan remains usable if the companion transcription was unavailable.
    const source = id === 'brain' ? privateText :
      await import('./typeset').then(t => t.publicText(id)).catch(() => undefined);
    if (ticket === version) paintMap(id,chapterIndex,page,leaf.label,false,source);
  } catch {
    if (ticket !== version) return;
    el('reflow').hidden = true;
    el('facsimile').hidden = true;
    el('get-copy').hidden = false;
    el('privacy').hidden = true;
    el('access-title').textContent = 'Page unavailable';
    el('load-instructions').textContent = 'This page could not be displayed. Try reloading or use the chapter guide.';
    el('get-pdf').hidden = id === 'brain';
    (el('get-pdf') as HTMLAnchorElement).href = book.url + (id === 'cybernetics' ? '#page=' + leaf.sheet : '');
  }
}

document.addEventListener('keydown', event => {
  if (document.querySelector('dialog[open]') || event.metaKey || event.ctrlKey || event.altKey || (event.target as Element).matches('input,textarea,select')) return;
  if (event.key === 'Escape' && document.documentElement.classList.contains('immersive')) {
    if (closeActions()) event.preventDefault();
    else focusReading(false);
    return;
  }
  if (event.key === '/') { event.preventDefault(); openPanel('search'); }
  if (!active || el('reader').querySelector<HTMLElement>('.turn')!.hidden || event.shiftKey ||
      !window.getSelection()?.isCollapsed) return;
  if (!event.repeat && event.key.toLowerCase()==='c') { contents(active.id); return; }
  if (!event.repeat && event.key.toLowerCase()==='s' && active.mode!=='guide') { button('mode-book').click(); return; }
  const scroller = (event.target as Element).closest('#surface,pre,table,mjx-container,#equation,#chart');
  if (scroller && scroller.scrollWidth>scroller.clientWidth+1) return;
  if (event.key === 'ArrowRight') button('next').click();
  if (event.key === 'ArrowLeft') button('previous').click();
});
window.addEventListener('hashchange', event => {
  if (!new URL(event.newURL).hash.startsWith('#brain/')) lock();
  void display();
});
void display();
