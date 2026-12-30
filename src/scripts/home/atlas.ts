import type { Discovery } from './discovery';
import { galaxies } from './survey';
import type { Wanderer } from './encounters';

const tau = Math.PI * 2;
type Context = CanvasRenderingContext2D;

function dot(c: Context, x: number, y: number, r: number, fill: string) {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fill();
}

function light(c: Context, x: number, y: number, r: number, colour: string) {
  const gradient = c.createRadialGradient(x, y, 0, x, y, r);
  gradient.addColorStop(0, colour);
  gradient.addColorStop(0.35, colour.slice(0, 7) + '36');
  gradient.addColorStop(1, colour.slice(0, 7) + '00');
  c.fillStyle = gradient;
  c.fillRect(x - r, y - r, 2 * r, 2 * r);
}

// One fixed dust plate per camera. Cluster gas around real catalogue
// positions, leaving the dark lanes between arms transparent.
function plate(
  c: Context,
  w: number,
  h: number,
  world: Discovery,
  focus: number,
  unit: number,
  left: number,
  top: number,
) {
  let seed = 275;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const all = focus < 0;
  const sky = c.createLinearGradient(0, 0, w, h);
  sky.addColorStop(0, '#101e30');
  sky.addColorStop(0.5, '#0c192a');
  sky.addColorStop(1, '#152029');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = 'lighter';
  // A faint, mottled dust band behind the foreground galaxies.
  for (let i = 0; i < 1200; i++) {
    const x = rand() * w;
    const y =
      h * (0.96 - (0.8 * x) / w + 0.15 * Math.sin((x / w) * 7) + (rand() + rand() + rand() - 1.5) * 0.4);
    c.globalAlpha = 0.008 + rand() * 0.035;
    light(c, x, y, 10 + rand() * 90, i % 3 ? '#1b435a' : '#583043');
  }
  for (let i = 0; i < (w * h) / 122; i++) {
    c.globalAlpha = 0.06 + rand() ** 4 * 0.51;
    dot(c, rand() * w, rand() * h, 0.18 + rand() ** 4 * 0.72, i % 3 ? '#a1cade' : '#eed3be');
  }
  let offset = 0;
  for (const [i, g] of galaxies.entries()) {
    const start = offset;
    offset += g.stars.length;
    if (!all && i !== focus) continue;
    const cx = g.x * unit + left,
      cy = g.y * unit + top;
    const radius = g.stars.at(-1)!.r * unit;
    const tint = ['#80c7ee', '#d18e8c', '#7eade6', '#d49770', '#8ccabf'][i];
    const warm = ['#ffb573', '#d68267', '#e8ae81', '#f39256', '#d6a26d'][i];
    const size = all ? Math.min(1, radius / 127) : 1.12;
    c.globalAlpha = 0.31;
    light(c, cx, cy, 1.37 * radius, tint);
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < g.stars.length; j += pass ? 1 : 3) {
        const s = g.stars[j],
          x = s.x * unit + left,
          y = s.y * unit + top;
        const known = j < world.frontier[i] || world.surveyed.has(j + start);
        const colour = s.hue > 0.69 ? warm : tint;
        const inner = Math.min(1, s.r / 680);
        const strength = (known ? 1 : 0.65) * (all ? 0.54 : 0.86) * (0.11 + 0.89 * inner);
        if (!pass) {
          // Clumps of ionised gas stretch along the spiral arms.
          c.globalAlpha = (0.042 + 0.08 * rand()) * strength;
          light(c, x, y, radius * (0.021 + rand() * 0.09), colour);
          continue;
        }
        const r = (0.23 + s.size * 1.04) * size;
        if (s.size > 0.76) {
          c.globalAlpha = 0.19 * strength;
          light(c, x, y, 6.7 * r, colour);
        }
        c.globalAlpha = (0.29 + s.size * 0.62) * strength;
        dot(c, x, y, Math.max(0.18, r), s.hue > 0.8 ? '#ffd59a' : s.hue < 0.35 ? '#cdeaff' : tint);
      }
    }
    c.save();
    c.translate(cx, cy);
    c.rotate([-0.18, 0.37, -0.47, 0.24, -0.25][i]);
    c.scale(1, [0.57, 0.65, 0.42, 0.82, 0.5][i]);
    c.globalAlpha = i === 0 ? 0.38 : 0.34;
    light(c, 0, 0, radius * 0.48, warm);
    light(c, 0, 0, radius * 0.22, '#ffd3a1');
    c.restore();
    c.save();
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    const wash = c.createRadialGradient(cx, cy, 0, cx, cy, radius * 0.67);
    wash.addColorStop(0, i === 0 ? '#132439f7' : '#281e37b0');
    wash.addColorStop(0.34, i === 0 ? '#122130a2' : '#221c382e');
    wash.addColorStop(1, '#18284100');
    c.fillStyle = wash;
    c.fillRect(cx - radius, cy - radius, 2 * radius, 2 * radius);
    c.restore();
  }
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 1;
}

