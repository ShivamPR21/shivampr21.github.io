import { encounters } from './encounters';
import { namedTargets, pickTarget, targetName, targetPosition } from './targets';
import { bunker, hullRadius, type Ship } from './fleet';
import { missionControl, phase, shipName } from './mission-control';
import { giant, moon, ember, star, stars, bodies, galaxies, catalog, nearestGalaxy } from './survey';
import { Discovery, days } from './discovery';
import { earthSurvey, createEarthMap } from './earth';
import { createAtlas, morning } from './atlas';
import type { Point } from './navigation';

const tau = 2 * Math.PI;
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const colours = ['#a43813', '#185452', '#66502f'];
const format = (n: number) => n.toLocaleString('en-US');
function write(el: Element, text: string) {
  if (el.textContent !== text) el.textContent = text;
}

function startChart(figure: HTMLElement) {
  const sky = figure.querySelector<HTMLCanvasElement>('[data-sky]')!;
  const map = figure.querySelector<HTMLCanvasElement>('[data-map]')!;
  const earth = figure.querySelector<HTMLCanvasElement>('[data-earth]')!;
  const dialog = figure.querySelector('dialog')!;
  const planet = figure.querySelector<HTMLImageElement>('[data-planet]')!;
  const landscape = figure.querySelector<HTMLImageElement>('.landscape')!;
  const open = figure.querySelector<HTMLButtonElement>('[data-chart-open]')!;
  const count = open.querySelector('small')!;
  const survey = dialog.querySelector<HTMLElement>('[data-survey]')!;
  const clock = dialog.querySelector<HTMLElement>('[data-clock]')!;
  const label = dialog.querySelector('strong')!;
  const scales = dialog.querySelectorAll<HTMLButtonElement>('[data-scale]');
  const pause = figure.querySelectorAll<HTMLButtonElement>('[data-pause]');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  if (!sky.getContext('2d') || !map.getContext('2d') || !earth.getContext('2d')) return;

  let store: Storage | undefined;
  try {
    store = window.localStorage;
  } catch {
    /* Private browsing */
  }
  const world = new Discovery(Date.now(), store);
  const fleet = world.fleet.ships;
  let fromBase = false;
  const telemetry = missionControl(dialog, world, () => {
    fromBase = false;
    draw(true);
  });
  const groundMap = createEarthMap(earth);
  const atlas = createAtlas(world);
  const enter = figure.querySelector<HTMLButtonElement>('.enter-room')!;
  const panel = dialog.querySelector<HTMLElement>('.control-room')!;
  const views = dialog.querySelectorAll<HTMLButtonElement>('[data-view]');
  const chooseShip = dialog.querySelector<HTMLSelectElement>('[data-ship]')!;
  const chooseUnit = dialog.querySelector<HTMLSelectElement>('[data-unit]')!;
  const galaxy = dialog.querySelector<HTMLSelectElement>('[data-galaxy]')!;
  galaxies.forEach((g, i) => galaxy.add(new Option(g.name + (i === 0 ? ' · Home' : ''), String(i))));
  const title = dialog.querySelector('h2')!;
  const note = dialog.querySelector('.map-footer p span')!;
  const instruction = note.textContent!;
  let launchOffset = { x: 0, y: 0 };
  let feedback = '',
    feedbackEnd = 0;
  let paused = motion.matches,
    visible = false;
  let frame = 0,
    last = 0,
    time = world.clock.seconds,
    lastReadout = -1,
    scale = 0,
    zoom = 1;
  let width = 0,
    height = 0,
    unit = 1,
    left = 0,
    top = 0;
  let cursor: Point | undefined;
  const lock = (p: Point) =>
    pickTarget(
      p,
      unit,
      dialog.open ? scale : 0,
      galaxy.selectedIndex,
      dialog.open && scale >= 2 ? encounters(time) : [],
    );
  chooseShip.add(new Option('From base', '0'));
  let lens: Point;
  let ctx = sky.getContext('2d')!;
  const current = () => fleet.find((ship) => ship.id === world.selected);
  const ground = () => earthSurvey(world.clock.seconds, world.clock.cycle);

  function projectMap() {
    const focus = scale === 3 ? { x: 0, y: 0 } : galaxies[galaxy.selectedIndex];
    if (scale < 2) {
      unit = Math.min(width / 370, height / 302) * zoom;
      left = width / 2 - 180 * unit;
      top = height / 2 - 100 * unit;
    } else {
      const available = Math.max(100, height - (width <= 720 ? 132 : 100));
      unit =
        scale === 3 ? Math.min(width / 12000, available / 7030) : Math.min(width / 3500, available / 2300);
      left = width / 2 - focus.x * unit;
      top = (height + 25) / 2 - focus.y * unit;
    }
    const dpr = Math.min(devicePixelRatio, 2);
    ctx.setTransform(dpr * unit, 0, 0, dpr * unit, dpr * left, dpr * top);
  }

  function resize() {
    if (dialog.open && !panel.hidden) {
      draw(true);
      return;
    }
    const canvas = dialog.open ? (earth.parentElement!.hidden ? map : earth) : sky;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    if (canvas === earth) {
      draw(true);
      return;
    }
    ctx = canvas.getContext('2d')!;
    if (canvas === map) {
      projectMap();
    } else {
      // Keep the chart centred on the engraved star through object-fit cropping.
      const [ax, ay] = getComputedStyle(landscape)
        .objectPosition.split(' ')
        .map((s) => parseFloat(s) / 100);
      const cover = Math.max(width / 1859, height / 846);
      const sx = (width - 1859 * cover) * ax + 846 * cover;
      const sy = (height - 846 * cover) * ay + 185 * cover;
      unit = Math.min(width / 727, height / 341, sy / 60);
      // The telescope lens sits at (1186, 206) on the same engraving.
      lens = { x: star.x + (340 * cover) / unit, y: star.y + (21 * cover) / unit };
      left = sx - star.x * unit;
      top = sy - star.y * unit;
      // Project the hangar onto the rock face even when the image is cropped.
      launchOffset = {
        x: star.x + (344 * cover) / unit - bunker.x,
        y: star.y + (389 * cover) / unit - bunker.y,
      };
      ctx.setTransform(dpr * unit, 0, 0, dpr * unit, dpr * left, dpr * top);
    }
    draw();
  }

  function circle(p: Point, r: number, fill: string) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, tau);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function rim(p: Point, r: number, stroke: string, line = 0.7) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, tau);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = line;
    ctx.stroke();
  }
  function glow(p: Point, r: number, colour: string) {
    const light = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    light.addColorStop(0, colour);
    light.addColorStop(1, colour.slice(0, 7) + '00');
    ctx.fillStyle = light;
    ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
  }

  function heavens(full: boolean) {
    const mapped = world.frontier[0];
    const radius = stars[mapped - 1].r;
    ctx.save();
    if (!full) {
      // Feather the star field into the sky above the headlands.
      const mist = ctx.createRadialGradient(171, 78, 25, 171, 78, 194);
      mist.addColorStop(0, '#40596f4a');
      mist.addColorStop(1, '#34517400');
      ctx.translate(171, 78);
      ctx.scale(1, 0.53);
      ctx.translate(-171, -78);
      ctx.fillStyle = mist;
      ctx.fillRect(-30, -120, 410, 400);
      ctx.restore();
      ctx.save();
    } else {
      glow(star, 155, '#ffd5878a');
      ctx.setLineDash([1 / unit, 5 / unit]);
      for (const r of [50, 100, 150, 200, 300, 600, 900, 1200, 1500]) {
        rim(star, r, '#56431c60', 0.7 / unit);
      }
      ctx.setLineDash([]);
      if (mapped < stars.length) {
        ctx.save();
        ctx.translate(star.x, star.y);
        ctx.transform(1, -0.18, 0.11, 0.55, 0, 0);
        rim({ x: 0, y: 0 }, radius, '#ab502690', 0.9 / unit);
        ctx.restore();
      }
    }
    for (const s of stars) {
      if (!full && s.r > 260) break;
      if (
        s.x * unit + left < 0 ||
        s.y * unit + top < 0 ||
        s.x * unit + left > width ||
        s.y * unit + top > height
      )
        continue;
      const falloff = full ? 1 : clamp((1 - Math.hypot((s.x - 176) / 177, (s.y - 82) / 91)) * 3, 0, 1);
      if (!falloff) continue;
      const r = full
        ? ((0.9 + s.size * 1.48) * Math.max(0.7, Math.min(1.25, unit ** 0.16))) / unit
        : 0.54 + s.size * 1.19;
      ctx.globalAlpha = falloff * (s.r > radius ? 0.4 : 0.74 + 0.2 * Math.sin(s.x + time));
      const tone = full ? (s.hue > 0.73 ? '#c44811' : '#124746') : s.hue > 0.18 ? '#fffde1' : '#3c4444';
      if (s.size > 0.73 && (unit > 0.5 || !full)) {
        ctx.fillStyle = tone;
        ctx.fillRect(s.x - r * 2, s.y - r * 0.21, 4 * r, r * 0.42);
        ctx.fillRect(s.x - r * 0.21, s.y - r * 2, r * 0.42, 4 * r);
      } else circle(s, r, tone);
    }
    ctx.restore();
  }

  function telescope() {
    const focus = cursor ?? {
      x: star.x + Math.cos(0.49 * time) * 24,
      y: star.y + 32 * Math.sin(0.49 * time),
    };
    const light = ctx.createLinearGradient(lens.x, lens.y, focus.x, focus.y);
    light.addColorStop(0, '#fff8dacc');
    light.addColorStop(1, '#fff1a500');
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.moveTo(lens.x, lens.y);
    ctx.lineTo(focus.x, focus.y - 16);
    ctx.lineTo(focus.x, focus.y + 16);
    ctx.fill();
    ctx.lineWidth = 0.98;
    ctx.strokeStyle = '#fffacaa8';
    ctx.beginPath();
    ctx.moveTo(lens.x, lens.y);
    ctx.lineTo(focus.x, focus.y);
    ctx.stroke();
    glow(lens, 9, '#fff5a9f0');
  }

  function worlds(full: boolean) {
    ctx.save();
    ctx.setLineDash([1.7, 3.5]);
    for (const b of bodies) rim(b, b.r, '#443b2a94', 0.68);
    ctx.setLineDash([]);
    if (planet.complete && planet.naturalWidth) ctx.drawImage(planet, giant.x - 71, giant.y - 35, 145, 70);
    for (const [p, r, light, mid, shadow] of [
      [moon, 17, '#fff3b1', '#d46428', '#512923'],
      [ember, 8, '#f9e5a4', '#678d8a', '#153936'],
    ] as const) {
      const gradient = ctx.createRadialGradient(
        p.x - r * 0.47,
        p.y - r * 0.5,
        0,
        p.x - r * 0.4,
        p.y - r * 0.52,
        r * 1.6,
      );
      gradient.addColorStop(0, light);
      gradient.addColorStop(0.46, mid);
      gradient.addColorStop(0.87, shadow);
      gradient.addColorStop(1, '#ed9742');
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, tau);
      ctx.fillStyle = gradient;
      ctx.fill();
      ctx.save();
      ctx.clip();
      for (let i = 0; i < 100; i++) {
        const x = p.x + Math.cos(i * 13.77) * r,
          y = p.y + Math.sin(i * 3.63) * r;
        circle({ x, y }, 0.6 + (i % 6) * 0.36, i % 2 ? '#f7ce833b' : '#3b2b273b');
      }
      ctx.restore();
    }
    glow(star, 30, '#ffbe46d4');
    const sunRadius = full ? 7 : 3;
    circle(star, sunRadius, '#fffede');
    ctx.translate(star.x, star.y);
    for (let i = 0; i < 8; i++) {
      ctx.rotate(tau / 8);
      ctx.fillStyle = '#fffbd2';
      ctx.beginPath();
      ctx.moveTo(-1, 0);
      ctx.lineTo(0, i % 2 ? 19 : 11);
      ctx.lineTo(1, 0);
      ctx.fill();
    }
    ctx.restore();
  }

  function hangar() {
    ctx.save();
    ctx.translate(bunker.x, bunker.y);
    if (!dialog.open) ctx.translate(launchOffset.x, launchOffset.y);
    ctx.rotate(-0.38);
    ctx.beginPath();
    ctx.ellipse(0, 0, 13, 5, 0, 0, tau);
    ctx.fillStyle = '#262b24';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#ac875c';
    ctx.stroke();
    for (const x of [-9, 9]) {
      glow({ x, y: 0 }, 5, '#ffaf34bd');
      circle({ x, y: 0 }, 1.3, '#ffda7d');
    }
    ctx.restore();
    if (dialog.open && zoom === 1 && width > 530) {
      ctx.fillStyle = '#644323';
      ctx.fillText('HANGAR', bunker.x, bunker.y + 8 + 13 / unit);
    }
  }

  function flight(ship: Ship) {
    const i = ship.id === world.selected ? 0 : 1 + (ship.id % 2);
    const ink = ship.avoiding ? '#c34c0c' : colours[i % colours.length];
    ctx.save();
    const pixel = 1 / unit;
    const bodyScale = hullRadius / 14.6;
    // Only the short climb from the bunker needs correction for the hero crop.
    if (!dialog.open && ship.at.y > 160) {
      const k = clamp((ship.at.y - 160) / (bunker.y - 160), 0, 1);
      ctx.translate(k * launchOffset.x, k * launchOffset.y);
    }
    ctx.strokeStyle = ink;
    const far = dialog.open && scale >= 2;
    if (far) ctx.strokeStyle = i === 0 ? '#f6e7c3' : '#abd2d4';
    ctx.globalAlpha = i === 0 ? 0.82 : ship.avoiding ? 0.72 : 0.34;
    ctx.lineWidth = (i === 0 ? 1.15 : 0.85) * pixel;
    ctx.setLineDash([4 * pixel, 3 * pixel]);
    ctx.beginPath();
    ctx.moveTo(ship.at.x, ship.at.y);
    for (const p of ship.path) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let j = 1; j < ship.trail.length; j++) {
      ctx.globalAlpha = (1 - j / ship.trail.length) * 0.86;
      ctx.lineWidth = (2.9 - j * 0.1) * bodyScale;
      ctx.beginPath();
      ctx.moveTo(ship.trail[j - 1].x, ship.trail[j - 1].y);
      ctx.lineTo(ship.trail[j].x, ship.trail[j].y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (far && scale === 3 && Math.hypot(ship.at.x - star.x, ship.at.y - star.y) * unit < 20) {
      ctx.restore();
      return;
    }
    ctx.translate(ship.at.x, ship.at.y);
    ctx.rotate(ship.heading);
    if (dialog.open && zoom < 0.5) {
      if (far) {
        ctx.scale(pixel, pixel);
        ctx.fillStyle = i === 0 ? '#f8f2d8' : '#a1d3d6';
        ctx.strokeStyle = '#09141e';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(i === 0 ? 7 : 5, 0);
        ctx.lineTo(-5, -3.4);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-5, 3.4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        return;
      }
      circle({ x: 0, y: 0 }, Math.max(3, pixel * (i === 0 ? 2.65 : 1.6)), ink);
      if (i === 0) rim({ x: 0, y: 0 }, 6 * pixel, '#ba3e1a', pixel);
      ctx.restore();
      return;
    }
    const size = bodyScale * (i === 0 ? 1 : 0.88);
    ctx.scale(size, size);
    glow({ x: -8, y: 0 }, 6 + ship.thrust * 9, '#ff9a24ed');
    ctx.fillStyle = ship.avoiding ? '#fa7212' : '#fff2bf';
    ctx.beginPath();
    ctx.moveTo(-7, -2);
    ctx.lineTo(-10 - ship.thrust * 11, 0);
    ctx.lineTo(-7, 2);
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 0.88;
    ctx.strokeStyle = '#263437';
    // Swept wings, twin nacelles and an illuminated keel.
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(1, side);
      ctx.fillStyle = side > 0 ? '#517072' : '#fff5da';
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-11, 8);
      ctx.lineTo(-6, 2);
      ctx.lineTo(-7, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(3, 1);
      ctx.lineTo(-8, 5);
      ctx.lineTo(-6, 2);
      ctx.fill();
      ctx.fillStyle = '#ffef9e';
      ctx.fillRect(-11, 2, 4, 1.35);
      ctx.restore();
    }
    ctx.fillStyle = '#fff8dc';
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-6, 2);
    ctx.lineTo(-5, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    circle({ x: 2, y: 0 }, 1.2, '#17615f');
    ctx.restore();
  }

  function marker(p: Point, colour: string) {
    rim(p, 7 / unit, colour, 1 / unit);
    circle(p, 2.1 / unit, colour);
  }

  function readouts() {
    const selected = current();
    const active = world.fleet.roster[world.selected - 1];
    const { day, reset } = world.clock;
    const date = new Date(reset).toUTCString().slice(5, 16);
    write(clock, 'Day ' + day + ' / ' + days + ' · Resets ' + date + ' UTC');
    if (!earth.parentElement!.hidden) {
      chooseUnit.value = world.sensor;
      return;
    }
    while (chooseShip.length > world.fleet.roster.length + 1) chooseShip.remove(chooseShip.length - 1);
    for (const [i, entry] of world.fleet.roster.entries()) {
      const status = entry.next ? 'Queued' : phase(fleet.find((s) => s.id === entry.id));
      const text = shipName(entry.id) + ' · ' + status;
      if (!chooseShip.options[i + 1]) chooseShip.add(new Option(text, String(entry.id)));
      else write(chooseShip.options[i + 1], text);
    }
    chooseShip.value = String(fromBase ? 0 : world.selected);
    const n = active?.missions ?? 0;
    const missions = n + ' round trip' + (n === 1 ? '' : 's');
    if (!panel.hidden) {
      write(label, 'Interstellar operations');
      write(note, 'TheMachine guides each flight and receives scans from all four Earth explorers.');
      return;
    }
    const location = active?.next
      ? 'Next stop · ' + targetName(active.nextId, active.next)
      : !selected
        ? 'Ready at the hangar'
        : selected.phase === 'return'
          ? 'Returning home'
          : 'En route to ' + targetName(selected.targetId, selected.target);
    write(
      label,
      performance.now() < feedbackEnd
        ? feedback
        : fromBase
          ? 'New mission from the hangar'
          : location + ' · ' + missions,
    );
    write(note, paused ? 'Tap an object, then press Play to fly.' : instruction);
    const detail = scale === 2;
    const total = detail ? galaxies[galaxy.selectedIndex].stars.length : catalog.length;
    const known = detail ? world.counts[galaxy.selectedIndex] : world.mapped;
    const delta = !detail && world.sinceVisit ? ' · +' + format(world.sinceVisit) + ' since last visit' : '';
    write(survey, format(known) + ' / ' + format(total) + ' stars mapped' + delta);
  }

  function draw(force = false) {
    time = world.clock.seconds;
    const full = dialog.open;
    write(count, format(world.mapped) + ' stars mapped');
    const update = force || time < lastReadout || time - lastReadout >= 0.125;
    if (full && update) {
      lastReadout = time;
      readouts();
    }
    if (full && !panel.hidden) {
      if (update) telemetry(ground(), paused);
      return;
    }
    if (full && !earth.parentElement!.hidden) {
      const sensors = ground();
      groundMap(sensors, world.sensor);
      if (update) {
        const u = sensors.find((s) => s.id === world.sensor)!;
        write(label, u.station + ' · ' + u.speed.toFixed(1) + ' m/s · ' + format(u.observations) + ' scans');
        write(note, 'Sent to TheMachine · ' + u.latest);
      }
      return;
    }
    ctx.clearRect(-left / unit, -top / unit, width / unit, height / unit);
    const far = full && scale >= 2;
    if (far) atlas(ctx, scale === 3 ? -1 : galaxy.selectedIndex, unit, left, top, encounters(time));
    else {
      heavens(full);
      if (!full) telescope();
      worlds(full);
    }
    if (full && zoom === 1 && width > 530) {
      ctx.font = '600 ' + 11 / unit + 'px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#594b39';
      bodies.forEach((b, i) => {
        if (
          fleet.some(
            (ship) =>
              Math.abs((ship.at.x - b.x) * unit) < 55 && Math.abs((ship.at.y - b.y - b.r) * unit - 14) < 16,
          )
        )
          return;
        ctx.fillText(['RINGED GIANT', 'MORNING STAR', 'RED MOON', 'ICE MOON'][i], b.x, b.y + b.r + 14 / unit);
      });
    }
    if (!far) hangar();
    ctx.save();
    if (!full) {
      ctx.beginPath();
      ctx.rect(-30, -40, 404, 300);
      ctx.rect(bunker.x - 95, 160, 165 + launchOffset.x, 105 + Math.max(0, launchOffset.y));
      ctx.clip();
    }
    const selected = current();
    for (const ship of fleet) if (ship !== selected) flight(ship);
    if (selected) {
      flight(selected);
      if (
        full &&
        !fromBase &&
        !(scale === 3 && Math.hypot(selected.target.x - star.x, selected.target.y - star.y) * unit < 21)
      )
        marker(selected.target, far ? '#b1eee3' : colours[0]);
    }
    const next = world.fleet.roster[world.selected - 1]?.next;
    if (full && next) marker(next, far ? '#90cfc9' : colours[1]);
    ctx.restore();
    if (far && (scale === 3 || galaxy.selectedIndex === 0)) {
      ctx.save();
      ctx.translate(star.x, star.y);
      ctx.scale(1 / unit, 1 / unit);
      morning(ctx, 0, 0, width < 670 || height < 350 ? 16 : 31, time);
      ctx.restore();
    }
    if (cursor) {
      marker(cursor, far ? '#bee0e5' : '#155d5a');
      if (full) {
        const id = lock(cursor);
        if (id) {
          const name = targetName(id, cursor);
          ctx.save();
          ctx.setTransform(map.width / width, 0, 0, map.height / height, 0, 0);
          ctx.font = '600 12px monospace';
          const span = ctx.measureText(name).width + 18;
          const x = clamp(cursor.x * unit + left - span / 2, 4, width - span - 4);
          const y = clamp(cursor.y * unit + top - 43, 4, height - 26);
          ctx.fillStyle = far ? '#d7e5ea' : '#153e3f';
          ctx.fillRect(x, y, span, 23);
          ctx.fillStyle = far ? '#132939' : '#fffdf6';
          ctx.textAlign = 'left';
          ctx.fillText(name, x + 9, y + 15);
          ctx.restore();
        }
      }
    }
  }

  function tick(now: number) {
    if (now - last >= 30) {
      last = now;
      world.update(Date.now());
      draw();
    }
    frame = requestAnimationFrame(tick);
  }

  function refresh() {
    cancelAnimationFrame(frame);
    sky.toggleAttribute('data-playing', !paused);
    pause[0].title = paused ? 'Play star chart' : 'Pause star chart';
    pause[0].setAttribute('aria-label', pause[0].title);
    pause[1].textContent = paused ? 'Play' : 'Pause';
    if (!paused && !document.hidden && (visible || dialog.open)) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
    draw(true);
  }

  function selectShip(id: number) {
    fromBase = id === 0;
    if (id) world.selected = id;
    feedbackEnd = 0;
    world.save();
    draw(true);
  }

  function course(p: Point) {
    const id = lock(p);
    const point = id ? (targetPosition(id, time) ?? p) : p;
    command(point, id, fromBase ? 0 : world.selected);
  }
  function setScale(i: number) {
    scale = i;
    zoom = [1, 0.34, 0.1, 0.025][i];
    galaxy.hidden = i !== 2;
    scales.forEach((el, k) => el.setAttribute('aria-pressed', String(i === k)));
    cursor = undefined;
    resize();
    if (!paused && !motion.matches)
      map.animate(
        [
          { opacity: 0.65, transform: 'scale(1.04)' },
          { opacity: 1, transform: 'scale(1)' },
        ],
        { duration: 240, easing: 'ease-out' },
      );
    draw(true);
  }

  galaxy.onchange = () => setScale(2);
  chooseShip.onchange = () => selectShip(Number(chooseShip.value));
  chooseUnit.onchange = () => {
    world.sensor = chooseUnit.value;
    world.save();
    draw(true);
  };
  earth.onclick = (e) => {
    const distance = (u: Point) => Math.hypot(e.offsetX - u.x * width, e.offsetY - u.y * height);
    const unit = ground().reduce((a, b) => (distance(a) < distance(b) ? a : b));
    chooseUnit.value = unit.id;
    chooseUnit.dispatchEvent(new Event('change'));
  };
  scales.forEach((el, i) => (el.onclick = () => setScale(i)));
  for (const canvas of [sky, map]) {
    const point = (e: MouseEvent) => ({ x: (e.offsetX - left) / unit, y: (e.offsetY - top) / unit });
    canvas.onpointermove = (e) => {
      const p = point(e);
      cursor = canvas === map || (p.x > 12 && p.x < 325 && p.y > 4 && p.y < 183) ? p : undefined;
      if (paused) draw();
    };
    canvas.onpointerleave = () => {
      cursor = undefined;
      if (paused) draw();
    };
    canvas.onclick = (e) => {
      const p = point(e);
      if (canvas === sky && (e.offsetX > lens.x * unit + left - 16 || p.y > 183)) enter.click();
      else if (canvas === sky && (p.x < 12 || p.y < 4)) open.click();
      else {
        const near =
          canvas === map &&
          scale < 2 &&
          fleet.find((s) => Math.hypot(s.at.x - p.x, s.at.y - p.y) * unit < Math.max(9, hullRadius * unit));
        if (near) selectShip(near.id);
        else course(p);
      }
    };
  }
  map.onkeydown = (e) => {
    const p = cursor ?? { x: (width / 2 - left) / unit, y: (height / 2 - top) / unit };
    if (e.key === 'Enter' || e.key === ' ') course(p);
    else if (e.key.startsWith('Arrow')) {
      const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
      const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
      cursor = {
        x: clamp(p.x * unit + dx * 16, 8 - left, width - left - 8) / unit,
        y: clamp(p.y * unit + dy * 16, 8 - top, height - top - 8) / unit,
      };
      draw();
    } else return;
    e.preventDefault();
  };
  const orders = dialog.querySelector<HTMLFormElement>('[data-orders]')!;
  const object = orders.querySelector<HTMLSelectElement>('[data-object]')!;
  const orderShip = orders.querySelector<HTMLSelectElement>('[data-order-ship]')!;
  const number = orders.querySelector<HTMLInputElement>('[data-star-id]')!;
  const explain = orders.querySelector<HTMLElement>('[data-order-note]')!;
  for (const t of namedTargets) {
    object.add(new Option(t.name + ' · ' + t.group, t.id));
  }
  object.add(new Option('Star by catalogue number', 'catalog'));
  object.value = 'home-1';
  function destinationId() {
    return object.value === 'catalog' ? 'sun-' + (Number(number.value) - 1) : object.value;
  }
  function describe() {
    number.parentElement!.hidden = object.value !== 'catalog';
    const p = targetPosition(destinationId(), time);
    const place = p ? targetName(destinationId(), p) : 'this target';
    write(
      explain,
      (orderShip.value === '0'
        ? 'Dispatch a ship from the hangar to '
        : 'Send ' + shipName(Number(orderShip.value)) + ' to ') +
        place +
        '. The ship returns home after its survey.',
    );
  }
  object.onchange = describe;
  orderShip.onchange = describe;
  number.oninput = describe;
  function command(p: Point, objectId: string | undefined, id: number) {
    const craft =
      id === 0
        ? world.fleet.launchTo(p, objectId)
        : world.fleet.schedule(p, id, objectId, true)
          ? id
          : undefined;
    if (!craft) {
      feedback = 'Fleet at capacity · Select an existing ship';
      feedbackEnd = performance.now() + 3600;
      write(explain, feedback);
      draw(true);
      return false;
    }
    fromBase = false;
    world.selected = craft;
    feedback =
      shipName(craft) +
      ' → ' +
      targetName(objectId, p) +
      (world.fleet.roster[craft - 1].next ? ' · Queued' : ' · Course set');
    feedbackEnd = performance.now() + 2600;
    cursor = undefined;
    world.save();
    draw(true);
    return true;
  }
  dialog.querySelector<HTMLButtonElement>('[data-route]')!.onclick = () => {
    for (const [i, t] of namedTargets.entries())
      write(object.options[i], t.name + ' · ' + t.group + (world.visited.has(t.id) ? ' ✓' : ''));
    orderShip.replaceChildren();
    orderShip.add(new Option('Launch from base', '0'));
    for (const ship of world.fleet.roster) {
      const active = fleet.find((s) => s.id === ship.id);
      orderShip.add(
        new Option(
          (active ? 'Redirect ' : 'Dispatch ') + shipName(ship.id) + ' · ' + phase(active),
          String(ship.id),
        ),
      );
    }
    orderShip.value = String(fromBase ? 0 : world.selected);
    describe();
    orders.showPopover();
  };
  orders.querySelector<HTMLButtonElement>('[data-cancel]')!.onclick = () => orders.hidePopover();
  orders.onsubmit = (e) => {
    e.preventDefault();
    const id = destinationId();
    const p = targetPosition(id, time);
    if (!p || !command(p, id, Number(orderShip.value))) return;
    orders.hidePopover();
    if (dialog.dataset.panel !== 'chart') showPanel('chart');
    if (id.startsWith('home-')) setScale(0);
    else if (id.startsWith('rogue-') || id.startsWith('core-')) setScale(3);
    else {
      galaxy.selectedIndex = galaxies.indexOf(nearestGalaxy(p));
      setScale(2);
    }
    map.focus();
  };
  function showPanel(view: string) {
    const room = view === 'room',
      ground = view === 'earth';
    cursor = undefined;
    dialog.dataset.panel = view;
    panel.hidden = !room;
    map.parentElement!.hidden = room || ground;
    earth.parentElement!.hidden = !ground;
    chooseShip.hidden = ground;
    chooseUnit.hidden = !ground;
    views.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.view === view)));
    title.firstChild!.textContent = room ? 'Control ' : ground ? 'Earth ' : 'Star chart ';
    title.querySelector('em')!.textContent = room ? 'room' : ground ? 'survey' : '001';
    if (!dialog.open) {
      (room ? enter : open).focus({ preventScroll: true });
      dialog.showModal();
    }
    panel.scrollTop = 0;
    resize();
    refresh();
  }
  enter.hidden = false;
  enter.onclick = () => showPanel('room');
  open.onclick = () => showPanel('chart');
  views.forEach((button) => (button.onclick = () => showPanel(button.dataset.view!)));
  const monitor = panel.querySelector<HTMLCanvasElement>('[data-display]')!;
  const liveFeed = panel.querySelector<HTMLButtonElement>('[data-open-ground]')!;
  // Keep the Earth pane clickable through the illustration's cover crop.
  new ResizeObserver(() => {
    if (!monitor.clientWidth) return;
    const cover = Math.max(monitor.clientWidth / monitor.width, monitor.clientHeight / monitor.height);
    const [ax, ay] = getComputedStyle(monitor)
      .objectPosition.split(' ')
      .map((v) => parseFloat(v) / 100);
    liveFeed.style.left = (monitor.clientWidth - cover * monitor.width) * ax + cover * 731 + 'px';
    liveFeed.style.top = (monitor.clientHeight - cover * monitor.height) * ay + cover * 436 + 'px';
    liveFeed.style.width = 261 * cover + 'px';
    liveFeed.style.height = 143 * cover + 'px';
  }).observe(monitor);
  liveFeed.onclick = panel.querySelector<HTMLButtonElement>('[data-feed]')!.onclick = () => {
    showPanel('earth');
    chooseUnit.focus();
  };
  panel.querySelector<HTMLButtonElement>('[data-open-space]')!.onclick = () => {
    showPanel('chart');
    map.focus();
  };
  dialog.querySelector<HTMLButtonElement>('.close')!.onclick = () => dialog.close();
  dialog.onclose = () => {
    if (orders.matches(':popover-open')) orders.hidePopover();
    panel.hidden = true;
    cursor = undefined;
    world.save();
    resize();
    refresh();
  };
  function setPaused(value: boolean) {
    if (paused && !value) world.update(Date.now(), true);
    paused = value;
    refresh();
  }
  pause.forEach((button) => (button.onclick = () => setPaused(!paused)));
  motion.onchange = () => setPaused(motion.matches);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) world.save();
    refresh();
  });
  window.addEventListener('pagehide', () => world.save());
  window.addEventListener('pageshow', refresh);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }).observe(sky);
  const observer = new ResizeObserver(resize);
  observer.observe(sky);
  observer.observe(map);
  observer.observe(earth);
  planet.addEventListener('load', () => draw(true));
  figure.querySelector('figcaption')!.hidden = false;
  figure.dataset.ready = '';
  resize();
  refresh();
}

document.querySelectorAll<HTMLElement>('[data-chart]').forEach(startChart);
