import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fleet, bunker, hullRadius } from '../src/scripts/home/fleet.ts';
import { bodies, destination, stars } from '../src/scripts/home/survey.ts';

const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const relative = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const origin = { x: 0, y: 0 };

function sweptDistance(a, b, c) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const u = ((c.x - a.x) * dx + (c.y - a.y) * dy) / (dx * dx + dy * dy || 1);
  const t = Math.min(1, Math.max(0, u));
  return Math.hypot(a.x + t * dx - c.x, a.y + t * dy - c.y);
}

test('craft launch from rest, land one at a time, and can be dispatched again by ID', () => {
  const fleet = new Fleet();
  assert.equal(fleet.ships.length, 3);
  assert.ok(stars.some((s) => distance(fleet.ships[0].target, s) < 1e-8));
  fleet.autoLaunch = false;
  assert.ok(fleet.launch());
  const ship = fleet.ships.at(-1);
  assert.deepEqual(ship.at, bunker);
  assert.equal(ship.phase, 'launch');
  assert.deepEqual(ship.velocity, origin);
  assert.equal(fleet.launch(), false);
  fleet.step(0.5);
  assert.ok(ship.at.x < bunker.x && ship.at.y < bunker.y);
  for (let i = 0; i < 75; i++) fleet.step(1);
  assert.equal(fleet.ships.length, 0);
  assert.equal(fleet.completed, 4);
  assert.ok(fleet.roster.every((s) => s.missions === 1));
  assert.equal(fleet.route(origin, 99), false);
  assert.ok(fleet.route(origin, ship.id));
  assert.equal(fleet.ships[0].id, ship.id);
  assert.deepEqual(fleet.ships[0].target, origin);
  assert.deepEqual(fleet.ships[0].at, bunker);
  assert.equal(fleet.route(origin, 1), false);
  for (let i = 0; i < 75; i++) fleet.step(1);
  assert.equal(fleet.completed, 5);
  assert.equal(fleet.roster.find((s) => s.id === ship.id).missions, 2);
});

test('a survey records its visit once, can be reassigned during return and counts completion only at the pad', () => {
  const fleet = new Fleet();
  fleet.autoLaunch = false;
  const lead = fleet.ships[0];
  const oldPosition = lead.at;
  const log = [];
  fleet.onSurvey = (point, id) => {
    if (id === lead.id) log.push(point);
  };
  const p = bodies[0];
  assert.ok(fleet.route(p));
  assert.deepEqual(lead.at, oldPosition);
  assert.deepEqual(lead.path.at(-1), destination(p));
  for (let i = 0; i < 1200 && !lead.arrivals; i++) fleet.step(1 / 40);
  assert.deepEqual(log, [destination(p)]);
  assert.equal(lead.phase, 'return');
  assert.deepEqual(lead.target, bunker);
  assert.equal(fleet.roster[0].missions, 0);
  const far = { x: 8000, y: -8000 };
  assert.ok(fleet.route(far, lead.id));
  let furthest = 0;
  for (let i = 0; i < 80 * 40 && fleet.ships.includes(lead); i++) {
    const last = lead.at;
    fleet.step(1 / 40);
    assert.ok(distance(last, lead.at) < 18);
    furthest = Math.max(furthest, lead.at.x);
  }
  assert.ok(furthest > 7997);
  assert.deepEqual(log, [destination(p), far]);
  assert.ok(distance(lead.at, bunker) < 1);
  assert.equal(fleet.roster[0].missions, 1);
  assert.equal(lead.arrivals, 2);
});

test('seeded destinations, remote excursions and an in-progress return survive JSON storage', () => {
  const far = { x: -6500, y: 6100 };
  const first = new Fleet(841, [far]);
  const second = new Fleet(1);
  assert.notDeepEqual(
    first.ships.map((s) => s.target),
    second.ships.map((s) => s.target),
  );
  for (let i = 0; i < 50 && !first.ships.some((s) => distance(s.target, far) < 1); i++) first.step(1);
  assert.ok(first.ships.some((s) => distance(s.target, far) < 1));
  first.step(0.123);
  const ships = second.ships,
    roster = second.roster;
  let callbacks = 0;
  second.onSurvey = () => callbacks++;
  const json = JSON.parse(JSON.stringify(first.snapshot()));
  assert.ok(second.restore(json));
  assert.equal(second.ships, ships);
  assert.equal(second.roster, roster);
  json.ships[0].at.x += 100;
  const previous = first.arrivals;
  for (let i = 0; i < 90; i++) {
    first.step(1);
    second.step(1);
  }
  assert.equal(callbacks, first.arrivals - previous);
  assert.deepEqual(second.snapshot(), first.snapshot());
});