function planet(c: Context, r: number, i: number) {
  c.save();
  c.rotate(i % 2 ? 0.33 : -0.53);
  const tone = ['#6fa0ac', '#b68b68', '#9a765c', '#689790'][i % 4];
  dot(c, 0, 0, r, tone);
  c.clip();
  for (let j = -15; j < 16; j++) {
    c.fillStyle = j % 3 ? '#2516322c' : '#ffe9b742';
    c.fillRect(-r, (j * r) / 15, 2 * r, r * (0.03 + 0.06 * ((j + 16) % 2)));
  }
  const shadow = c.createRadialGradient(-0.62 * r, -0.65 * r, 0, -0.6 * r, -0.62 * r, 1.84 * r);
  shadow.addColorStop(0, '#ffe9b58f');
  shadow.addColorStop(0.28, '#40281b00');
  shadow.addColorStop(0.67, '#030c1ac0');
  shadow.addColorStop(1, '#030917');
  c.fillStyle = shadow;
  c.fillRect(-r, -r, 2 * r, 2 * r);
  c.restore();
  c.beginPath();
  c.arc(0, 0, r, Math.PI * 0.96, Math.PI * 1.81);
  c.strokeStyle = '#ffe8bdad';
  c.lineWidth = 0.95;
  c.stroke();
}

function singularity(c: Context, r: number, seconds: number) {
  c.save();
  c.rotate(seconds < 0 ? 0.31 : -0.26);
  light(c, 0, 0, r * 3.4, '#b44c27b8');
  // Inclined accretion disc, with its far edge bent over the shadow.
  c.lineWidth = 0.65;
  for (let j = 0; j < 18; j++) {
    const d = 1.24 + j * 0.089;
    c.strokeStyle = j % 3 ? '#df7b4c66' : '#f7b97491';
    c.beginPath();
    c.ellipse(0, 0, d * r, 0.18 * d * r, 0, 0, tau);
    c.stroke();
  }
  dot(c, 0, 0, r, '#020408');
  for (let j = 0; j < 7; j++) {
    c.beginPath();
    c.ellipse(0, 0, r * 2.48, r * (0.13 + j * 0.026), 0, 0, Math.PI);
    c.strokeStyle = j < 2 ? '#ffcb89ad' : '#f9944d62';
    c.lineWidth = Math.max(0.6, r * 0.055);
    c.stroke();
  }
  for (let j = 0; j < 5; j++) {
    c.lineWidth = j === 0 ? 1.3 : 1;
    c.strokeStyle = j === 0 ? '#ffcf8a' : '#ef773e68';
    c.beginPath();
    c.ellipse(0, 0, r + j * 0.85, r + j * 0.8, 0, Math.PI, 2 * Math.PI);
    c.stroke();
  }
  for (let j = 0; j < 80; j++) {
    const a = j * 5.44 + seconds * (1.2 + (j % 7) * 0.08);
    const d = r * (1.07 + (j % 9) * 0.155);
    const x = d * Math.cos(a),
      y = d * 0.16 * Math.sin(a);
    if (y < 0 && Math.abs(x) < r) continue;
    dot(c, x, y, 0.45 + (j % 3) * 0.21, j % 4 ? '#f99f55ac' : '#ffc580da');
  }
  c.restore();
}

