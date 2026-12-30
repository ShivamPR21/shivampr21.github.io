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

test('launches begin at rest inside the bunker and an empty sky stays empty with automatic launches off', () => {
  const fleet = new Fleet();
  assert.equal(fleet.ships.length, 3);
  assert.ok(stars.some((s) => distance(fleet.ships[0].path.at(-1), s) < 1e-8));
  fleet.autoLaunch = false;
  assert.ok(fleet.launch());
  const ship = fleet.ships.at(-1);
  assert.deepEqual(ship.at, bunker);
  assert.deepEqual(ship.velocity, origin);
  assert.equal(fleet.launch(), false);
  fleet.step(0.5);
  assert.ok(ship.at.x < bunker.x && ship.at.y < bunker.y);
  for (let i = 0; i < 90; i++) fleet.step(1);
  assert.equal(fleet.departures, 4);
  assert.equal(fleet.ships.length, 0);
  assert.equal(fleet.route(origin), false);
  assert.ok(fleet.launch());
  assert.ok(fleet.ships[0].id > ship.id);
});

test('a diverted lead reaches the corrected target, then leaves for good on a deep-space course', () => {
  const fleet = new Fleet();
  const lead = fleet.ships[0];
  const position = lead.at;
  const p = bodies[0];
  assert.ok(fleet.route(p));
  assert.deepEqual(lead.at, position);
  assert.deepEqual(lead.path.at(-1), destination(p));
  for (let i = 0; i < 1200 && !lead.arrivals; i++) fleet.step(1 / 40);
  assert.equal(lead.arrivals, 1);
  assert.ok(distance(lead.at, destination(p)) < 3);
  assert.ok(fleet.route({ x: 1500, y: 25 }));
  for (let i = 0; i < 60; i++) fleet.step(1);
  assert.ok(lead.at.x > 354);
  assert.ok(fleet.ships.every((s) => s.id > lead.id));
  assert.ok(fleet.departures > 0);
});

test('online guidance clears the swept hulls and gravity wells through repeated redirects and launches', () => {
  const fleet = new Fleet();
  const dt = 1 / 40;
  let maneuvers = 0,
    highestId = 3;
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
      highestId = Math.max(highestId, ship.id);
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
  assert.ok(maneuvers > 100 && fleet.arrivals > 30 && fleet.departures > 30);
  assert.ok(fleet.ships.every((s) => s.id > 3));
  assert.equal(fleet.ships.length + fleet.departures, highestId);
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
