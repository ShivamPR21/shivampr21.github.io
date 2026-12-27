export {};

// Charts use a shared, fixed coordinate system that scales with the reader.
function mark(svg: SVGSVGElement, tag: keyof SVGElementTagNameMap, attrs: Record<string, string | number>, text?: string) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  if (text) el.textContent = text;
  svg.append(el);
}

const variety = document.querySelector<HTMLDetailsElement>('#variety-lab')!;
const gusts = variety.querySelector<HTMLInputElement>('#gusts')!;
const moves = variety.querySelector<HTMLInputElement>('#moves')!;

function plotVariety() {
  const d = gusts.valueAsNumber;
  const a = moves.valueAsNumber;
  const count = Math.ceil(d / a);
  variety.querySelector('output[for=gusts]')!.textContent = String(d);
  variety.querySelector('output[for=moves]')!.textContent = String(a);
  const svg = variety.querySelector('svg')!;
  svg.replaceChildren();
  const x = (i: number) => 180 + (i - (d - 1) / 2) * Math.min(60, 344 / d);
  const rows: string[] = [];
  for (let i = 0; i < d; i++) {
    const move = i % a;
    const end = i - move;
    const targetX = x((end + Math.min(end + a, d) - 1) / 2);
    rows.push(`${i} minus ${move} leaves ${end}`);
    mark(svg, 'text', { x: x(i), y: 17, fill: 'var(--accent)' }, String(i));
    mark(svg, 'text', { x: x(i), y: 40, fill: 'var(--teal)' }, move ? '−' + move : '0');
    mark(svg, 'circle', { cx: x(i), cy: 52, r: 2.5, fill: 'var(--accent)' });
    mark(svg, 'path', { d: `M ${x(i)} 54 C ${x(i)} 76 ${targetX} 77 ${targetX} 98`, fill: 'none', stroke: 'var(--teal)', 'stroke-width': 1.4 });
    if (move === 0) {
      mark(svg, 'circle', { cx: targetX, cy: 101, r: 4, fill: 'var(--teal)' });
      mark(svg, 'text', { x: targetX, y: 125 }, String(end));
    }
  }
  svg.setAttribute('aria-label', 'Drift less correction, in metres. ' + rows.join('. '));
  variety.querySelector('strong')!.textContent = count === 1
    ? 'One landing position. Every gust is cancelled.'
    : `${count} distinct landing positions`;
  variety.querySelector('.reading p')!.textContent =
    `${d} gusts ÷ ${a} ${a === 1 ? 'correction' : 'corrections'}, rounded up, gives the minimum of ${count}.`;
}
variety.addEventListener('input', plotVariety);
plotVariety();

const feedback = document.querySelector<HTMLDetailsElement>('#adaptation-lab')!;
const pulse = feedback.querySelector<HTMLInputElement>('#pulse')!;
const adapt = feedback.querySelector<HTMLInputElement>('#adapt')!;
const step = feedback.querySelector<HTMLButtonElement>('#step-heat')!;
const finish = feedback.querySelector<HTMLButtonElement>('#finish-heat')!;
const last = 8;
let tick = 2;

// Replay up to the same tick when comparing either the gain rule or pulse.
function plotFeedback() {
  const errors: number[] = [];
  let error = pulse.valueAsNumber;
  let gain = 2.2;
  let streak = 0;
  let switched = -1;
  feedback.querySelector('output')!.textContent = error.toFixed(1) + ' °C';
  for (let t = 0; t <= tick; t++) {
    errors.push(error);
    streak = Math.abs(error) > 1 ? streak + 1 : 0;
    if (adapt.checked && streak === 3) {
      gain = 0.6;
      switched = t;
    }
    error -= gain * error;
  }

  const svg = feedback.querySelector('svg')!;
  svg.replaceChildren();
  const x = (t: number) => 36 + t * 39;
  const scale = 61 / Math.max(1.7, ...errors.map(Math.abs));
  const y = (v: number) => 72 - v * scale;
  mark(svg, 'rect', { x: 28, y: y(1), width: 328, height: 2 * scale, fill: 'var(--teal)', opacity: 0.12 });
  for (const v of [-1, 1]) {
    mark(svg, 'text', { x: 10, y: y(v) + 5, fill: 'var(--teal)' }, v > 0 ? '+1' : '−1');
    mark(svg, 'path', { d: `M28 ${y(v)} H356`, stroke: 'var(--teal)', opacity: 0.45 });
  }
  mark(svg, 'path', { d: 'M28 72 H356', stroke: 'var(--muted)', 'stroke-dasharray': '4 4' });
  for (let t = 0; t <= last; t++) {
    mark(svg, 'text', { x: x(t), y: 159, fill: t === tick ? 'var(--accent)' : 'var(--muted)' }, String(t));
  }
  if (switched >= 0) {
    mark(svg, 'path', { d: `M${x(switched)} 4 V139`, stroke: 'var(--teal)', 'stroke-dasharray': '3 3' });
  }
  const points = errors.map((value, t) => x(t) + ',' + y(value)).join(' ');
  mark(svg, 'polyline', { points, stroke: 'var(--ink)', 'stroke-width': 1.8, fill: 'none' });
  errors.forEach((value, t) => mark(svg, 'circle', {
    cx: x(t), cy: y(value), r: t === tick ? 5 : 3.5, fill: Math.abs(value) > 1 ? 'var(--accent)' : 'var(--teal)',
  }));
  svg.setAttribute('aria-label', 'Error in degrees Celsius from tick zero. ' + errors.map(e => e.toFixed(2)).join(', '));
  step.disabled = finish.disabled = tick === last;
  feedback.querySelector('strong')!.textContent = `Tick ${tick} · ${errors[tick].toFixed(2)} °C error · Gain ${gain}`;
  feedback.querySelector('.reading p')!.textContent = switched >= 0
    ? `The gain dropped at tick ${switched}. Each correction now leaves 40% of the previous error.`
    : !adapt.checked ? 'The fixed gain flips the error’s sign and increases its size by 20% each tick.'
    : streak ? `Outside the safe band for ${streak} of the 3 readings needed to switch gains.`
    : 'Inside the safe band. The thermostat still overshoots on each correction.';
}
feedback.addEventListener('input', plotFeedback);
step.addEventListener('click', () => { tick++; plotFeedback(); });
finish.addEventListener('click', () => { tick = last; plotFeedback(); });
feedback.querySelector('#reset-heat')!.addEventListener('click', () => { tick = 0; plotFeedback(); });
plotFeedback();
