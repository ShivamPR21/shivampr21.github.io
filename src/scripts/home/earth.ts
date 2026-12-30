type Point = { x: number; y: number };
export type EarthUnit = Point & {
  id: string;
  kind: 'Drone' | 'Robot';
  area: 'City' | 'Wild';
  heading: number; // degrees clockwise from north
  speed: number; // m/s
  distance: number; // km
  observations: number;
  latest: string;
  station: string;
  progress: number;
  seconds: number;
  trail: Point[];
};

// This illustrated survey sheet represents a 600 × 300 m reach of the river.
const W = 1200,
  H = 600,
  horizon = 180 * 86400;
const tau = Math.PI * 2,
  angle = -0.155;
const city = (x: number, y: number) => ({
  x: 255 + Math.cos(angle) * (x - 255) - Math.sin(angle) * (y - 295),
  y: 295 + Math.sin(angle) * (x - 255) + Math.cos(angle) * (y - 295),
});
const normalize = ({ x, y }: Point) => ({ x: x / W, y: y / H });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// Closed curves are sampled once in map space. Cumulative arc length gives
// constant ground speed, including across turns and after long absences.
function route(points: Point[], smooth: boolean) {
  const samples: Point[] = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[(i + n - 1) % n],
      b = points[i],
      c = points[(i + 1) % n],
      d = points[(i + 2) % n];
    if (!smooth) {
      samples.push(b);
      continue;
    }
    for (let step = 0; step < 24; step++) {
      const t = step / 24;
      const curve = (k: 'x' | 'y') =>
        b[k] +
        0.5 * t * (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k])));
      samples.push({ x: curve('x'), y: curve('y') });
    }
  }
  samples.push(samples[0]);
  const marks = [0];
  for (let i = 1; i < samples.length; i++) marks.push(marks[i - 1] + distance(samples[i - 1], samples[i]));
  const length = marks[marks.length - 1];
  function at(offset: number) {
    const s = ((offset % length) + length) % length;
    let lo = 0,
      hi = marks.length - 1;
    while (hi > lo + 1) {
      const mid = (hi + lo) >> 1;
      if (marks[mid] < s) lo = mid;
      else hi = mid;
    }
    const a = samples[lo],
      b = samples[hi],
      t = (s - marks[lo]) / (marks[hi] - marks[lo]);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }
  return { at, length, samples };
}
const path = (...pairs: number[][]) =>
  route(
    pairs.map(([x, y]) => ({ x, y })),
    true,
  );
const aircraftCity = path(
  [104, 137],
  [155, 86],
  [396, 70],
  [475, 96],
  [420, 138],
  [209, 154],
  [192, 191],
  [394, 185],
  [432, 211],
  [196, 226],
  [112, 206],
);
const aircraftWild = path(
  [733, 177],
  [786, 108],
  [961, 66],
  [1082, 103],
  [1106, 173],
  [1044, 211],
  [968, 157],
  [897, 125],
  [803, 199],
);
const street = route(
  [
    [108, 299],
    // Follow the southern side of the traffic circle around the monument.
    ...Array.from({ length: 17 }, (_, i) => {
      const a = (Math.PI * i) / 16;
      return [216 - 26 * Math.cos(a), 299 + 26 * Math.sin(a)];
    }),
    [288, 299],
    [288, 365],
    [432, 365],
    [432, 497],
    [216, 497],
    [216, 431],
    [108, 431],
  ].map(([x, y]) => city(x, y)),
  false,
);
const trail = path(
  [676, 380],
  [756, 343],
  [843, 318],
  [892, 346],
  [976, 321],
  [1069, 364],
  [1081, 416],
  [1015, 468],
  [945, 456],
  [895, 511],
  [785, 514],
  [703, 473],
);
const fleet = [
  {
    id: 'D-01',
    area: 'City',
    kind: 'Drone',
    track: aircraftCity,
    speed: 6.8,
    interval: 6,
  },
  {
    id: 'D-02',
    area: 'Wild',
    kind: 'Drone',
    track: aircraftWild,
    speed: 5.6,
    interval: 8,
  },
  {
    id: 'R-01',
    area: 'City',
    kind: 'Robot',
    track: street,
    speed: 2.2,
    interval: 10,
  },
  {
    id: 'R-02',
    area: 'Wild',
    kind: 'Robot',
    track: trail,
    speed: 1.7,
    interval: 12,
  },
] as const;

