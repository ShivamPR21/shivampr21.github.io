import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plotCourse } from '../src/scripts/home/navigation.ts';

const start = { x: -10, y: 0 };
const end = { x: 10, y: 0 };

test('a clear route stays straight', () => {
  const path = plotCourse(start, end, [{ x: 1, y: 3, r: 2 }]);
  assert.deepEqual(path, [start, end]);
});

test('even the chords between plotted points clear both planets', () => {
  const bodies = [{ x: -3, y: 1, r: 3 }, { x: 3, y: -1, r: 3 }];
  const path = plotCourse(start, end, bodies);
  assert.deepEqual(path[0], start);
  assert.deepEqual(path.at(-1), end);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    const length2 = dx * dx + dy * dy;
    assert.ok(length2 > 0);
    for (const c of bodies) {
      const t = Math.min(1, Math.max(0, ((c.x - a.x) * dx + (c.y - a.y) * dy) / length2));
      assert.ok(Math.hypot(a.x + t * dx - c.x, a.y + t * dy - c.y) >= c.r - 1e-8);
    }
  }
});

test('a ship already turning around a star can receive a new heading', () => {
  const bodies = [{ x: 0, y: 0, r: 4 }];
  const edge = { x: -4, y: 0 };
  const path = plotCourse(edge, end, bodies);
  assert.deepEqual(path[0], edge);
  assert.deepEqual(path.at(-1), end);
  assert.ok(path.length > 2);
});
