import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Discovery } from '../src/scripts/home/discovery.ts';
import { encounters } from '../src/scripts/home/encounters.ts';
import { pickTarget, targetPosition, namedTargets } from '../src/scripts/home/targets.ts';
import { bodies, catalog, galaxies } from '../src/scripts/home/survey.ts';

test('every chart scale picks objects in front of the stellar catalogue', () => {
  const objects = encounters(101);
  for (const scale of [0, 1])
    for (const [i, b] of bodies.entries()) assert.equal(pickTarget(b, 0.68, scale, 0, objects), 'home-' + i);
  for (const scale of [2, 3]) {
    for (const body of objects) assert.equal(pickTarget(body, 0.08, scale, 0, objects), body.id);
    assert.equal(pickTarget(bodies[1], 0.08, scale, 0, objects), 'home-1');
    assert.equal(pickTarget(galaxies[2], 0.08, scale, 2, objects), 'core-2');
  }
  assert.equal(pickTarget(catalog.at(-1), 0.16, 2, 4, objects), 'sun-' + (catalog.length - 1));
  assert.equal(targetPosition('sun-32768', 0), undefined);
  assert.equal(new Set(namedTargets.map((t) => t.id)).size, namedTargets.length);
});

test('a fresh mission can track any wandering object through a reload and return without losing its discovery', () => {
  const now = Date.UTC(2027, 0, 10, 12, 0, 0);
  for (const obj of encounters(0)) {
    let data = null;
    const store = {
      getItem: () => data,
      setItem: (_, value) => {
        data = value;
      },
    };
    const world = new Discovery(now, store);
    world.fleet.autoLaunch = false;
    const id = world.fleet.launchTo(targetPosition(obj.id, world.clock.seconds), obj.id);
    assert.ok(id);
    const count = world.fleet.roster[id - 1].missions;
    world.update(now + 4000);
    world.save();
    const next = new Discovery(now + 4800, store);
    next.update(now + 120000);
    assert.equal(next.fleet.roster[id - 1].missions, count + 1, obj.id);
    assert.ok(next.visited.has(obj.id));
    assert.ok(new Discovery(now + 121000, store).visited.has(obj.id));
  }
});
