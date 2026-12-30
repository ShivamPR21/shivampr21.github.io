import type { Update } from '../../lib/home-feed';

const section = document.getElementById('updates')!;
const list = document.getElementById('update-list')!;
const filters = section.querySelector<HTMLElement>('.update-filters')!;
const expand = section.querySelector<HTMLButtonElement>('.show-updates')!;
const status = section.querySelector<HTMLElement>('.update-status')!;
const tabs = section.querySelector<HTMLElement>('.update-tabs')!;
const controls = section.querySelector<HTMLElement>('.update-controls')!;
const pause = document.getElementById('update-pause')!;
const feed = section.dataset.feed;
const narrow = matchMedia('(max-width: 760px)');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let rows = Array.from(list.querySelectorAll<HTMLElement>('[data-update]'));
let slides: HTMLElement[] = [];
let filter = 'all';
let expanded = false;
let active = 0;
let interacted = false;
let paused = motion.matches;
let hovering = false;
let onscreen = true;
let progress: Animation | undefined;
let touch: Touch | undefined;

function playback() {
  pause.setAttribute('aria-pressed',String(paused));
  pause.setAttribute('aria-label',paused ? 'Play updates' : 'Pause updates');
  if (!progress) return;
  if (paused || hovering || touch || !onscreen || document.hidden || list.matches(':focus-within')) progress.pause();
  else progress.play();
}

function show(index:number, manual = false) {
  progress?.cancel();
  progress = undefined;
  if (expanded || !slides.length) return;
  active = (index + slides.length) % slides.length;
  slides.forEach((row,i) => {
    row.inert = i !== active;
    tabs.children[i].setAttribute('aria-pressed',String(i === active));
  });
  const slide = slides[active];
  if (!motion.matches) {
    slide.animate([{opacity:.25,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:380,easing:'ease-out'});
  }
  if (manual) status.textContent = slide.querySelector('h3')!.textContent;
  if (slides.length < 2) return;
  const bar = tabs.children[active].querySelector('i')!;
  progress = bar.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration:8000,fill:'forwards'});
  progress.onfinish = () => show(active+1);
  playback();
}

function render() {
  const selected = rows.filter(row => filter === 'all' || row.dataset.update === filter);
  const visible = expanded ? selected : selected.slice(0,3);
  // Always represent both sites in the combined spotlight, even on busy release days.
  if (!expanded && feed && filter === 'all') {
    const other = selected.find(row => row.dataset.update !== visible[0]?.dataset.update);
    if (other && !visible.includes(other)) visible[2] = other;
  }
  // Wide layouts show the same three picks side by side, with no automatic motion.
  slides = narrow.matches && !expanded ? visible : [];
  list.classList.toggle('feature',slides.length > 0);
  for (const row of rows) {
    row.hidden = !visible.includes(row);
    row.inert = false;
    const title = row.querySelector('h3')!;
    title.classList.toggle('long',title.textContent!.length > 33);
  }
  for (const button of filters.querySelectorAll('button')) {
    button.setAttribute('aria-pressed',String(button.dataset.filter === filter));
  }
  expand.hidden = selected.length <= (narrow.matches ? 1 : 3);
  if (expand.hidden) expanded = false;
  expand.setAttribute('aria-expanded',String(expanded));
  expand.querySelector('span')!.textContent = expanded ? 'Show featured' : 'View all (' + selected.length + ')';
  controls.hidden = tabs.hidden = slides.length < 2;
  tabs.replaceChildren(...slides.map((row,i) => {
    const button = document.createElement('button');
    const name = document.createElement('span');
    name.textContent = row.querySelector('h3')!.textContent;
    button.setAttribute('aria-label',name.textContent!);
    button.setAttribute('aria-controls',list.id);
    const image = row.querySelector('img')!.cloneNode() as HTMLImageElement;
    image.removeAttribute('width');
    image.removeAttribute('height');
    button.append(document.createElement('i'),image,name);
    button.onclick = () => show(i,true);
    return button;
  }));
  show(0,interacted);
  if (!slides.length && interacted) status.textContent = `Showing ${visible.length} of ${selected.length} updates`;
}
narrow.onchange = render;
section.addEventListener('click',() => {interacted = true;},{capture:true});
for (const button of filters.querySelectorAll('button')) {
  button.onclick = () => { filter = button.dataset.filter!; expanded = false; render(); };
}
expand.onclick = () => {
  expanded = !expanded;
  render();
  section.scrollIntoView({block:'start',behavior:motion.matches ? 'instant' : 'smooth'});
  list.querySelector<HTMLAnchorElement>('article:not([hidden]):not([inert]) a')?.focus({preventScroll:true});
  if (expanded) status.textContent = 'Showing all updates in this category';
};
pause.onclick = () => { paused = !paused; playback(); };
document.getElementById('update-next')!.onclick = () => show(active+1,true);
document.getElementById('update-previous')!.onclick = () => show(active-1,true);
motion.onchange = () => { paused = motion.matches; playback(); };
document.addEventListener('visibilitychange',playback);
new IntersectionObserver(([entry]) => {onscreen=entry.isIntersecting; playback();}).observe(list);
list.addEventListener('focusin',playback);
list.addEventListener('focusout',() => queueMicrotask(playback));
list.addEventListener('pointerenter',e => {hovering=e.pointerType === 'mouse'; playback();});
list.addEventListener('pointerleave',() => {hovering=false; playback();});
list.addEventListener('touchstart',e => {
  touch = slides.length > 1 && e.touches.length === 1 ? e.touches[0] : undefined;
  playback();
},{passive:true});
list.addEventListener('touchcancel',() => { touch = undefined; playback(); });
list.addEventListener('touchend',e => {
  if (!touch) return;
  const dx = e.changedTouches[0].clientX - touch.clientX;
  const dy = e.changedTouches[0].clientY - touch.clientY;
  touch = undefined;
  if (Math.abs(dx) > Math.max(45,Math.abs(dy)*1.5)) {
    interacted = true;
    show(active + (dx < 0 ? 1 : -1),true);
  } else playback();
},{passive:true});
filters.hidden = false;
render();

