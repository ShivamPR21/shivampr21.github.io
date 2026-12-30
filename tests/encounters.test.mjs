import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encounters, wanderer } from '../src/scripts/home/encounters.ts';
import { galaxies } from '../src/scripts/home/survey.ts';

const duration = 180 * 86400;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const bodies = encounters(0);

test('intergalactic trails and pursuit targets agree at every sample, including before the reset', () => {
  assert.equal(wanderer('rogue-unknown', 0), undefined);
  assert.deepEqual(
    ['black-hole', 'planet', 'star'].map((kind) => bodies.filter((b) => b.kind === kind).length),
    [2, 4, 4],
  );
  assert.equal(new Set(bodies.map((b) => b.name)).size, bodies.length);
  assert.equal(new Set(bodies.map((b) => b.id)).size, bodies.length);
  for (const t of [0, duration - 0.1, 19.754, 135 * 86400]) {
    for (const { id, x, y, trail } of encounters(t)) {
      assert.match(id, /^rogue-/);
      assert.equal(trail.length, 15);
      assert.deepEqual(wanderer(id, t), { x, y });
      for (const [i, point] of trail.entries()) assert.deepEqual(point, wanderer(id, t + (i - 14)));
    }
  }
  assert.deepEqual(encounters(0), bodies);
});

test('one survey ends at the next starting position with continuous velocity', () => {
  for (const p of bodies) {
    const a = wanderer(p.id, duration - 0.01),
      b = wanderer(p.id, 0.01);
    assert.ok(distance(p, wanderer(p.id, duration)) < 1e-8);
    assert.ok(distance(a, wanderer(p.id, -0.01)) < 1e-6);
    assert.ok(Math.hypot(a.x + b.x - 2 * p.x, a.y + b.y - 2 * p.y) < 0.001);
  }
});

test('the moving targets remain legible, separated and clear of every galactic core', () => {
  for (let i = 0; i < 960; i++) {
    const t = (i * duration) / 960 + i * 0.17239;
    const positions = bodies.map(({ id }) => wanderer(id, t));
    for (const [j, p] of positions.entries()) {
      const { id, radius } = bodies[j];
      assert.ok(Math.abs(p.x) + radius <= 5350 && Math.abs(p.y) + radius <= 2770);
      const speed = 10 * distance(p, wanderer(id, t + 0.1));
      assert.ok(speed > 25 && speed < 70, id + ' speed ' + speed);
      for (const galaxy of galaxies) assert.ok(distance(p, galaxy) > 675 + radius);
      for (let k = 0; k < j; k++) assert.ok(distance(p, positions[k]) > radius + bodies[k].radius + 250);
    }
  }
});

test('orbital acceleration increases on approach and stays directed toward the barycentre', () => {
  for (const [id, cx, cy] of [
    ['rogue-acheron', -3330, 25],
    ['rogue-nadir', 3390, 44],
  ]) {
    const accelerations = [];
    for (let i = 0; i < 150; i += 2) {
      const a = wanderer(id, i - 0.1),
        p = wanderer(id, i),
        b = wanderer(id, i + 0.1);
      const ax = a.x + b.x - 2 * p.x,
        ay = a.y + b.y - 2 * p.y;
      const x = cx - p.x,
        y = cy - p.y;
      assert.ok(ax * x + ay * y > 0);
      assert.ok(Math.abs(ax * y - ay * x) < 0.0001);
      accelerations.push(Math.hypot(ax, ay) / Math.hypot(x, y));
    }
    assert.ok(Math.max(...accelerations) > 1.6 * Math.min(...accelerations));
  }
});