test('invalid stored data cannot partially replace the fleet', () => {
  const fleet = new Fleet();
  const baseline = fleet.snapshot();
  for (const invalid of [null, [], true, {}, { version: 1 }, { ...baseline, ships: [null] }])
    assert.equal(fleet.restore(invalid), false);
  for (const corrupt of [
    (s) => (s.ships[0].at.x = NaN),
    (s) => (s.ships[0].velocity.y = Infinity),
    (s) => (s.ships[0].at = s.ships[1].at),
    (s) => (s.ships[1].id = s.ships[0].id),
    (s) => (s.ships[0].trail = Array(1000).fill(origin)),
    (s) => s.roster[0].missions++,
    (s) => (s.ships[0].target = origin),
    (s) => (s.launchIn = -4),
  ]) {
    const bad = fleet.snapshot();
    corrupt(bad);
    assert.equal(fleet.restore(bad), false);
  }
  assert.deepEqual(fleet.snapshot(), baseline);
});

test('online guidance clears the swept hulls and gravity wells through repeated redirects and launches', () => {
  const fleet = new Fleet();
  const dt = 1 / 40;
  let maneuvers = 0;
  for (let i = 0; i < 7200; i++) {
    if (i < 3200 && i % 40 === 0) fleet.launch();
    if (i < 3200 && i % 137 === 0) fleet.route({ x: 18 + ((i * 71) % 292), y: 15 + ((i * 29) % 150) });
    const previous = new Map(fleet.ships.map((s) => [s.id, { at: s.at, velocity: s.velocity }]));
    fleet.step(dt);
    assert.ok(fleet.ships.length <= fleet.capacity);
    assert.equal(fleet.avoiding, fleet.ships.filter((s) => s.avoiding).length);
    if (fleet.avoiding) maneuvers++;
    for (const ship of fleet.ships) {
      const old = previous.get(ship.id);
      const before = old?.at ?? bunker;
      assert.deepEqual(ship.path.at(-1), ship.target);
      assert.ok(ship.path.length && ship.trail.length <= 24);
      assert.ok(ship.thrust >= 0 && ship.thrust <= 1 && Number.isFinite(ship.heading));
      assert.ok(distance(before, ship.at) < 1.2);
      assert.ok(distance(old?.velocity ?? origin, ship.velocity) < 160 * dt);
      for (const body of bodies) {
        assert.ok(sweptDistance(before, ship.at, body) >= body.r);
        if (i % 20 === 0) {
          let at = ship.at;
          for (const p of ship.path) {
            assert.ok(sweptDistance(at, p, body) >= body.r - 1e-8);
            at = p;
          }
        }
      }
      for (const other of fleet.ships) {
        if (other.id >= ship.id) continue;
        const last = relative(before, previous.get(other.id)?.at ?? bunker);
        const now = relative(ship.at, other.at);
        assert.ok(sweptDistance(last, now, origin) >= 2 * hullRadius);
      }
    }
  }
  assert.ok(maneuvers > 100 && fleet.arrivals > 20 && fleet.completed > 15);
  assert.ok(fleet.roster.length <= fleet.capacity);
  assert.equal(
    fleet.completed,
    fleet.roster.reduce((sum, c) => sum + c.missions, 0),
  );
  fleet.autoLaunch = false;
  for (let i = 0; i < 100; i++) fleet.step(1);
  assert.equal(fleet.ships.length, 0);
});

test('large gaps have bounded catch-up, and invalid time deltas cannot move the fleet', () => {
  const fleet = new Fleet(),
    reference = new Fleet();
  for (const bad of [0, -1, NaN, Infinity]) fleet.step(bad);
  assert.deepEqual(fleet.ships, reference.ships);
  fleet.step(1e8);
  reference.step(4);
  assert.deepEqual(fleet.ships, reference.ships);
});

test('a returning ship keeps a new order until it docks, even across a reload with automatic launches off', () => {
  const fleet = new Fleet();
  fleet.autoLaunch = false;
  const ship = fleet.ships[0];
  for (let i = 0; i < 1000 && ship.phase !== 'return'; i++) fleet.step(0.04);
  assert.equal(ship.phase, 'return');
  const point = { x: 850, y: -350 };
  assert.ok(fleet.schedule(point, ship.id));
  assert.equal(ship.phase, 'return');
  const restored = new Fleet();
  assert.ok(restored.restore(JSON.parse(JSON.stringify(fleet.snapshot()))));
  const entry = restored.roster[ship.id - 1];
  assert.deepEqual(entry.next, point);
  for (let i = 0; i < 1500 && entry.next; i++) restored.step(0.04);
  assert.equal(entry.missions, 1);
  assert.equal(entry.next, undefined);
  assert.deepEqual(restored.ships.find((s) => s.id === ship.id).target, point);
  for (let i = 0; i < 100; i++) restored.step(1);
  assert.equal(entry.missions, 2);
  assert.equal(restored.ships.length, 0);
});

