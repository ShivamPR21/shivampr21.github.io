import { createEarthMap, type EarthUnit } from './earth';
import { bodies } from './survey';
import type { Fleet } from './fleet';
import type { Point } from './navigation';

// Draw only the active glass. The canvas and illustration use identical
// intrinsic dimensions and object-fit so the display stays inside its bezel.
export function instrumentDisplay(canvas: HTMLCanvasElement, fleet: Fleet) {
  const ctx = canvas.getContext('2d')!;
  if (!ctx) return () => {};
  const cyan = '#75f1e9',
    gold = '#ffc875',
    green = '#40c3be';

  function node(p: Point, r: number, colour: string) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, 2 * Math.PI);
    ctx.fillStyle = colour;
    ctx.shadowBlur = 8;
    ctx.shadowColor = colour;
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  function connect(a: Point, b: Point, strength: number, colour: string, t: number) {
    ctx.strokeStyle = colour;
    ctx.globalAlpha = 0.16 + 0.54 * strength;
    ctx.lineWidth = 0.68 + strength;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (strength > 0.32) {
      const u = (t * (0.31 + strength * 0.27) + a.y * 0.71 + b.y * 0.318) % 1;
      node({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }, 1.75, '#e4faff');
    }
  }

  const earth = document.createElement('canvas');
  earth.width = 540;
  earth.height = 292;
  const feed = createEarthMap(earth);

  return (time: number, units: EarthUnit[], selected: string) => {
    ctx.clearRect(355, 410, 790, 210);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(374, 448);
    ctx.lineTo(884, 436);
    ctx.lineTo(884, 582);
    ctx.lineTo(422, 604);
    ctx.closePath();
    ctx.clip();
    const glass = ctx.createLinearGradient(402, 440, 870, 597);
    glass.addColorStop(0, '#0d303d');
    glass.addColorStop(0.48, '#031b29');
    glass.addColorStop(1, '#04202c');
    ctx.fillStyle = glass;
    ctx.fillRect(365, 425, 525, 185);
    ctx.translate(430, 467);
    ctx.rotate(-0.039);
    ctx.scale(0.685, 1);
    ctx.fillStyle = '#255461';
    for (let x = -38; x < 460; x += 11) for (let y = -18; y < 151; y += 11) ctx.fillRect(x, y, 1.25, 1.25);
    ctx.font = 'bold 10px monospace';
    ctx.fillStyle = cyan;
    ctx.fillText('INPUTS', -6, 1);
    ctx.fillText('POLICY GRAPH', 130, 1);
    ctx.fillText('THRUST', 353, 1);

    // The lower row of the input graph carries surface telemetry.
    // Route each unit's position and sampling phase to the policy nodes.
    const sensors = bodies.map((_, i) => ({ x: 12 + i * 3, y: 17 + 24 * i }));
    const states = Array.from({ length: 5 }, (_, i) => ({
      x: 220 + 11 * Math.cos(time * 0.47 + i * 2),
      y: 19 + i * 24,
    }));
    const output = Array.from({ length: 3 }, (_, i) => ({ x: 302, y: 23 + 41 * i }));
    const craft = fleet.ships.map((ship, i) => ({
      x: 117 + Math.sin(ship.heading) * 18 + 8 * Math.cos(0.45 * time + ship.id),
      y: 11 + ((i + 0.5) / fleet.ships.length) * 112,
    }));
    units.forEach((unit, i) => {
      const source = { x: 8 + i * 14, y: 112 + unit.y * 10 };
      const state = states[Math.floor(unit.x * states.length)];
      connect(source, state, 0.5 + 0.5 * Math.cos((unit.heading * Math.PI) / 180), green, time);
      node(source, unit.id === selected ? 6 : 4, unit.id === selected ? gold : green);
    });
    fleet.ships.forEach((ship, i) => {
      const point = craft[i];
      sensors.forEach((source, k) => {
        const b = bodies[k];
        const influence = b.r / Math.hypot(b.x - ship.at.x, b.y - ship.at.y);
        connect(source, point, influence, cyan, time);
      });
      states.forEach((state, k) => {
        const weight = [
          ship.thrust,
          Math.min(1, Math.hypot(ship.velocity.x, ship.velocity.y) / 32),
          ship.avoiding ? 1 : 0.05,
          (1 + Math.cos(ship.heading)) / 2,
          ship.phase === 'survey' ? 0.65 : 0.2,
        ][k];
        connect(point, state, weight, ship.avoiding ? gold : cyan, time);
      });
    });
    for (const [i, p] of states.entries()) {
      for (const [j, q] of output.entries()) connect(p, q, 0.55 + 0.32 * Math.cos(i * j + time), gold, time);
      node(p, 4.2, cyan);
    }
    sensors.forEach((p) => node(p, 4.5, gold));
    craft.forEach((p, i) =>
      node(p, 3.7 + fleet.ships[i].thrust * 2.8, fleet.ships[i].avoiding ? gold : cyan),
    );
    output.forEach((p) => node(p, 5.2, gold));
    ctx.fillStyle = '#32606a';
    ctx.fillRect(331, -7, 1, 134);
    for (let i = 0; i < fleet.capacity; i++) {
      const ship = fleet.ships[i];
      const y = i * 13 + 16;
      ctx.fillStyle = '#214653';
      ctx.fillRect(373, y, 57, 5);
      if (!ship) continue;
      ctx.fillStyle = ship.avoiding ? gold : green;
      ctx.fillRect(373, y, Math.max(1, ship.thrust * 57), 5);
      ctx.fillStyle = '#d0eee3';
      ctx.fillText(String(ship.id).padStart(3, '0'), 345, y + 6);
    }
    ctx.restore();

    // The full-size Earth chart and this monitor share a telemetry frame.
    feed(units, selected, true);
    ctx.save();
    ctx.translate(731, 440);
    ctx.transform(1, -0.031, 0, 1, 0, 0);
    ctx.fillStyle = '#061f29';
    ctx.fillRect(-4, -2, 269, 150);
    ctx.drawImage(earth, 0, 0, 261, 143);
    ctx.fillStyle = '#0a3539ee';
    ctx.fillRect(0, 0, 107, 18);
    ctx.fillStyle = '#d9f8e2';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('EARTH / ' + selected, 9, 13);
    ctx.restore();

    // Registration marks on the narrow, separate telescope feed.
    const aim = { x: 1059 + 14 * Math.sin(time * 0.48), y: 507 + 9 * Math.cos(time * 0.6) };
    ctx.strokeStyle = '#ffefb7cb';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(aim.x, aim.y, 15, 0, 2 * Math.PI);
    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      ctx.moveTo(aim.x + Math.cos(a) * 11, aim.y + Math.sin(a) * 11);
      ctx.lineTo(aim.x + Math.cos(a) * 22, aim.y + Math.sin(a) * 22);
    }
    ctx.stroke();
  };
}