// The personal site has a static snapshot for offline and script-free visits.
// Refresh the publication half independently when a newer build goes live.
async function refresh(url: string) {
  const response = await fetch(url,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(5000)});
  if (!response.ok) return;
  const entries: Update[] = await response.json();
  if (!Array.isArray(entries) || !entries.length || entries.length>30) return;
  const images = JSON.parse(section.dataset.images!);
  const source = new URL(url).origin;
  const sample = list.querySelector<HTMLElement>('[data-update=publication]')!;
  const dates = new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const news = entries.map(entry => {
    if (entry.site !== 'publication' || !/^\/(?:ashby|posts)\//.test(entry.path) ||
        new URL(entry.path,source).origin !== source || !/^\d{4}-\d\d-\d\d$/.test(entry.date) ||
        typeof entry.title !== 'string' || typeof entry.summary !== 'string') throw Error('Unexpected update');
    const row = sample.cloneNode(true) as HTMLElement;
    row.dataset.date = entry.date;
    row.querySelector('a')!.href = source + entry.path;
    row.querySelector('img')!.src = Object.hasOwn(images,entry.art) ? images[entry.art] : images.reader;
    const date = row.querySelector('time')!;
    date.dateTime = entry.date;
    date.textContent = dates.format(new Date(entry.date));
    row.querySelector('h3')!.textContent = entry.title;
    row.querySelector('p')!.textContent = entry.summary;
    row.querySelector('.update-cta span')!.textContent = entry.action || 'Read article';
    return row;
  });
  const previous = rows.filter(row => row.dataset.update === 'publication');
  if (interacted || section.matches(':focus-within') || (previous.length === news.length && previous.every((row,i) =>
    row.dataset.date === news[i].dataset.date && row.textContent === news[i].textContent &&
    row.querySelector('a')!.href === news[i].querySelector('a')!.href))) return;
  const combined = news.concat(Array.from(list.querySelectorAll<HTMLElement>('[data-update=personal]')));
  rows = combined.sort((a,b) => b.dataset.date!.localeCompare(a.dataset.date!));
  list.replaceChildren(...rows);
  render();
}
if (feed) void refresh(feed).catch(() => { /* Keep the built-in snapshot on failure. */ });
