import { plotCourse, type Point } from './navigation.ts';
import { bodies, destination, stars } from './survey.ts';

export const bunker = { x: 320, y: 226 };
export const hullRadius = 11;
const separation = 2 * hullRadius;
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const offset = (p: Point, v: Point, scale = 1) => ({ x: p.x + v.x * scale, y: p.y + v.y * scale });
const zero = { x: 0, y: 0 };
const home = { x: 175, y: 95 };
const copy = ({ x, y }: Point) => ({ x, y });
const gate = (id: number) => ({ x: 257 + ((id * 17) % 27), y: 148 + ((id * 9) % 11) });
const boost = (p: Point) => Math.min(610, Math.max(0, distance(p, home) - 198));
const targets = stars.filter(
  (p) =>
    p.x > 18 &&
    p.x < 315 &&
    p.y > 20 &&
    p.y < 162 &&
    distance(p, { x: 270, y: 157 }) > 42 &&
    bodies.every((body) => distance(body, p) > body.r + 8),
);

export type Ship = {
  id: number;
  at: Point;
  path: Point[];
  heading: number;
  trail: Point[];
  thrust: number;
  avoiding: boolean;
  velocity: Point;
  arrivals: number;
  phase: 'launch' | 'survey' | 'return';
  target: Point;
  targetId?: string;
};

type Flight = Ship & {
  nextPlan: number;
  dodge: number;
  checkpoint: Point;
  checkIn: number;
  via?: Point;
  lock?: { position: Point; velocity: Point; age: number };
};

type Craft = { id: number; missions: number; arrivals: number; next?: Point; nextId?: string };

function copyCraft({ id, missions, arrivals, next, nextId }: Craft): Craft {
  return { id, missions, arrivals, ...(next ? { next: copy(next) } : {}), ...(nextId ? { nextId } : {}) };
}

// Leave a small margin to let the autopilot turn under gravity. Keep the actual
// start and finish outside the planning circles, even on a mid-turn diversion.
function course(a: Point, b: Point, via?: Point): Point[] {
  if (via) return [...course(a, via), ...course(via, b)];
  const circles = bodies.map((c) => ({
    ...c,
    r: Math.min(c.r + 3, distance(c, a), distance(c, b)),
  }));
  return plotCourse(a, b, circles).slice(1);
}

function waypoint(ship: Flight) {
  return ship.phase === 'launch' ? gate(ship.id) : ship.via;
}

function assign(ship: Flight, target: Point, phase: Flight['phase']) {
  ship.phase = phase;
  ship.target = target;
  ship.checkpoint = ship.at;
  ship.checkIn = 3;
  ship.via = undefined;
  ship.path = course(ship.at, target, waypoint(ship));
  ship.nextPlan = 0.25;
}

// Two hulls cannot pass abreast in the channel between the giant and the star.
// If progress stalls, the higher-numbered craft yields into an open sector.
function yieldCourse(ship: Flight, ships: Flight[]) {
  if (
    ship.phase === 'launch' ||
    !ships.some((other) => other.id < ship.id && distance(ship.at, other.at) < 43)
  )
    return;
  let best = -Infinity;
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8;
    const p = offset(ship.at, { x: Math.cos(angle), y: Math.sin(angle) }, 45);
    if (distance(p, bunker) < 40) continue;
    const room = Math.min(
      ...bodies.map((c) => distance(p, c) - c.r),
      ...ships.map((s) => distance(p, s.at) - separation),
    );
    if (room > best && room > 2) {
      best = room;
      ship.via = p;
      ship.nextPlan = 0;
    }
  }
}