test('launchTo reserves distinct ready hulls even while the first one is still on the pad', () => {
  const fleet = new Fleet();
  fleet.autoLaunch = false;
  const active = fleet.ships.map((s) => s.id);
  assert.equal(fleet.launchTo({ x: NaN, y: 0 }), undefined);
  const reserved = new Set();
  for (let i = 1; i <= fleet.capacity - active.length; i++) {
    const id = fleet.launchTo({ x: 800 * i, y: 150 - 200 * i });
    assert.ok(id && !active.includes(id));
    reserved.add(id);
  }
  assert.equal(reserved.size, fleet.capacity - active.length);
  assert.ok(fleet.roster.some((c) => c.next));
  assert.equal(fleet.launchTo(origin), undefined);
  for (let i = 0; i < 160; i++) fleet.step(1);
  assert.equal(fleet.completed, fleet.capacity);
  assert.equal(fleet.ships.length, 0);
  assert.ok(fleet.launchTo(origin));
  assert.equal(fleet.roster.length, fleet.capacity);
});

test('a queued moving order survives reloads on the pad and in flight, and confirms the live position once', () => {
  const object = (t) => ({ x: 2200 + 450 * Math.cos(0.12 * t), y: 700 + 450 * Math.sin(0.12 * t) });
  let clock = 0,
    measured = 0,
    hits = 0;
  const original = new Fleet();
  original.autoLaunch = false;
  const id = original.ships[0].id;
  for (let i = 0; i < 400 && original.ships[0].phase !== 'return'; i++) original.step(0.05);
  assert.equal(original.ships[0].phase, 'return');
  assert.ok(original.schedule(object(0), id, 'orbiter'));
  assert.equal(original.roster[id - 1].nextId, 'orbiter');

  const fleet = new Fleet();
  fleet.resolveTarget = (target, elapsed) => {
    assert.equal(target, 'orbiter');
    assert.ok(elapsed >= 0 && elapsed < 0.75);
    measured = clock + elapsed;
    return object(measured);
  };
  fleet.onSurvey = (point, who) => {
    if (who !== id) return;
    hits++;
    const ship = fleet.ships.find((s) => s.id === id);
    assert.deepEqual(point, object(measured));
    assert.ok(distance(ship.at, point) < 2);
  };
  assert.ok(fleet.restore(JSON.parse(JSON.stringify(original.snapshot()))));
  let restored = false;
  for (; clock < 120; clock += 0.75) {
    fleet.step(0.75);
    const ship = fleet.ships.find((s) => s.id === id);
    if (!restored && ship?.targetId === 'orbiter' && ship.phase === 'survey') {
      assert.equal(fleet.roster[id - 1].nextId, undefined);
      assert.ok(fleet.restore(JSON.parse(JSON.stringify(fleet.snapshot()))));
      assert.equal(fleet.ships.find((s) => s.id === id).targetId, 'orbiter');
      restored = true;
    }
    if (ship?.phase === 'return') assert.equal(ship.targetId, undefined);
  }
  assert.ok(restored);
  assert.equal(hits, 1);
  assert.equal(fleet.roster[id - 1].missions, 2);
  assert.equal(fleet.ships.length, 0);
});

test('interrupting a return drops the obsolete reservation and a lost moving lock cannot claim a visit', () => {
  const fleet = new Fleet();
  fleet.autoLaunch = false;
  const ship = fleet.ships[0];
  for (let i = 0; i < 400 && ship.phase !== 'return'; i++) fleet.step(0.05);
  assert.equal(ship.phase, 'return');
  const craft = fleet.roster[ship.id - 1],
    visits = ship.arrivals;
  assert.ok(fleet.schedule(origin, ship.id, 'old'));
  assert.ok(fleet.schedule(ship.at, ship.id, 'new', true));
  assert.equal(ship.phase, 'survey');
  assert.equal(ship.targetId, 'new');
  assert.equal(craft.next, undefined);
  assert.equal(craft.nextId, undefined);
  fleet.resolveTarget = () => undefined;
  fleet.step(1);
  assert.equal(ship.arrivals, visits);
  assert.ok(fleet.schedule({ x: 600, y: 110 }, ship.id));
  assert.equal(ship.targetId, undefined);
  for (let i = 0; i < 90; i++) fleet.step(1);
  assert.equal(craft.arrivals, visits + 1);
  assert.equal(craft.missions, 1);
});
