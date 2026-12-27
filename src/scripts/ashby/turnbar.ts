import { load, save } from './notebook';
import { books, leaves, type Book } from '../../lib/ashby';

const nav = document.querySelector<HTMLElement>('.turn')!;
const dock = document.getElementById('dock')!;
const handle = document.getElementById('recall')!;
const pin = document.getElementById('pin-turn')!;
const seek = document.getElementById('seek') as HTMLInputElement;
const preview = document.getElementById('preview')!;
const ticks = document.getElementById('ticks')!;
const reader = document.getElementById('reader')!;
const progress = document.getElementById('progress') as HTMLProgressElement;
const pageInput = document.getElementById('page')!;
let pinned = load('pin-turn',false);
let timer = 0;
let dragging = false;
let keyboard = false;
let hovering = false;
let oldY = 0;
let at = 0;
let layout = '';
let describe: (i:number) => string;
let go: (i:number) => void;
const busy = () => dragging || hovering || dock.contains(document.activeElement) &&
  (keyboard || document.activeElement === pageInput);
const away = () => nav.classList.contains('tucked');
function hide() {
  if (nav.hidden || pinned || busy()) return;
  nav.classList.add('tucked');
  document.documentElement.classList.add('quiet');
}
function wake() {
  if (nav.hidden) return;
  nav.classList.remove('tucked');
  document.documentElement.classList.remove('quiet');
  clearTimeout(timer);
  if (!pinned) timer = window.setTimeout(hide, 2800);
}
function pinState() {
  const label = pinned ? 'Allow controls to hide' : 'Keep controls visible';
  pin.title = label;
  pin.setAttribute('aria-label',label);
  pin.setAttribute('aria-pressed',String(pinned));
}
pinState();
pin.onclick = () => { pinned = !pinned; save('pin-turn',pinned); pinState(); wake(); };
handle.onclick = wake;
document.addEventListener('keydown', event => {
  keyboard = true;
  if (!document.querySelector('dialog[open]') && ['Tab','ArrowLeft','ArrowRight'].includes(event.key)) wake();
});
document.addEventListener('pointerdown', () => { keyboard = false; }, {passive:true});
dock.addEventListener('focusin',wake);
// A tap on the page blurs the last control before its click fires.
// Keep the existing visibility until the tap toggles it exactly once.
dock.addEventListener('focusout',() => { if (!away()) wake(); });
dock.addEventListener('pointerenter', e => {
  if (e.pointerType === 'mouse') { hovering = true; wake(); }
});
dock.addEventListener('pointerleave', () => { hovering = false; if (!away()) wake(); });
window.addEventListener('pointermove',e => {
  if (nav.hidden || e.pointerType !== 'mouse' || document.querySelector('dialog[open]')) return;
  if (e.clientY >= innerHeight - 110 || e.clientY < 60) wake();
}, {passive:true});
window.addEventListener('scroll', () => {
  if (nav.hidden || Math.abs(scrollY-oldY)<6) return;
  if (scrollY < oldY || scrollY+innerHeight>=document.documentElement.scrollHeight-4) wake();
  else hide();
  oldY = scrollY;
}, {passive:true});

const interactive = 'a,button,input,select,textarea,summary,dialog,nav,#map-margin,pre,table,mjx-container';
const readingTarget = (el:EventTarget|null) => el instanceof Element && !el.closest(interactive);
reader.addEventListener('click',e => {
  if (!readingTarget(e.target) || !window.getSelection()?.isCollapsed) return;
  if (away()) wake(); else hide();
});

// Leave the browser edges, vertical drags, text selection, pinch zoom and
// horizontally scrollable scans to the browser.
let touch: {x:number;y:number;time:number} | undefined;
reader.addEventListener('touchstart',e => {
  const t = e.touches[0];
  touch = e.touches.length===1 && t.clientX>24 && t.clientX<innerWidth-24 && readingTarget(e.target) &&
    (window.visualViewport?.scale ?? 1) === 1
    ? {x:t.clientX,y:t.clientY,time:e.timeStamp} : undefined;
}, {passive:true});
reader.addEventListener('touchcancel',() => { touch=undefined; });
reader.addEventListener('touchend',e => {
  const start = touch;
  touch = undefined;
  if (nav.hidden || !start || e.touches.length || e.timeStamp-start.time>700 ||
      !window.getSelection()?.isCollapsed || document.querySelector('dialog[open]')) return;
  const surface = (e.target as Element).closest('#surface');
  if (surface && surface.scrollWidth>surface.clientWidth+1) return;
  const dx=e.changedTouches[0].clientX-start.x;
  const dy=e.changedTouches[0].clientY-start.y;
  if (Math.abs(dx)>Math.max(58,Math.abs(dy)*2.2)) {
    document.getElementById(dx<0?'next':'previous')!.click();
  }
},{passive:true});

function fill(index: number) {
  nav.style.setProperty('--read', 100*index/Number(seek.max)+'%');
  seek.setAttribute('aria-valuetext',describe(index));
}
function restore() {
  dragging = false;
  preview.hidden = true;
  seek.value = String(at);
  fill(at);
  wake();
}
seek.addEventListener('pointerdown',() => { dragging = true; wake(); });
seek.addEventListener('pointercancel', restore);
// Touch browsers may release capture before the range commits its value.
seek.addEventListener('pointerup', () => { dragging=false; preview.hidden=true; wake(); });
seek.onblur = () => { if (dragging) restore(); };
seek.oninput = () => {
  const index = seek.valueAsNumber;
  fill(index);
  preview.textContent = describe(index);
  preview.hidden = false;
};
seek.onchange = () => {
  const index = seek.valueAsNumber;
  restore();
  if (index!==at) go(index);
};

export function stopBar() {
  clearTimeout(timer);
  nav.hidden = true;
  dragging = hovering = false;
  document.documentElement.classList.remove('quiet');
}

export function positionBar(id: Book, guide: boolean, index: number, jump: (page:number)=>void) {
  const chapters = books[id].chapters;
  const items = guide ? chapters : leaves[id];
  const max = items.length-1;
  at=index;
  oldY=0;
  nav.hidden=false;
  seek.max=String(max);
  seek.setAttribute('aria-label', guide ? 'Browse chapters' : 'Browse pages');
  go = i => jump(items[i].page);
  describe = i => {
    if (guide) return 'Chapter '+(i+1)+' · '+chapters[i].title;
    const leaf = leaves[id][i];
    if (id === 'wiener' && leaf.page>=97 || id === 'cybernetics' && leaf.page>=289) return 'Page '+leaf.label+' · Index';
    if (id === 'cybernetics' && leaf.page>=273) return 'Page '+leaf.label+(leaf.page===273?' · References':' · Answers');
    const n = chapters.filter(c => c.page<=leaf.page).length;
    return leaf.page<=0 ? 'Front matter · '+leaf.label : 'Page '+leaf.label+' · Chapter '+n;
  };
  const key=id+guide;
  if (key!==layout) {
    layout=key;
    ticks.replaceChildren(...chapters.map(chapter => {
      const tick = document.createElement('i');
      tick.style.left=100*items.findIndex(l=>l.page===chapter.page)/max+'%';
      return tick;
    }));
  }
  progress.value=(at+1)/items.length;
  restore();
}