// Recheck the closest approach of two moving hulls over the next 1.8 seconds.
// Turn on opposite sides of the relative velocity, favouring the side on which
// the ships would already pass. In a head-on tie both pilots bear right.
function sidestep(a: Flight, b: Flight, av: Point, bv: Point) {
  const dx = b.at.x - a.at.x,
    dy = b.at.y - a.at.y;
  const vx = 0.65 * (a.velocity.x - b.velocity.x) + 0.35 * (av.x - bv.x);
  const vy = 0.65 * (a.velocity.y - b.velocity.y) + 0.35 * (av.y - bv.y);
  const speed = Math.hypot(vx, vy);
  if (speed < 0.01) return;
  const time = (dx * vx + dy * vy) / (speed * speed);
  if (time < 0 || time > 1.8) return;
  const miss = (dx * vy - dy * vx) / speed;
  if (Math.abs(miss) >= separation + 9) return;
  const turn = ((miss < -1 ? -1 : 1) * (separation + 9 - Math.abs(miss))) / (speed * (0.6 + time));
  av.x -= vy * turn;
  av.y += vx * turn;
  bv.x += vy * turn;
  bv.y -= vx * turn;
  if (!a.dodge) a.nextPlan = 0;
  if (!b.dodge) b.nextPlan = 0;
  a.dodge = b.dodge = 0.45;
}

function preferred(ship: Flight) {
  const p = ship.path[0] ?? ship.target;
  const d = distance(ship.at, p);
  // Speed and engine authority increase together outside the crowded home system.
  const extra = boost(ship.at);
  const cruise = 22 + ((ship.id * 5) % 7) + extra;
  const speed = Math.min(cruise, (extra ? 1.25 : 2.8) * distance(ship.at, waypoint(ship) ?? ship.target));
  let v = offset(zero, offset(p, ship.at, -1), speed / Math.max(0.01, d));
  // Match the object's velocity on final approach. Slowing to zero in the
  // chart's frame would leave a permanent gap behind a moving object.
  if (ship.lock && ship.phase === 'survey' && !ship.via && ship.path.length === 1) {
    v = offset(v, ship.lock.velocity);
    const ratio = Math.hypot(v.x, v.y) / cruise;
    if (ratio > 1) v = offset(zero, v, 1 / ratio);
  }
  return v;
}

function accelerate(ship: Flight, desired: Point, dt: number) {
  const v = ship.velocity;
  const force = offset(desired, v, -1);
  const authority = 95 + 3 * boost(ship.at);
  const power = Math.min(5, authority / Math.max(0.001, Math.hypot(force.x, force.y)));
  ship.thrust = Math.min(1, (Math.hypot(force.x, force.y) * power) / authority);
  let next = offset(v, force, power * dt);
  for (const c of bodies) {
    const d = distance(ship.at, c);
    next = offset(next, offset(c, ship.at, -1), (16 * c.r * c.r * dt) / (d * d * d));
  }
  return next;
}

// Restrict closing speed to leave braking room along the line of centres.
// Peers share corrections equally. Planets stay fixed.
function brake(p: Point, v: Point, q: Point, radius: number, w?: Point) {
  const gap = distance(p, q) - radius;
  const nx = (p.x - q.x) / (gap + radius),
    ny = (p.y - q.y) / (gap + radius);
  const closing = ((w?.x ?? 0) - v.x) * nx + ((w?.y ?? 0) - v.y) * ny;
  const correction = (closing - 2.4 * gap) / (w ? 2 : 1);
  if (correction <= 1e-6) return false;
  v.x += correction * nx;
  v.y += correction * ny;
  if (w) {
    w.x -= correction * nx;
    w.y -= correction * ny;
  }
  return true;
}

const validPoint = (p: Point) =>
  p && Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) <= 100000 && Math.abs(p.y) <= 100000;
const validId = (id?: string) =>
  id === undefined || (typeof id === 'string' && id.length > 0 && id.length <= 128);

const inRange = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max;
const count = (n: number) => Number.isSafeInteger(n) && inRange(n, 0, 1e12);
const points = (list: Point[], max: number) =>
  Array.isArray(list) && list.length <= max && Array.from(list).every(validPoint);