export function morning(c: Context, x: number, y: number, r: number, time: number) {
  c.save();
  c.translate(x, y);
  c.globalCompositeOperation = 'source-over';
  const halo = c.createRadialGradient(0, 0, 0, 0, 0, r * 1.8);
  halo.addColorStop(0, '#fff4a5');
  halo.addColorStop(0.09, '#ffbb32f8');
  halo.addColorStop(0.2, '#f9911eb0');
  halo.addColorStop(0.53, '#f69b1550');
  halo.addColorStop(1, '#f5830900');
  c.fillStyle = halo;
  c.fillRect(-r * 2, -r * 2, 4 * r, 4 * r);
  c.shadowBlur = 8;
  c.shadowColor = '#ffad2d';
  for (let i = 0; i < 8; i++) {
    c.rotate(Math.PI / 4);
    c.fillStyle = '#fffbdc';
    c.beginPath();
    c.moveTo(-r * 0.068, 0);
    c.lineTo(0, (i % 2 === 0 ? 0.66 : 1.5) * r * (1 + 0.085 * Math.sin(time * 2)));
    c.lineTo(r * 0.068, 0);
    c.fill();
  }
  dot(c, 0, 0, 0.116 * r, '#fffde8');
  c.restore();
}

function caption(c: Context, text: string, x: number, y: number, colour: string, size: number) {
  c.font = '500 ' + size + 'px monospace';
  c.textAlign = 'center';
  c.lineWidth = 3.5;
  c.strokeStyle = '#0a1725c7';
  c.strokeText(text, x, y);
  c.fillStyle = colour;
  c.fillText(text, x, y);
}

// A moving tide of small particles peels away from the galaxy arms as
// compact objects pass. Sampling past positions makes the wakes reproducible
// when resuming from a saved mission or moving between cameras.
function streams(c: Context, objects: Wanderer[], unit: number, left: number, top: number, time: number) {
  c.save();
  c.globalCompositeOperation = 'lighter';
  // Show the differential pull on loose material at the ends of the arms.
  // Use a softened inverse-square field relative to each galaxy's centre.
  for (const mass of objects) {
    if (mass.kind === 'planet') continue;
    const strength = mass.kind === 'black-hole' ? 1.35e8 : 4.8e7;
    for (const g of galaxies) {
      const dx = mass.x - g.x,
        dy = mass.y - g.y;
      if (dx * dx + dy * dy > 3200 ** 2) continue;
      const base = strength / (dx * dx + dy * dy + 260 ** 2) ** 1.5;
      for (let j = Math.floor(g.stars.length * 0.43); j < g.stars.length; j += 7) {
        const particle = g.stars[j];
        const x = mass.x - particle.x,
          y = mass.y - particle.y;
        const d2 = x * x + y * y;
        if (d2 > 1500 ** 2) continue;
        const pull = strength / (d2 + 260 ** 2) ** 1.5;
        const u = x * pull - dx * base,
          v = y * pull - dy * base;
        c.globalAlpha = 0.52 * (1 - d2 / 1500 ** 2);
        dot(
          c,
          (particle.x + u) * unit + left,
          (particle.y + v) * unit + top,
          0.55 + particle.size,
          '#ffd6ac',
        );
      }
    }
  }
  for (const obj of objects) {
    const hole = obj.kind === 'black-hole';
    const count = hole ? 260 : obj.kind === 'star' ? 68 : 25;
    const reach = hole ? 1240 : 490;
    // Feed each compact object from both sides of its orbit, fading
    // each stream with separation to avoid a jump at a change of neighbour.
    const sources = galaxies
      .map((g) => ({
        angle: Math.atan2(g.y - obj.y, g.x - obj.x),
        weight: Math.max(0, 1 - Math.hypot(g.x - obj.x, g.y - obj.y) / 3200),
      }))
      .filter((s) => s.weight > 0);
    if (!sources.length) continue;
    for (let i = 0; i < count; i++) {
      const age = (i * 0.618 + time * (hole ? 0.085 : 0.134)) % 1;
      const anchor = obj.trail[Math.floor((obj.trail.length - 1) * age)];
      const r = (1 - age) ** 1.55 * (reach + Math.cos(i * 221.47) * 145);
      const source = sources[i % sources.length];
      const a = source.angle + age ** 3 * (hole ? 7 : 2.6) + Math.sin(i * 4.73) * 0.12;
      const x = anchor.x + Math.cos(a) * r,
        y = anchor.y + Math.sin(a) * r;
      c.globalAlpha = (0.15 + 0.69 * age) * source.weight;
      dot(c, x * unit + left, y * unit + top, 0.38 + (i % 5) * 0.18, hole ? '#ffc37c' : '#95d6e1');
    }
  }
  c.restore();
}

