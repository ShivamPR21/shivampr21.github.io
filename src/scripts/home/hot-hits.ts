// Keep one keyboard-accessible list. Copies on either side let touch users
// swipe backwards or forwards across the join without losing a headline.
const track = document.getElementById('hits-track')!;
const list = track.firstElementChild as HTMLElement;
const pause = document.getElementById('hits-pause')!;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
for (const side of ['before','after'] as const) {
  const copy = list.cloneNode(true) as HTMLElement;
  copy.setAttribute('aria-hidden','true');
  copy.querySelectorAll('a').forEach(link => { link.tabIndex = -1; });
  list[side](copy);
}
pause.parentElement!.hidden = false;
let pinned = motion.matches;
let hovering = false;
let touching = false;
let onscreen = true;
let delayUntil = 0;
let last = 0;
let frame = 0;
let width = 0;
let x = 0;
function move(value: number) {
  if (!width) return;
  x = width + ((value % width) + width) % width;
  track.scrollLeft = x;
}
new ResizeObserver(() => {
  const fraction = width ? track.scrollLeft / width : 1;
  width = list.getBoundingClientRect().width;
  move(fraction * width);
}).observe(list);

function run(now: number) {
  if (now >= delayUntil) {
    if (Math.abs(x - track.scrollLeft) > 1) x = track.scrollLeft;
    move(x + Math.min(50,now - last) * .031);
  }
  last = now;
  frame = requestAnimationFrame(run);
}
function refresh() {
  cancelAnimationFrame(frame);
  pause.setAttribute('aria-pressed', String(pinned));
  pause.title = pinned ? 'Play Hot Hits' : 'Pause Hot Hits';
  pause.setAttribute('aria-label',pause.title);
  if (onscreen && !document.hidden && !pinned && !touching && !hovering && !track.matches(':focus-within')) {
    last = performance.now();
    frame = requestAnimationFrame(run);
  }
}
pause.onclick = () => { pinned = !pinned; delayUntil = 0; refresh(); };
motion.onchange = () => { pinned = motion.matches; refresh(); };
document.addEventListener('visibilitychange',refresh);
new IntersectionObserver(([entry]) => { onscreen = entry.isIntersecting; refresh(); }).observe(track);
track.addEventListener('pointerenter',event => {
  if (event.pointerType === 'mouse') { hovering = true; refresh(); }
});
track.addEventListener('pointerleave',() => { hovering = false; refresh(); });
track.addEventListener('touchstart',() => { touching = true; refresh(); },{passive:true});
function release() {
  touching = false;
  delayUntil = performance.now() + 2000;
  refresh();
}
for (const event of ['touchend','touchcancel','wheel']) track.addEventListener(event,release,{passive:true});
track.addEventListener('focusin',event => {
  refresh();
  if (event.target instanceof HTMLElement && event.target.matches(':focus-visible')) {
    const bounds = event.target.getBoundingClientRect();
    track.scrollLeft += bounds.left - track.getBoundingClientRect().left;
  }
});
track.addEventListener('focusout',() => queueMicrotask(refresh));

function step(direction: number) {
  if (!width) return;
  // scrollLeft can round a fractional list width down at the join.
  const offsetInList = track.scrollLeft % width;
  const current = offsetInList > width - 8 ? 0 : offsetInList;
  const positions = Array.from(list.children, item =>
    item.getBoundingClientRect().left - list.getBoundingClientRect().left);
  const next = direction > 0
    ? positions.find(n => n > current + 8) ?? width
    : positions.reverse().find(n => n < current - 8) ?? positions[0] - width;
  const start = performance.now();
  delayUntil = start + 1850;
  // Native smooth scrolling can be interrupted by a swipe or another button.
  const offset = direction > 0 ? 0 : width;
  track.scrollLeft = offset + current;
  track.scrollTo({left:offset + next, behavior:motion.matches ? 'instant' : 'smooth'});
}
document.getElementById('hits-previous')!.onclick = () => step(-1);
document.getElementById('hits-next')!.onclick = () => step(1);
refresh();