function safeFlight(s: Flight) {
  return (
    s &&
    Number.isInteger(s.id) &&
    count(s.arrivals) &&
    ['launch', 'survey', 'return'].includes(s.phase) &&
    validPoint(s.at) &&
    validPoint(s.target) &&
    validId(s.targetId) &&
    (!s.targetId || s.phase !== 'return') &&
    (s.lock === undefined ||
      (s.targetId &&
        s.lock &&
        validPoint(s.lock.position) &&
        validPoint(s.lock.velocity) &&
        Math.hypot(s.lock.velocity.x, s.lock.velocity.y) <= 200 &&
        inRange(s.lock.age, 0, 0.25))) &&
    validPoint(s.velocity) &&
    Math.hypot(s.velocity.x, s.velocity.y) <= 1000 &&
    validPoint(s.checkpoint) &&
    (s.via === undefined || validPoint(s.via)) &&
    inRange(s.heading, -Math.PI, Math.PI) &&
    inRange(s.thrust, 0, 1) &&
    typeof s.avoiding === 'boolean' &&
    inRange(s.nextPlan, 0, 0.25) &&
    inRange(s.dodge, 0, 0.45) &&
    inRange(s.checkIn, 0, 3) &&
    points(s.trail, 24) &&
    s.trail.length > 0 &&
    points(s.path, 512) &&
    s.path.length > 0 &&
    distance(s.path[s.path.length - 1], s.target) < 1e-7 &&
    (s.phase !== 'return' || distance(s.target, bunker) === 0) &&
    bodies.every((c) => distance(s.at, c) >= c.r && distance(s.target, c) >= c.r)
  );
}

// Copy only known scalar fields and coordinates. Stored objects are never used
// by reference, including cached routes and trail points.
function copyFlight(s: Flight): Flight {
  return {
    id: s.id,
    phase: s.phase,
    arrivals: s.arrivals,
    target: copy(s.target),
    ...(s.targetId ? { targetId: s.targetId } : {}),
    ...(s.lock
      ? { lock: { position: copy(s.lock.position), velocity: copy(s.lock.velocity), age: s.lock.age } }
      : {}),
    at: copy(s.at),
    path: s.path.map(copy),
    velocity: copy(s.velocity),
    trail: s.trail.map(copy),
    heading: s.heading,
    thrust: s.thrust,
    avoiding: s.avoiding,
    nextPlan: s.nextPlan,
    dodge: s.dodge,
    checkpoint: copy(s.checkpoint),
    checkIn: s.checkIn,
    ...(s.via ? { via: copy(s.via) } : {}),
  };
}

export class Fleet {
  readonly ships: Flight[] = [];
  readonly roster: Craft[] = [];
  onSurvey?: (point: Point, shipId: number, targetId?: string) => void;
  resolveTarget?: (id: string, secondsAhead: number) => Point | undefined;
  autoLaunch = true;
  arrivals = 0;
  completed = 0;
  private seed: number;
  private remote: Point[];
  private launchIn = 4;
  private refreshIn = 0;
  get capacity() {
    return 8;
  }
  get avoiding() {
    return this.ships.filter((s) => s.avoiding).length;
  }

  constructor(seed = 0, remoteTargets: Point[] = []) {
    this.seed = seed >>> 0;
    this.remote = remoteTargets.filter(validPoint).slice(0, 64).map(copy);
    this.launch();
    // Open on a running simulation, including the actual ascent trails.
    this.step(4);
    this.step(4);
    this.step(3);
  }

  private discovery() {
    const sortie = this.completed + this.ships.length + 1;
    const start = this.seed + sortie * 53 + 154;
    if (this.remote.length && sortie % 4 === 1) {
      return destination(this.remote[(Math.floor(sortie / 4) + this.seed) % this.remote.length]);
    }
    for (let i = 0; i < targets.length; i++) {
      const p = targets[(start + i * 17) % targets.length];
      if (distance(p, gate(sortie)) > 110 && this.ships.every((s) => distance(s.target, p) > 35)) return p;
    }
    return targets[start % targets.length];
  }

  private available() {
    const ready = this.roster.filter((c) => !c.next && !this.ships.some((s) => s.id === c.id));
    if (ready.length) return ready.sort((a, b) => a.missions - b.missions)[0];
    if (this.roster.length >= this.capacity) return undefined;
    const craft: Craft = { id: this.roster.length + 1, missions: 0, arrivals: 0 };
    this.roster.push(craft);
    return craft;
  }

