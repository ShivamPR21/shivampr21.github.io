import { Fleet, bunker, hullRadius, type Ship } from './fleet';
import { missionControl } from './mission-control';
import { giant, moon, ember, star, stars, bodies, destination } from './survey';
import type { Point } from './navigation';

const tau = 2 * Math.PI;
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const colours = ['#a43813', '#185452', '#66502f'];

function startChart(figure: HTMLElement) {
  const sky = figure.querySelector<HTMLCanvasElement>('[data-sky]')!;
  const map = figure.querySelector<HTMLCanvasElement>('[data-map]')!;
  const dialog = figure.querySelector('dialog')!;
  const planet = figure.querySelector<HTMLImageElement>('[data-planet]')!;
  const landscape = figure.querySelector<HTMLImageElement>('.landscape')!;
  const open = figure.querySelector<HTMLButtonElement>('[data-chart-open]')!;
  const count = open.querySelector('small')!;
  const survey = dialog.querySelector<HTMLElement>('[data-survey]')!;
  const label = dialog.querySelector('strong')!;
  const scales = dialog.querySelectorAll<HTMLButtonElement>('[data-scale]');
  const pause = figure.querySelectorAll<HTMLButtonElement>('[data-pause]');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  if (!sky.getContext('2d') || !map.getContext('2d')) return;
  const simulation = new Fleet();
  const fleet = simulation.ships;
  const telemetry = missionControl(dialog, simulation);
  const enter = figure.querySelector<HTMLButtonElement>('.enter-room')!;
  const panel = dialog.querySelector<HTMLElement>('.control-room')!;
  const switcher = dialog.querySelector<HTMLButtonElement>('[data-switch]')!;
  const title = dialog.querySelector('h2')!;
  const note = dialog.querySelector('.map-footer p span')!;
  const instruction = note.textContent;
  let inside = false;
  let commanded: { id: number; arrivals: number } | undefined;
  let launchOffset = { x: 0, y: 0 };
  let feedback = '';

  let paused = motion.matches,
    visible = false;
  let frame = 0,
    last = 0,
    time = 0,
    mapped = 0,
    zoom = 1,
    desiredZoom = 1;
  let width = 0,
    height = 0,
    unit = 1,
    left = 0,
    top = 0;
  let cursor: Point | undefined;
  let lens: Point;
  let target: Point | undefined;
  let ctx = sky.getContext('2d')!;

  function projectMap() {
    unit = Math.min(width / 370, height / 302) * zoom;
    left = width / 2 - 180 * unit;
    top = height / 2 - 100 * unit;
    const dpr = Math.min(devicePixelRatio, 2);
    ctx.setTransform(dpr * unit, 0, 0, dpr * unit, dpr * left, dpr * top);
  }

  function resize() {
    const full = dialog.open && !inside,
      canvas = full ? map : sky;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx = canvas.getContext('2d')!;
    if (full) {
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
    const radius = Math.min(1650, 340 + time * 12);
    while (mapped < stars.length && stars[mapped].r <= radius) mapped++;
    const text = mapped.toLocaleString('en-US') + ' stars mapped';
    if (count.textContent !== text) {
      count.textContent = text;
      survey.textContent =
        mapped.toLocaleString('en-US') + ' / ' + stars.length.toLocaleString('en-US') + ' stars mapped';
    }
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

  function flight(ship: Ship, i: number) {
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
    ctx.translate(ship.at.x, ship.at.y);
    ctx.rotate(ship.heading);
    if (dialog.open && zoom < 0.5) {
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

  function draw() {
    const full = dialog.open && !inside;
    telemetry(time, paused);
    if (inside) return;
    ctx.clearRect(-left / unit, -top / unit, width / unit, height / unit);
    heavens(full);
    if (!full) telescope();
    worlds(full);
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
    if (full) {
      const summary =
        feedback ||
        fleet.length +
          (fleet.length === 1 ? ' ship' : ' ships') +
          ' in flight · ' +
          simulation.departures +
          ' departed';
      if (label.textContent !== summary) label.textContent = summary;
    }
    hangar();
    ctx.save();
    if (!full) {
      // Off-system courses disappear beyond the sky, before reaching the cliff.
      ctx.beginPath();
      ctx.rect(-30, -40, 404, 300);
      // On narrow screens the hatch lies further down the hillside.
      ctx.rect(bunker.x - 95, 160, 165 + launchOffset.x, 105 + Math.max(0, launchOffset.y));
      ctx.clip();
    }
    fleet.forEach(flight);
    if (target) marker(target, colours[0]);
    ctx.restore();
    if (cursor) {
      marker(cursor, '#155d5a');
    }
  }

  function tick(now: number) {
    const dt = Math.min(0.075, (now - last) / 1000);
    if (dt >= 0.03) {
      last = now;
      if (dialog.open && zoom !== desiredZoom) {
        // Interpolate magnification on a log scale so both ends feel continuous.
        zoom *= (desiredZoom / zoom) ** (1 - Math.exp(-dt * 9));
        if (Math.abs(zoom - desiredZoom) < 0.001) zoom = desiredZoom;
        projectMap();
      }
      time += dt;
      simulation.step(dt);
      if (commanded && (fleet[0]?.id !== commanded.id || fleet[0].arrivals > commanded.arrivals)) {
        feedback = fleet[0]?.id === commanded.id ? 'Destination reached' : 'Ship departed for deep space';
        target = undefined;
        commanded = undefined;
      } else if (!commanded && fleet.length && feedback.startsWith('No ships')) feedback = '';

      draw();
    }
    frame = requestAnimationFrame(tick);
  }

  function refresh() {
    cancelAnimationFrame(frame);
    if (paused && dialog.open && zoom !== desiredZoom) {
      zoom = desiredZoom;
      projectMap();
      draw();
    }
    telemetry(time, paused, true);
    sky.toggleAttribute('data-playing', !paused);
    pause[0].title = paused ? 'Play star chart' : 'Pause star chart';
    pause[0].setAttribute('aria-label', pause[0].title);
    pause[1].textContent = paused ? 'Play' : 'Pause';
    if (!paused && !document.hidden && (visible || dialog.open)) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  function course(p: Point) {
    if (simulation.route(p)) {
      target = destination(p);
      commanded = { id: fleet[0].id, arrivals: fleet[0].arrivals };
      feedback = paused ? 'Course set · Press Play to launch' : 'Course set · Lead ship en route';
    } else feedback = 'No ships in flight · Launch from the control room';
    cursor = undefined;
    draw();
  }

  function setScale(i: number) {
    desiredZoom = [1, 0.34, 0.1][i];
    if (paused || motion.matches) zoom = desiredZoom;
    scales.forEach((el, k) => el.setAttribute('aria-pressed', String(i === k)));
    cursor = undefined;
    resize();
  }

  scales.forEach((el, i) => (el.onclick = () => setScale(i)));
  for (const canvas of [sky, map]) {
    const point = (e: MouseEvent) => ({ x: (e.offsetX - left) / unit, y: (e.offsetY - top) / unit });
    canvas.onpointermove = (e) => {
      const p = point(e);
      cursor = canvas === map || (p.x > 12 && p.x < 325 && p.y > 4 && p.y < 183) ? destination(p) : undefined;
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
      else course(p);
    };
  }
  map.onkeydown = (e) => {
    const p = cursor ?? { x: 233, y: 134 };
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
  dialog.querySelector<HTMLButtonElement>('[data-route]')!.onclick = () => {
    course({ x: 180 + ((Math.random() - 0.5) * 283) / zoom, y: 90 + ((Math.random() - 0.5) * 140) / zoom });
  };
  function showPanel(room: boolean) {
    inside = room;
    panel.hidden = !room;
    dialog.toggleAttribute('data-inside', room);
    title.firstChild!.textContent = room ? 'Control ' : 'Star chart ';
    title.querySelector('em')!.textContent = room ? 'room' : '001';
    switcher.textContent = room ? 'Star chart ↗' : 'Control room ↗';
    note.textContent = room
      ? 'The display connects sensor data to steering and thrust. Open the star chart to redirect the lead ship.'
      : instruction;
    if (!dialog.open) {
      (room ? enter : open).focus({ preventScroll: true });
      dialog.showModal();
    }
    if (room) {
      label.textContent = 'Interstellar operations';
      panel.scrollTop = 0;
      telemetry(time, paused, true);
    } else {
      if (commanded)
        feedback = paused ? 'Course set · Press Play to launch' : 'Course set · Lead ship en route';
      else feedback = '';
      resize();
    }
    refresh();
  }
  enter.hidden = false;
  enter.onclick = () => showPanel(true);
  open.onclick = () => showPanel(false);
  switcher.onclick = () => showPanel(!inside);
  panel.querySelector<HTMLButtonElement>('.station')!.onclick = () => {
    showPanel(false);
    map.focus();
  };
  dialog.querySelector<HTMLButtonElement>('.close')!.onclick = () => dialog.close();
  dialog.onclose = () => {
    inside = false;
    dialog.removeAttribute('data-inside');
    panel.hidden = true;
    cursor = undefined;
    resize();
    refresh();
  };
  pause.forEach(
    (button) =>
      (button.onclick = () => {
        paused = !paused;
        if (target)
          feedback = paused ? 'Course set · Press Play to launch' : 'Course set · Lead ship en route';
        refresh();
        draw();
      }),
  );
  motion.onchange = () => {
    paused = motion.matches;
    refresh();
  };
  document.addEventListener('visibilitychange', refresh);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }).observe(sky);
  const observer = new ResizeObserver(resize);
  observer.observe(sky);
  observer.observe(map);
  planet.addEventListener('load', draw);
  figure.querySelector('figcaption')!.hidden = false;
  figure.dataset.ready = '';
  resize();
  refresh();
}

document.querySelectorAll<HTMLElement>('[data-chart]').forEach(startChart);
