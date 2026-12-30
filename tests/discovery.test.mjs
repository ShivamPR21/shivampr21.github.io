import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Discovery, days, saveKey, surveyClock } from '../src/scripts/home/discovery.ts';
import { catalog } from '../src/scripts/home/survey.ts';

const day = 86400000;
const start = surveyClock(Date.UTC(2030, 0, 1)).reset;
const now = start + day;

function journal(initial = null) {
  const values = new Map([[saveKey, initial]]);
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test('reload restores the selected craft, sensor and flight in progress', () => {
  const store = journal();
  const first = new Discovery(now, store);
  first.sensor = 'R-02';
  first.selected = first.fleet.ships.at(-1).id;
  assert.ok(first.fleet.route(catalog.at(-1), first.selected));
  first.update(now + 1200);
  first.save();

  const next = new Discovery(now + 1200, store);
  assert.equal(next.selected, first.selected);
  assert.equal(next.sensor, first.sensor);
  assert.equal(next.sinceVisit, 0);
  assert.deepEqual(next.fleet.snapshot(), first.fleet.snapshot());
});

test('a long absence resolves dispatched flights and keeps extra discoveries local to one browser', () => {
  const store = journal();
  const first = new Discovery(now, store);
  first.fleet.autoLaunch = false;
  assert.ok(first.fleet.route(catalog.at(-1)));
  first.save();

  const later = now + 14 * day;
  const returned = new Discovery(later, store);
  const other = new Discovery(later, journal());
  assert.equal(returned.fleet.ships.length, 0);
  assert.equal(returned.fleet.completed, first.fleet.completed + first.fleet.ships.length);
  assert.equal(returned.sinceVisit, returned.mapped - first.mapped);
  assert.ok(returned.sinceVisit > 0);
  assert.deepEqual(returned.frontier, other.frontier);
  assert.ok(returned.surveyed.has(catalog.length - 1));
  assert.equal(other.surveyed.size, 0);
  assert.equal(returned.counts.at(-1), other.counts.at(-1) + 1);
  returned.save();
  assert.deepEqual(new Discovery(later, store).surveyed, returned.surveyed);
});

test('the cycle boundary clears live discoveries and ignores the previous journal', () => {
  const reset = start + days * day;
  const store = journal();
  const live = new Discovery(reset - 1, store);
  assert.equal(live.clock.day, days);
  live.fleet.onSurvey(catalog.at(-1), live.selected);
  live.save();
  const fresh = new Discovery(reset, store);
  assert.equal(fresh.clock.day, 1);
  assert.equal(fresh.clock.cycle, live.clock.cycle + 1);
  assert.equal(fresh.surveyed.size, 0);
  live.update(reset);
  assert.equal(live.surveyed.size, 0);
  assert.equal(live.sinceVisit, 0);
  assert.deepEqual(live.counts, fresh.counts);
});

test('corrupt or blocked storage leaves the live survey usable', () => {
  const blocked = () => {
    throw new Error('storage disabled');
  };
  const valid = journal();
  const baseline = new Discovery(now, valid);
  baseline.save();
  const damaged = JSON.parse(valid.getItem(saveKey));
  damaged.fleet.ships[0].at.x = null;
  damaged.surveyed = [catalog.length - 1];
  for (const store of [
    journal('{'),
    journal(JSON.stringify(damaged)),
    { getItem: blocked, setItem: blocked },
  ]) {
    const current = new Discovery(now, store);
    assert.equal(current.surveyed.size, 0);
    assert.deepEqual(current.fleet.snapshot(), baseline.fleet.snapshot());
    current.update(now + day, true);
    current.save();
    assert.ok(current.mapped > baseline.mapped);
  }
});