  private dispatch(target: Point, requested?: number, targetId?: string) {
    // Reserve the final approach before an inbound craft reaches the launch pad.
    if (this.ships.some((s) => distance(s.at, bunker) < (s.phase === 'return' ? 75 : 35))) return false;
    const craft = requested === undefined ? this.available() : this.roster[requested - 1];
    if (!craft || this.ships.some((s) => s.id === craft.id)) return false;
    const { id, arrivals } = craft;
    if (craft.next) {
      target = craft.next;
      targetId = craft.nextId;
      delete craft.next;
      delete craft.nextId;
    }
    const ascent = gate(id);
    this.ships.push({
      id,
      arrivals,
      at: copy(bunker),
      velocity: copy(zero),
      heading: Math.atan2(ascent.y - bunker.y, ascent.x - bunker.x),
      path: course(bunker, copy(target), ascent),
      trail: [copy(bunker)],
      thrust: 0,
      avoiding: false,
      phase: 'launch',
      target: copy(target),
      ...(targetId ? { targetId } : {}),
      nextPlan: targetId ? 0 : 0.25,
      dodge: 0,
      checkpoint: copy(bunker),
      checkIn: 3,
    });
    this.launchIn = 4;
    return true;
  }

  launch() {
    return this.dispatch(this.discovery());
  }

  // Reserve a distinct hull even when another craft is still using the pad.
  launchTo(p: Point, targetId?: string) {
    if (!validPoint(p) || !validId(targetId)) return undefined;
    const craft = this.available();
    if (!craft) return undefined;
    this.schedule(p, craft.id, targetId);
    return craft.id;
  }

  // Reserve the next launch for a ship that is still coming home or
  // waiting on a busy pad. A new instruction replaces only its own order.
  schedule(p: Point, id: number, targetId?: string, interruptReturn = false) {
    const craft = this.roster[id - 1];
    if (!craft || !validPoint(p) || !validId(targetId)) return false;
    const active = this.ships.find((s) => s.id === id);
    if (active && (active.phase !== 'return' || interruptReturn)) return this.route(p, id, targetId);
    craft.next = copy(destination(p));
    if (targetId) craft.nextId = targetId;
    else delete craft.nextId;
    this.refreshIn = 0;
    if (!active) this.dispatch(craft.next, id);
    return true;
  }

  route(p: Point, shipId?: number, targetId?: string) {
    if (!validPoint(p) || !validId(targetId)) return false;
    const active = shipId === undefined ? this.ships[0] : this.ships.find((s) => s.id === shipId);
    const target = copy(destination(p));
    if (!active) return this.dispatch(target, shipId, targetId);
    if (targetId && active.targetId === targetId) return true;
    const craft = this.roster[active.id - 1];
    delete craft.next;
    delete craft.nextId;
    delete active.lock;
    if (targetId) active.targetId = targetId;
    else delete active.targetId;
    assign(active, target, active.phase === 'launch' ? 'launch' : 'survey');
    if (targetId) active.nextPlan = 0;
    return true;
  }

  // Predict between instrument readings. Confirm a close pass against a fresh
  // fix before recording a survey, including after a reload or clock jump.
  private track(ship: Flight, elapsed: number, refresh: boolean) {
    if (!ship.targetId) return true;
    const lock = ship.lock;
    let point = lock && offset(lock.position, lock.velocity, lock.age);
    const acquire = !lock && ship.nextPlan <= 0;
    const near = point && ship.phase === 'survey' && distance(ship.at, point) < 2;
    const read = refresh || acquire || Boolean(near);
    if (read) {
      const measured = this.resolveTarget?.(ship.targetId, elapsed);
      if (!measured || !validPoint(measured)) {
        delete ship.lock;
        return false;
      }
      let velocity = copy(zero);
      if (lock && lock.age > 1e-6) {
        const drift = offset(measured, lock.position, -1);
        if (Math.hypot(drift.x, drift.y) <= 200 * lock.age) velocity = offset(zero, drift, 1 / lock.age);
      }
      point = copy(measured);
      ship.lock = { position: point, velocity, age: 0 };
      ship.nextPlan = 0;
    }
    if (point && validPoint(point)) {
      ship.target = destination(point);
      ship.path[ship.path.length - 1] = ship.target;
    }
    return read;
  }