function station(pos: Point) {
  if (pos.x < 600) {
    if (pos.y < 235) return pos.x < 262 ? 'Old town' : 'East market';
    return pos.x < 260 ? 'Station square' : 'River quay';
  }
  if (pos.y < 270) return pos.x < 900 ? 'North ridge' : 'Pine wood';
  return pos.x < 895 ? 'Mirror lake' : 'Cedar pass';
}

export function earthSurvey(seconds: number, seed: number): EarthUnit[] {
  const time = Math.max(0, Math.min(horizon, seconds || 0));
  return fleet.map(({ id, kind, area, track, speed, interval }, index) => {
    const phase = ((Math.imul((seed | 0) ^ (index + 1), 0x9e3779b1) >>> 0) / 2 ** 32) * track.length;
    const offset = (t: number) => phase + 2 * speed * t;
    const at = (t: number) => track.at(offset(t));
    const p = at(time),
      prev = track.at(offset(time) - 0.2),
      next = track.at(offset(time) + 0.2);
    const observations = Math.floor(time / interval),
      sample = at(observations * interval);
    const feature =
      area === 'City' ? (kind === 'Drone' ? 'Rooftops' : 'Street') : kind === 'Drone' ? 'Canopy' : 'Trail';
    return {
      ...normalize(p),
      id,
      kind,
      area,
      heading: (360 + (Math.atan2(next.x - prev.x, prev.y - next.y) * 360) / tau) % 360,
      speed: time === horizon ? 0 : speed,
      distance: (time * speed) / 1000,
      observations,
      station: station(p),
      latest: observations ? feature + ' · ' + station(sample) : 'Calibrating',
      seconds: time,
      progress: time / horizon,
      trail: Array.from({ length: 23 }, (_, i) =>
        normalize(at(Math.max(0, time - (22 - i) * (kind === 'Drone' ? 0.5 : 1.2)))),
      ),
    };
  });
}

type Pen = CanvasRenderingContext2D;
const paper = '#fff8e7';
const sea = '#498182';
const vermilion = '#ad4024';
const ink = '#124447';

function line(c: Pen, points: Point[], color: string, width: number) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  for (const p of points) c.lineTo(p.x, p.y);
  c.stroke();
}
function wash(c: Pen, p: Path2D, fill: string, edge?: string, size = 1) {
  c.fillStyle = fill;
  c.fill(p);
  if (edge) {
    c.strokeStyle = edge;
    c.lineWidth = size;
    c.stroke(p);
  }
}
function spot(c: Pen, x: number, y: number, radius: number, fill: string) {
  c.beginPath();
  c.arc(x, y, radius, 0, tau);
  c.fillStyle = fill;
  c.fill();
}

