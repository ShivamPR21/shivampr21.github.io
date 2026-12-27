import './labs';
import { stopBar, positionBar } from './turnbar';
import { resetMap, paintMap } from './chapter-map';
import { showShare } from './share';
import { bookIDs, books, leaves, type OpenBook, type Book } from '../../lib/ashby';
import { askForCopy, clearAccess } from './access';
import { load, save, row, notebook, toast } from './notebook';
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
  document.documentElement.classList.toggle('immersive',enabled);
  el('exit-full').hidden = !enabled;
  if (!enabled && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  window.scrollTo(0,0);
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
  if (brain) {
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
function refreshLock() {
  if (!brain) return;
  clearTimeout(idle);
  idle = window.setTimeout(() => {
    lock();
    void display();
    toast('Book locked after 15 minutes of inactivity.');
  }, 15 * 60 * 1000);
}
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
  const toc = el('toc');
  const book = books[id];
  el('toc-title').textContent = book.title + ' · ' + book.chapters.length + ' chapters';
  toc.replaceChildren();
  const mode = active?.id === id ? active.mode : id !== 'brain' && openEditions ? 'text' : 'guide';
  if (mode !== 'guide') {
    if (id === 'wiener') {
      toc.append(row(hash(id,-10,mode),'—','Cover and title'));
      toc.append(row(hash(id,-3,mode),'—','Preface'));
    } else {
      toc.append(row(hash(id,leaves[id][0].page,mode),'—','Title and copyright'));
      toc.append(row(hash(id,-4,mode),'—','Preface'));
    }
  }
  book.chapters.forEach((chapter,i) => {
    const a = row(hash(id, chapter.page, mode), two(i+1), chapter.title, '', 'p. ' + chapter.page);
    if (active?.id === id && active.page >= chapter.page && active.page < (book.chapters[i+1]?.page ?? Infinity)) {
      a.setAttribute('aria-current','page');
    }
    toc.append(a);
  });
  if (mode !== 'guide' && id === 'cybernetics') {
    for (const [n,title] of [[273,'References'],[274,'Answers'],[289,'Index']] as const) {
      toc.append(row(hash(id,n,mode),'—',title,'','p. '+n));
    }
  }
  if (mode !== 'guide' && id === 'wiener') toc.append(row(hash(id,97,mode),'—','Index','','p. 97'));
  openPanel('chapters');
  toc.querySelector('[aria-current]')?.scrollIntoView({block:'nearest'});
}
document.querySelectorAll<HTMLElement>('[data-contents]').forEach(b => {
  b.onclick = () => contents(b.dataset.contents as Book);
});

function updateShelf() {
  for (const id of bookIDs) {
    const last = load<Spot | null>('position-' + id, null);
    if (!last || !leaves[id].some(l => l.page === last.page)) continue;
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
el('theme').onclick = () => {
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
function controls(spot: Spot, chapterIndex:number) {
  const {id, page, mode} = spot;
  const isBook = mode !== 'guide';
  const chapters = books[id].chapters;
  const items = isBook ? leaves[id] : chapters;
  const index = isBook ? items.findIndex(l => l.page === page) : chapterIndex;
  const leaf = leaves[id].find(l => l.page === page)!;
  el('mode-book').setAttribute('aria-pressed',String(mode === 'book'));
  el('mode-text').setAttribute('aria-pressed',String(mode === 'text'));
  el('mode-text').onclick = () => place({...spot,mode:'text'});
  el('verify').onclick = () => place({...spot,mode:'book'});
  el('mode-guide').setAttribute('aria-pressed',String(!isBook));
  el('mode-guide').onclick = () => place({...spot,mode:'guide'});
  el('mode-book').onclick = () => place({...spot,mode:'book'});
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
    const target = isBook ? leaves[id].find(l => l.label.toLowerCase() === value) : items[Number(value)-1];
    if (target) { pageInput.blur(); place({...spot,page:target.page}); }
    else { toast(isBook ? 'No such page in this edition. Blank pages are skipped.' : 'Choose a chapter from 1 to ' + max); pageInput.select(); }
  };
  applyZoom();
  notes.bind(id,mode === 'guide' ? chapters[chapterIndex].page : page,mode,isBook ? leaf.label : String(chapters[chapterIndex].page));
}

async function display() {
  const ticket = ++version;
  resetMap();
  const [name, number, view] = location.hash.slice(1).split('/');
  const id = name as Book;
  const leaf = bookIDs.includes(id) && leaves[id].find(l => l.page === Number(number));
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
    window.scrollTo(0,0);
    return;
  }
  el('library-link').removeAttribute('aria-current');
  const book = books[id];
  const page = leaf.page;
  const mode = view === 'guide' ? 'guide' : view === 'book' ? 'book' : 'text';
  const spot: Spot = { id,page,mode };
  el('mode-text').title = id === 'brain' && !brain ? 'Private text · owner login' : 'Read digital text';
  el('mode-book').title = id === 'brain' && !brain ? 'Private scan · owner login' : 'Read the original scan';
  const chapterIndex = Math.max(0,book.chapters.filter(c => c.page <= page).length-1);
  const chapter = book.chapters[chapterIndex];
  active = spot;
  const locked = id === 'brain' && mode !== 'guide' && !brain;
  if (!locked) save('position-'+id,spot);
  const chapterName = 'Chapter ' + two(chapterIndex+1);
  el('book-title').textContent = book.title;
  document.title = book.title + ' · ' + (mode !== 'guide' ? leaf.label : chapterName) + ' · Immortal Machine';
  el('chapter').textContent = mode === 'guide' ? 'Reading guide · ' + chapterName : page <= 0 ? 'Front matter' :
    id === 'cybernetics' && page >= 273 ? 'References, answers & index' : chapterName + ' · ' + chapter.title;
  if (id === 'wiener' && mode !== 'guide') {
    el('chapter').textContent = page <= 0 ? 'Front matter' : page >= 97 ? 'Index' : chapterName;
  }
  el('edition').textContent = id === 'wiener' ? 'Norbert Wiener · © 1964 Massachusetts Institute of Technology' :
    id === 'cybernetics' ? '© 1956, 1999 The Estate of W. Ross Ashby' : '© W. Ross Ashby 1960';
  el('cc-note').hidden = id !== 'wiener';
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
    await askForCopy((doc,pages) => { privateText = pages; brain = doc; refreshLock(); void display(); });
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
      const prose = await type.pageText(source[page] || '{{scan}}', () => place({...spot, mode:'book'}));
      if (ticket === version) {
        el('prose').replaceChildren(prose);
        paintMap(id,chapterIndex,page,leaf.label,false,source);
      }
      return;
    }
    const doc = id === 'brain' ? brain! : await openScan(id);
    const pdf = await import('./pdf');
    if (ticket !== version) return;
    const element = await pdf.renderLeaf(doc,leaf);
    if (ticket !== version) return;
    surface.replaceChildren(element);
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
  if (event.key === 'Escape' && document.documentElement.classList.contains('immersive')) focusReading(false);
  if (event.key === '/') { event.preventDefault(); openPanel('search'); }
  if (!active || el('reader').querySelector<HTMLElement>('.turn')!.hidden || event.shiftKey ||
      !window.getSelection()?.isCollapsed) return;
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