  private advance(ship: Flight, confirmed: boolean) {
    if (ship.phase === 'launch') {
      if (ship.at.y <= 160 || ship.at.x <= 258) assign(ship, ship.target, 'survey');
    } else if (ship.phase === 'survey' && confirmed && distance(ship.at, ship.target) < 2) {
      this.arrivals++;
      ship.arrivals++;
      this.roster[ship.id - 1].arrivals++;
      this.onSurvey?.(copy(ship.target), ship.id, ship.targetId);
      delete ship.targetId;
      delete ship.lock;
      assign(ship, copy(bunker), 'return');
    }
  }

  snapshot() {
    return {
      version: 1,
      seed: this.seed,
      autoLaunch: this.autoLaunch,
      launchIn: this.launchIn,
      refreshIn: this.refreshIn,
      arrivals: this.arrivals,
      completed: this.completed,
      remote: this.remote.map(copy),
      roster: this.roster.map(copyCraft),
      ships: this.ships.map(copyFlight),
    };
  }

  restore(value: unknown): boolean {
    const state = value as ReturnType<Fleet['snapshot']>;
    if (
      !state ||
      state.version !== 1 ||
      !Number.isInteger(state.seed) ||
      !inRange(state.seed, 0, 0xffffffff) ||
      typeof state.autoLaunch !== 'boolean' ||
      !inRange(state.launchIn, 0, 4) ||
      (state.refreshIn !== undefined && !inRange(state.refreshIn, 0, 0.2)) ||
      !count(state.completed) ||
      !count(state.arrivals) ||
      !points(state.remote, 64) ||
      !Array.isArray(state.roster) ||
      state.roster.length === 0 ||
      state.roster.length > this.capacity ||
      !Array.isArray(state.ships) ||
      state.ships.length > state.roster.length
    )
      return false;

    let completed = 0,
      arrivals = 0;
    for (const [i, craft] of state.roster.entries()) {
      if (
        !craft ||
        craft.id !== i + 1 ||
        !count(craft.missions) ||
        !count(craft.arrivals) ||
        craft.arrivals < craft.missions ||
        !validId(craft.nextId) ||
        (craft.nextId && !craft.next) ||
        (craft.next !== undefined &&
          (!validPoint(craft.next) || bodies.some((c) => distance(craft.next!, c) < c.r)))
      )
        return false;
      completed += craft.missions;
      arrivals += craft.arrivals;
    }
    if (completed !== state.completed || arrivals !== state.arrivals) return false;

    const active: Flight[] = [];
    for (const s of state.ships) {
      if (
        !safeFlight(s) ||
        state.roster[s.id - 1]?.arrivals !== s.arrivals ||
        (state.roster[s.id - 1]?.next && s.phase !== 'return') ||
        active.some((other) => other.id === s.id || distance(s.at, other.at) < separation)
      )
        return false;
      active.push(copyFlight(s));
    }
    this.seed = state.seed;
    this.remote = state.remote.map(copy);
    this.launchIn = state.launchIn;
    this.refreshIn = state.refreshIn ?? 0;
    this.autoLaunch = state.autoLaunch;
    this.arrivals = arrivals;
    this.completed = completed;
    this.roster.splice(0, this.roster.length, ...state.roster.map(copyCraft));
    this.ships.splice(0, this.ships.length, ...active);
    return true;
  }

  step(seconds: number) {
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    // Bound both the numerical step and catch-up work after a suspended tab.
    const elapsed = Math.min(seconds, 4);
    const count = Math.ceil(elapsed * 40);
    const dt = elapsed / count;
    for (let i = 0; i < count; i++) this.tick(dt, i * dt);
  }