// A separate deterministic stream textures the paper, roofs and vegetation.
// It never consumes mission state or changes when the observer changes.
function atlas(c: Pen, compact: boolean, density: number) {
  const w = c.canvas.width,
    h = c.canvas.height;
  let state = 8567;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const detail = w > 520 && !compact;
  const labelScale = Math.min(1.5 * density, w / 405, h / 296, Math.max(0.9 * density, Math.sqrt(w * h) / 825));
  const sw = w / W,
    sh = h / H;
  c.save();
  c.scale(sw, sh);
  c.fillStyle = '#f2e9cb';
  c.fillRect(0, 0, W, H);
  c.lineJoin = 'round';
  c.lineCap = 'round';

  // Broad watercolour washes under the contour plate.
  wash(c, new Path2D('M555 0H1200V600H525Q671 466 593 365T555 0'), '#dde0bc');
  wash(
    c,
    new Path2D(
      'M665 0H1200V425Q1140 496 1041 476Q962 453 983 384C1003 311 926 335 917 276S824 284 731 217Q650 146 665 0',
    ),
    '#c0d0a8',
  );
  wash(c, new Path2D('M654 600C671 543 628 493 723 430S836 510 940 462S1157 435 1200 563V600Z'), '#b5c99d');
  wash(c, new Path2D('M1113 20Q1202 84 1164 189T1082 258C1018 183 935 305 953 151Q969 13 1113 20'), '#91b69a');
  wash(c, new Path2D('M720 243C789 204 909 206 946 279S837 287 766 337Q645 377 720 243'), '#a1bea0');

  function ridge(x: number, y: number, rx: number, ry: number, rings: number) {
    const seed = random() * tau;
    for (let n = rings; n > 0; n--) {
      const r = n / rings;
      const loop = new Path2D();
      for (let i = 0; i <= 144; i++) {
        const a = (i / 144) * tau;
        const v =
          r *
          (1 +
            0.14 * Math.sin(3 * a - seed) +
            0.063 * Math.cos(8 * a + seed + 2 * r) +
            0.028 * Math.cos(17 * a + 3 * r) +
            0.014 * Math.sin(31 * a + seed));
        loop.lineTo(x + rx * (v * Math.cos(a) + 0.33 * v * Math.sin(a)), y + ry * v * Math.sin(a));
      }
      loop.closePath();
      wash(c, loop, n % 5 ? '#fce3b30b' : '#fff1c11d', n % 5 ? '#697b5269' : '#80794599', n % 5 ? 0.8 : 1.3);
    }
  }
  ridge(820, 97, 195, 118, 22);
  ridge(1157, 340, 190, 168, 21);
  ridge(935, 631, 230, 140, 16);
  ridge(1050, 17, 95, 82, 10);
  ridge(744, 443, 97, 64, 9);

  // Evergreen groves. Draw the short downhill hatches and trunks in one pass per grove.
  function grove(cx: number, cy: number, rx: number, ry: number, count: number) {
    const hatch = new Path2D(),
      trees = new Path2D();
    for (let i = 0; i < count; i++) {
      const a = random() * tau,
        d = Math.sqrt(random()) * (1 + 0.15 * Math.sin(5 * a + cx));
      const x = cx + rx * d * Math.cos(a),
        y = cy + ry * d * Math.sin(a);
      const size = 2.5 + random() * 4.2;
      hatch.moveTo(x - 3, y + 1);
      hatch.lineTo(x + 1, y + 1);
      hatch.lineTo(x + 6, y - 1);
      trees.moveTo(x, y - size);
      trees.lineTo(x + size * 0.49, y);
      trees.lineTo(x - size * 0.49, y);
      trees.closePath();
      if (detail) {
        hatch.moveTo(x, y - size);
        hatch.lineTo(x, y + 2);
      }
    }
    wash(c, trees, '#275d4b8a');
    c.strokeStyle = '#214e3d7a';
    c.lineWidth = 0.8;
    c.stroke(hatch);
  }
  grove(1085, 115, 131, 122, 625);
  grove(807, 255, 137, 73, 425);
  grove(952, 416, 67, 104, 238);
  grove(719, 509, 115, 75, 300);
  grove(1140, 599, 144, 117, 335);
  grove(817, 12, 155, 40, 120);

  // A meandering stream feeding the lake, annotated by two bathymetric lines.
  const lake = new Path2D(
    'M780 407C752 376 804 386 831 360Q844 352 858 377T890 414C901 435 852 421 836 452S810 449 807 433T780 407Z',
  );
  const basin = new Path2D(
    'M1137 0C1153 57 966 72 989 196S845 273 852 383M813 426C809 483 715 406 686 444Q653 485 604 464',
  );
  c.strokeStyle = '#6c9b97';
  c.lineWidth = 5;
  c.stroke(basin);
  c.strokeStyle = '#acd2c9';
  c.lineWidth = 2.6;
  c.stroke(basin);
  wash(c, lake, '#8ab8b3', paper, 5);
  wash(c, lake, '#8ab8b3', sea, 1.4);
  c.save();
  c.clip(lake);
  c.strokeStyle = '#f2eed3ae';
  for (const thickness of [14, 29]) {
    c.lineWidth = thickness;
    c.globalAlpha = 0.36;
    c.stroke(lake);
  }
  c.restore();

  // The city shares its street grid with the ground route. Individual plots
  // leave alleys, gardens and internal courts behind the street frontages.
  c.save();
  c.clip(new Path2D('M0 0H585L613 127L549 260L575 353L521 600H0Z'));
  c.translate(255, 295);
  c.rotate(angle);
  c.translate(-255, -295);
  c.fillStyle = '#e6d8b8';
  c.fillRect(-70, -70, 685, 785);
  const roofs = ['#d28b60', '#cd7851', '#e1a275', '#cc8a64', '#e7b08b', '#d49874', '#bf7551'];
  for (let x = -72; x < 594; x += 36) {
    for (let y = -97; y < 695; y += 33) {
      const park =
        random() < 0.092 ||
        (x >= 144 && x < 252 && y >= 299 && y < 365) ||
        (x >= 324 && x < 432 && y >= 101 && y < 167);
      if (park) {
        c.fillStyle = '#aec091';
        c.fillRect(x + 2, y + 2, 32, 29);
        for (let k = 0; k < 12; k++)
          spot(c, x + 6 + 24 * random(), y + 6 + 20 * random(), 1 + 2 * random(), '#648359b0');
        continue;
      }
      const split = random() > 0.44;
      const across = split ? 2 : 1,
        down = 1 + Math.floor(random() * 3);
      for (let i = 0; i < across; i++)
        for (let j = 0; j < down; j++) {
          const bx = x + 3 + (i * 31) / across,
            by = y + 3 + (j * 28) / down;
          const bw = 31 / across - 1.25 - random() * 2,
            bh = 28 / down - random() * 1.6;
          c.fillStyle = '#805d42';
          c.fillRect(bx + 0.7, by + 1.3, bw, bh);
          c.fillStyle = roofs[Math.floor(random() * roofs.length)];
          c.fillRect(bx, by, bw, bh);
          c.fillStyle = '#f7cc93a1';
          c.fillRect(bx, by, bw, bh * 0.45);
          if (bh > 13 && bw > 16) {
            c.fillStyle = '#e8d0a7';
            c.fillRect(bx + 5, by + 4, bw - 9, bh - 9);
            c.fillStyle = '#9c643e';
            c.fillRect(bx + 5, by + 4, bw - 9, 0.85);
          }
        }
    }
  }
  const avenues = new Path2D();
  for (let x = 0; x < 595; x += 108) {
    avenues.moveTo(x, -87);
    avenues.lineTo(x, 685);
  }
  for (let y = -31; y < 688; y += 132) {
    avenues.moveTo(-80, y);
    avenues.lineTo(590, y);
  }
  function streetLine(p: Path2D, size: number) {
    c.lineWidth = size + 2.3;
    c.strokeStyle = '#a87552';
    c.stroke(p);
    c.lineWidth = size;
    c.strokeStyle = '#ffefc9';
    c.stroke(p);
    c.lineWidth = 0.85;
    c.strokeStyle = '#c48c5a';
    c.stroke(p);
  }
  streetLine(avenues, 7.3);
  streetLine(new Path2D('M-100 548L216 299L459 -15M-60 40L216 299L445 555'), 11);
  spot(c, 216, 299, 32, '#906441');
  spot(c, 216, 299, 30, '#f3e4b9');
  spot(c, 216, 299, 21, '#708a5d');
  spot(c, 216, 299, 15, '#e3ddbc');
  spot(c, 216, 299, 11, '#7b5235');
  spot(c, 214, 297, 9, '#b26643');
  spot(c, 212, 295, 5, '#ecc687');
  c.restore();

  // The town quay and far bank form a shared boundary for both environments.
  const channel = new Path2D(
    'M470 -30C475 61 604 95 539 177S450 266 518 330S480 459 473 517Q467 569 360 642H669Q605 587 624 506C653 398 586 390 615 314S715 249 674 139Q640 80 716 -30Z',
  );
  c.strokeStyle = '#987f5e';
  c.lineWidth = 24;
  c.stroke(channel);
  c.strokeStyle = '#f8ebc8';
  c.lineWidth = 21;
  c.stroke(channel);
  wash(c, channel, '#91bfbd', sea, 2.5);
  c.save();
  c.clip(channel);
  for (let i = 1; i <= 5; i++) {
    c.lineWidth = i * 13;
    c.globalAlpha = 0.13;
    c.strokeStyle = paper;
    c.stroke(channel);
  }
  c.globalAlpha = 1;
  const ripples = new Path2D();
  for (let i = 0; i < 800; i++) {
    const x = 395 + random() * 320,
      y = random() * 600;
    ripples.moveTo(x, y);
    ripples.lineTo(x + random() * 15 + 3, y - 0.5);
  }
  c.lineWidth = 0.8;
  c.strokeStyle = '#fffde5ad';
  c.stroke(ripples);
  c.restore();
  for (const [x, y, a] of [
    [582, 176, -0.42],
    [568, 369, 0.17],
    [552, 497, 0.58],
    [556, 525, -0.38],
    [488, 565, 0.21],
  ]) {
    c.save();
    c.translate(x, y);
    c.scale(1, Math.min(1, sw / sh));
    c.rotate(a);
    wash(c, new Path2D('M0 -11Q7 -4 3 10H-3Q-7 -4 0 -11'), paper, ink, 0.95);
    c.fillStyle = '#ba6444';
    c.fillRect(-2, -3, 4, 9);
    c.restore();
  }

  // Promenade, bridge and walking paths to the eastern pass.
  const paths = new Path2D(
    'M468 279Q535 270 685 253Q766 253 816 311T894 321C983 315 999 160 1177 145L1220 150M724 340Q678 278 725 191T763 15M995 461Q1095 505 1203 457M798 527Q751 583 744 607',
  );
  c.strokeStyle = '#966e49';
  c.lineWidth = 4.5;
  c.stroke(paths);
  c.strokeStyle = '#fff1be';
  c.lineWidth = 3;
  c.stroke(paths);
  streetLine(new Path2D('M431 272L455 280L689 254'), 12);
  for (let i = 0; i < 4; i++) {
    const x = 485 + i * 49,
      y = 276 - i * 5.5;
    spot(c, x, y - 7, 3, '#694c38');
    spot(c, x, y + 7, 3, '#694c38');
  }
  for (const r of [street, trail]) {
    line(c, r.samples, '#ae916b', 8);
    line(c, r.samples, '#fff1cc', 5.5);
  }
  for (const r of [aircraftCity, aircraftWild, street, trail]) {
    const color = r === street || r === trail ? ink : vermilion;
    c.setLineDash([5, 4]);
    line(c, r.samples, color, 1.7);
    c.setLineDash([]);
    for (let i = 0; i < 6; i++) {
      const p = r.at((i * r.length) / 6);
      spot(c, p.x, p.y, 3.3, color);
      spot(c, p.x, p.y, 1.75, paper);
    }
  }
  c.restore();

  // The fine graticule and labels stay upright on portrait displays.
  c.save();
  c.lineWidth = Math.max(0.55, labelScale * 0.65);
  c.strokeStyle = '#59483247';
  c.beginPath();
  for (let i = 1; i < 10; i++) {
    c.moveTo((i * w) / 10, 0);
    c.lineTo((i * w) / 10, h);
  }
  for (let i = 1; i < 5; i++) {
    c.moveTo(0, (i * h) / 5);
    c.lineTo(w, (i * h) / 5);
  }
  c.stroke();
  c.restore();
  if (compact) return;
  function name(text: string, x: number, y: number, size: number, color: string, rotation = 0) {
    c.save();
    c.translate(x * sw, y * sh);
    c.rotate(rotation);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'italic 600 ' + size * labelScale + 'px Georgia, serif';
    c.lineJoin = 'round';
    c.lineWidth = 4.3 * labelScale;
    c.strokeStyle = '#fff8e6dc';
    c.strokeText(text, 0, 0);
    c.fillStyle = color;
    c.fillText(text, 0, 0);
    c.restore();
  }
  name('Old Town', 224, 34, 22, '#643c2f', -0.1);
  name('Pine Wood', 957, 262, 22, '#214f39', -0.07);
  name('Mirror Lake', 824, 400, 14, '#164664');
  if (w > 670 * density) {
    name('East market', 372, 120, 14, '#724636', angle);
    name('River quay', 388, 535, 15, '#724636', angle);
    name('North ridge', 797, 60, 15, '#40492b', 0.04);
    name('Cedar pass', 1060, 504, 15, '#40492b', -0.18);
    name('Greywater', 599, 97, 16, '#164664', 1.18);
  }

  // A small bicolour compass rose.
  c.save();
  c.translate(w - 42 * labelScale, 49 * labelScale);
  c.scale(labelScale, labelScale);
  spot(c, 0, 0, 21, ink);
  spot(c, 0, 0, 20, '#fff4d8ed');
  for (let i = 0; i < 4; i++) {
    c.rotate(Math.PI / 2);
    wash(c, new Path2D('M0 -26L5 0H0Z'), i === 3 ? vermilion : ink, ink, 0.7);
    wash(c, new Path2D('M0 -26L-5 0H0Z'), paper, ink, 0.7);
  }
  c.fillStyle = ink;
  c.textAlign = 'center';
  c.font = 'bold 12px Georgia';
  c.fillText('N', 0, -28);
  c.restore();

  // Horizontal distances in the atlas refer to a 600 m survey transect.
  const length = w / 12,
    pad = 18 * labelScale;
  c.save();
  c.translate(pad, h - pad);
  c.fillStyle = paper;
  c.fillRect(-labelScale, -6 * labelScale, length + 2 * labelScale, 7 * labelScale);
  c.strokeStyle = ink;
  c.lineWidth = labelScale;
  c.strokeRect(0, -5 * labelScale, length, 5 * labelScale);
  c.fillStyle = ink;
  c.fillRect(0, -5 * labelScale, length / 2, 5 * labelScale);
  c.font = 'bold ' + 12 * labelScale + 'px monospace';
  c.lineWidth = 3 * labelScale;
  c.strokeStyle = paper;
  c.strokeText('50 m', 0, -10 * labelScale);
  c.fillText('50 m', 0, -10 * labelScale);
  c.restore();
}