export function createAtlas(world: Discovery) {
  const layer = document.createElement('canvas');
  const texture = layer.getContext('2d')!;
  let cache = '';
  return (
    ctx: CanvasRenderingContext2D,
    focus: number,
    unit: number,
    left: number,
    top: number,
    objects: Wanderer[],
  ) => {
    const { width, height } = ctx.canvas;
    const time = world.clock.seconds;
    const key = [width, height, unit, left, top, focus, world.clock.cycle, world.mapped].join('/');
    const scale = ctx.getTransform().a / unit;
    const wide = width / scale,
      tall = height / scale;
    const compact = wide < 670 || tall < 350;
    const all = focus < 0;
    if (key !== cache) {
      cache = key;
      layer.width = width;
      layer.height = height;
      texture.scale(scale, scale);
      plate(texture, wide, tall, world, focus, unit, left, top);
    }
    ctx.save();
    ctx.resetTransform();
    ctx.drawImage(layer, 0, 0);
    ctx.scale(scale, scale);
    streams(ctx, objects, unit, left, top, time);
    for (const [i, obj] of objects.entries()) {
      const x = obj.x * unit + left,
        y = obj.y * unit + top;
      const r = Math.max(compact ? 6 : 10, Math.min(23, obj.radius * unit * 1.17));
      if (x < -r * 4 || y < -r * 4 || x > wide + r * 4 || y > tall + r * 4) continue;
      ctx.save();
      ctx.translate(x, y);
      if (obj.kind === 'black-hole') singularity(ctx, r, obj.x < 0 ? time : -time);
      else if (obj.kind === 'planet') planet(ctx, r, i);
      else {
        light(ctx, 0, 0, r * 2.9, '#8ecce69a');
        light(ctx, 0, 0, r * 0.94, '#faedd0');
        dot(ctx, 0, 0, r * 0.29, '#fff0cf');
      }
      ctx.restore();
    }
    if (all) {
      for (const [i, g] of galaxies.entries()) {
        const x = g.x * unit + left,
          y = g.y * unit + top;
        const r = g.stars.at(-1)!.r * unit;
        const above = y - r * 0.78 - 6;
        const ty = g.y < 0 && above > 59 ? above : Math.min(tall - 10, y + r * 0.78 + (compact ? 12 : 16));
        if (i && tall < 330) continue;
        caption(
          ctx,
          i === 0 ? 'Morning Star' : g.name,
          x,
          ty,
          i === 0 ? '#ffdb8b' : '#a0b6c5',
          compact ? 10 : 12,
        );
      }
    }
    ctx.restore();
  };
}