  private tick(dt: number, elapsed: number) {
    const ships = this.ships;
    const refresh = this.refreshIn <= 1e-9;
    if (refresh) {
      this.refreshIn = 0.2;
      for (const craft of this.roster) {
        if (!craft.nextId) continue;
        const p = this.resolveTarget?.(craft.nextId, elapsed);
        if (p && validPoint(p)) craft.next = copy(destination(p));
      }
    }
    this.refreshIn = Math.max(0, this.refreshIn - dt);
    const waiting = this.roster.find((c) => c.next && !ships.some((s) => s.id === c.id));
    if (waiting?.next) this.dispatch(waiting.next, waiting.id);
    else if (this.autoLaunch) {
      this.launchIn = Math.max(0, this.launchIn - dt);
      if (this.launchIn <= 1e-9 && ships.length < this.capacity) this.launch();
    }
    let landing: Flight | undefined;
    let nearest = 75;

    for (const s of ships) {
      s.dodge = Math.max(0, s.dodge - dt);
      s.nextPlan -= dt;
      const confirmed = this.track(s, elapsed, refresh);
      this.advance(s, confirmed);
      if (s.lock) s.lock.age += dt;
      if (s.phase === 'return' && distance(s.at, bunker) < nearest) {
        landing = s;
        nearest = distance(s.at, bunker);
      }
      s.checkIn -= dt;
      if (s.via && (s.checkIn <= 0 || distance(s.at, s.via) < 5)) {
        s.via = undefined;
        s.nextPlan = 0;
      }
      if (s.checkIn <= 0) {
        if (distance(s.checkpoint, s.at) < 18) yieldCourse(s, ships);
        s.checkpoint = s.at;
        s.checkIn = 3;
      }
      if (s.nextPlan <= 0) {
        // Replot the short evasive leg and its transfer at 8 Hz. The actual
        // steering and separation checks continue on every physics step.
        if (s.dodge && distance(s.at, s.target) > 25 && Math.hypot(s.velocity.x, s.velocity.y) > 1) {
          const turn = offset(s.at, s.velocity, 0.35);
          s.path = [turn, ...course(turn, s.target, waypoint(s))];
          s.nextPlan = 0.125;
        } else {
          s.path = course(s.at, s.target, waypoint(s));
          s.nextPlan = 0.25;
        }
      }
      while (s.path.length > 1 && distance(s.at, s.path[0]) < 6) s.path.shift();
    }
    const desired = ships.map(preferred);
    for (let i = 0; i < ships.length; i++) {
      for (let j = i + 1; j < ships.length; j++) sidestep(ships[i], ships[j], desired[i], desired[j]);
    }
    const velocities = ships.map((s, i) => accelerate(s, desired[i], dt));
    for (let pass = 0; pass < 10; pass++) {
      let changed = false;
      ships.forEach((s, i) => {
        for (const c of bodies) if (brake(s.at, velocities[i], c, c.r + 1)) changed = true;
        if (
          landing &&
          s !== landing &&
          s.phase === 'return' &&
          brake(s.at, velocities[i], bunker, Math.min(40, distance(s.at, bunker)))
        ) {
          changed = true;
          s.dodge = 0.45;
        }
        for (let j = i + 1; j < ships.length; j++) {
          if (brake(s.at, velocities[i], ships[j].at, separation + 1, velocities[j])) {
            changed = true;
            s.dodge = ships[j].dodge = 0.45;
          }
        }
      });
      if (!changed) break;
    }
    for (let i = ships.length - 1; i >= 0; i--) {
      const s = ships[i];
      s.velocity = velocities[i];
      s.at = offset(s.at, s.velocity, dt);
      s.avoiding = s.dodge > 0 || Boolean(s.via);
      if (Math.hypot(s.velocity.x, s.velocity.y) > 0.2) s.heading = Math.atan2(s.velocity.y, s.velocity.x);
      if (distance(s.at, s.trail[0]) > 1.5) {
        s.trail.unshift(s.at);
        if (s.trail.length > 24) s.trail.pop();
      }
      if (s.phase === 'return' && distance(s.at, bunker) < 1 && Math.hypot(s.velocity.x, s.velocity.y) < 6) {
        ships.splice(i, 1);
        this.completed++;
        this.roster[s.id - 1].missions++;
        this.launchIn = Math.max(this.launchIn, 1);
      }
    }
  }
}