// Only moving tracks, instruments and vehicle markers repaint each frame.
export function createEarthMap(canvas: HTMLCanvasElement) {
  const c = canvas.getContext('2d')!;
  const plate = document.createElement('canvas');
  let lastCompact: boolean | undefined,
    density = 1;
  return (units: EarthUnit[], selectedId?: string, compact = false) => {
    const w = canvas.width,
      h = canvas.height;
    if (!w || !h) return;
    if (plate.width !== w || plate.height !== h || lastCompact !== compact) {
      plate.width = w;
      plate.height = h;
      lastCompact = compact;
      density = canvas.clientWidth ? w / canvas.clientWidth : 1;
      atlas(plate.getContext('2d')!, compact, density);
    }
    c.save();
    c.drawImage(plate, 0, 0);
    const size = compact
      ? Math.min(w / 650, h / 330)
      : Math.min(w / 425, h / 280, Math.max(0.89 * density, Math.sqrt(w * h) / 810));
    for (const unit of units) {
      const drone = unit.kind === 'Drone',
        color = drone ? vermilion : ink;
      const points = unit.trail.map((p) => ({ x: p.x * w, y: p.y * h }));
      c.lineCap = 'round';
      c.lineJoin = 'round';
      line(c, points, paper, size * 5.3);
      line(c, points, color, size * 3.2);
      const x = unit.x * w,
        y = unit.y * h,
        selected = unit.id === selectedId;
      const bearing = (unit.heading * tau) / 360;
      const direction = Math.atan2((Math.sin(bearing) * w) / W, (Math.cos(bearing) * h) / H);
      c.save();
      c.translate(x, y);
      c.scale(size, size);

      // The fan scans along the direction of travel. Frames are pure functions
      // of mission time, so pause freezes the scanner as well as the vehicle.
      c.save();
      c.rotate(direction - Math.PI / 2 + 0.32 * Math.sin(unit.seconds * 2));
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, drone ? 76 : 58, -0.53, 0.53);
      c.closePath();
      c.fillStyle = drone ? '#f0a32a55' : '#0a817b49';
      c.fill();
      c.strokeStyle = color + '99';
      c.lineWidth = 1;
      c.stroke();
      c.restore();
      if (selected) {
        const radius = 29 + 6 * ((unit.seconds / 2) % 1);
        c.beginPath();
        c.arc(0, 0, radius, 0, tau);
        c.strokeStyle = color;
        c.lineWidth = 1.7;
        c.stroke();
        c.setLineDash([3, 4]);
        c.beginPath();
        c.arc(0, 0, 25, 0, tau);
        c.stroke();
        c.setLineDash([]);
      }
      spot(c, 1.3, 2.4, 20, '#20180546');
      spot(c, 0, 0, 20, paper);
      spot(c, 0, 0, 17.8, color);
      c.save();
      c.rotate(direction);
      c.fillStyle = paper;
      c.strokeStyle = paper;
      c.lineWidth = 2.8;
      if (drone) {
        c.beginPath();
        c.moveTo(-8, -8);
        c.lineTo(8, 8);
        c.moveTo(8, -8);
        c.lineTo(-8, 8);
        c.stroke();
        for (const a of [-7, 7])
          for (const b of [-7, 7]) {
            spot(c, a, b, 4.5, paper);
            spot(c, a, b, 2.65, color);
          }
        spot(c, 0, 0, 3.9, paper);
      } else {
        for (const a of [-10, 6]) for (const b of [-8, 1]) c.fillRect(a, b, 4, 7);
        c.fillRect(-4.5, -11, 9, 21);
        c.fillStyle = color;
        c.fillRect(-2.8, 1, 5.6, 5);
        c.fillStyle = paper;
        c.fillRect(-7, -10, 14, 2.6);
      }
      c.beginPath();
      c.moveTo(0, -25);
      c.lineTo(-4, -19);
      c.lineTo(4, -19);
      c.closePath();
      c.fillStyle = color;
      c.fill();
      c.lineWidth = 1;
      c.stroke();
      c.restore();
      if (!compact) {
        const label = selected && w > 700 * density ? unit.kind + ' ' + unit.id : unit.id;
        c.font = 'bold 13px monospace';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        const width = c.measureText(label).width + 14;
        const left = x > w * 0.5;
        const dx = left ? -width - 25 : 25,
          dy = y < h / 2 ? 8 : -29;
        c.fillStyle = selected ? color : paper;
        c.fillRect(dx, dy, width, 21);
        c.strokeStyle = selected ? paper : color;
        c.lineWidth = 1.5;
        c.strokeRect(dx, dy, width, 21);
        c.fillStyle = selected ? paper : color;
        c.fillText(label, dx + width / 2, dy + 11);
      }
      c.restore();
    }
    c.restore();
  };
}
