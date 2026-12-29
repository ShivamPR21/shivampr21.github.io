import test from 'node:test';
import assert from 'node:assert/strict';
import { pickCover } from '../src/lib/photo-stack.ts';

const album = Array.from({length: 18}, (_, n) => ({src: n + '.webp', width: 360, height: 480}));

test('each visit gets a distinct set when there are at least eight photos', () => {
  const previous = album.slice(0, 4).map(photo => photo.src);
  const next = pickCover(album, previous);
  assert.equal(new Set(next.map(photo => photo.src)).size, 4);
  assert.ok(next.every(photo => !previous.includes(photo.src)));
  assert.deepEqual(album.slice(0, 4).map(photo => photo.src), previous);
});

test('smaller albums use all available new photos before repeating', () => {
  for (let n = 0; n <= 8; n++) {
    const photos = album.slice(0, n);
    const previous = photos.slice(0, 4).map(photo => photo.src);
    const next = pickCover(photos, previous).map(photo => photo.src);
    assert.equal(next.length, Math.min(4, n));
    assert.equal(new Set(next).size, next.length);
    assert.equal(next.filter(src => !previous.includes(src)).length, Math.max(0, n - 4));
    if (n > 1) assert.notEqual(next[0], previous[0]);
  }
});
