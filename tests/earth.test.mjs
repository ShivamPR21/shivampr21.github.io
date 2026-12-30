import { test } from 'node:test';
import assert from 'node:assert/strict';
import { earthSurvey } from '../src/scripts/home/earth.ts';

const horizon = 180 * 86400;
const metres = (a, b) => Math.hypot((a.x - b.x) * 600, (a.y - b.y) * 300);

test('city and wild survey positions are reproducible across visits and out-of-order clock reads', () => {
  const early = earthSurvey(93.2, 23),
    late = earthSurvey(128 * 86400, 23);
  assert.deepEqual(early, earthSurvey(93.2, 23));
  assert.deepEqual(late, earthSurvey(128 * 86400, 23));
  assert.notDeepEqual(early, earthSurvey(93.2, 24));
  assert.equal(new Set(early.map((u) => u.id)).size, 4);
  assert.deepEqual(early.map((u) => u.area + u.kind).sort(), ['CityDrone', 'CityRobot', 'WildDrone', 'WildRobot']);
  assert.ok(
    early.every((u, i) => u.observations > 0 && late[i].observations > u.observations && u.latest.includes(' · ')),
  );
});

test('survey positions, speed, accumulated distance and tracks stay consistent after long time jumps', () => {
  for (let i = 0; i < 500; i++) {
    const t = (i * 19731.43) % horizon;
    const before = earthSurvey(t, i),
      after = earthSurvey(t + 0.25, i);
    for (const [j, a] of before.entries()) {
      const b = after[j];
      assert.ok(a.x > 0 && a.x < 1 && a.y > 0 && a.y < 1);
      assert.equal(a.x < 0.5, a.area === 'City');
      assert.ok(a.heading >= 0 && a.heading < 360);
      assert.ok(Math.abs(1000 * (b.distance - a.distance) - a.speed / 4) < 1e-6);
      assert.ok(metres(b, a) <= a.speed / 4 + 1e-6 && metres(b, a) > a.speed / 8);
      assert.ok(before.every((other) => a === other || metres(a, other) > 15));
      assert.ok(a.trail.length <= 24 && metres(a, a.trail.at(-1)) < 1e-8);
      assert.ok(a.progress === t / horizon);
    }
  }
});

test('the mission starts with zero distance and ends at 180 days, without drift or new observations', () => {
  const start = earthSurvey(0, 47),
    end = earthSurvey(horizon, 47);
  assert.ok(start.every((u) => u.distance === 0 && u.observations === 0 && u.progress === 0));
  assert.ok(end.every((u) => u.speed === 0 && u.progress === 1));
  assert.deepEqual(earthSurvey(-10, 47), start);
  assert.deepEqual(earthSurvey(horizon + 1200, 47), end);
});
