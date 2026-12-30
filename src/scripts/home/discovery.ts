import { namedTargets, targetPosition } from './targets.ts';
import { Fleet } from './fleet.ts';
import { catalog, galaxies, nearestStar } from './survey.ts';

const start = Date.UTC(2026, 11, 30);
export const days = 180;
const duration = days * 86400;
export const saveKey = 'imm.discovery.v1';

// On a static host the survey clock is shared, while individual commands
// are private to this browser. No page visit is needed to advance a survey.
export function surveyClock(now: number) {
  const elapsed = (now - start) / 1000;
  const cycle = Math.floor(elapsed / duration);
  const seconds = elapsed - cycle * duration;
  return {
    cycle,
    seconds,
    day: 1 + Math.floor(seconds / 86400),
    reset: start + (cycle + 1) * duration * 1000,
  };
}

function initialFleet(cycle: number, seconds: number) {
  const seed = (cycle * 314159 + Math.floor(seconds / 60)) >>> 0;
  const remote = Array.from({ length: 48 }, (_, i) => {
    const field = galaxies[1 + (i % 4)].stars;
    return field[(seed + i * 971) % field.length];
  });
  const fleet = new Fleet(seed, remote);
  advance(fleet, seconds % 16, seconds - (seconds % 16));
  return fleet;
}

function advance(fleet: Fleet, seconds: number, startTime: number) {
  for (let remaining = seconds; remaining > 0; remaining -= 4) {
    if (!fleet.autoLaunch && !fleet.ships.length && !fleet.roster.some((c) => c.next)) break;
    const time = startTime + seconds - remaining;
    fleet.resolveTarget = (id, elapsed) => targetPosition(id, time + elapsed);
    fleet.step(Math.min(4, remaining));
  }
}

// Resolve the missions that were in flight, then resume automatic launches
// near the present. Replaying months of 40 Hz guidance would block the page.
function catchUp(fleet: Fleet, from: number, to: number) {
  const gap = to - from;
  if (gap > 90) {
    const auto = fleet.autoLaunch;
    fleet.autoLaunch = false;
    const resume = auto ? 16 + (gap % 12) : 0;
    advance(fleet, Math.min(gap - resume, 165), from);
    fleet.autoLaunch = auto;
    advance(fleet, resume, to - resume);
  } else advance(fleet, gap, from);
}

type RecordStore = Pick<Storage, 'getItem' | 'setItem'>;
export class Discovery {
  fleet: Fleet;
  clock: ReturnType<typeof surveyClock>;
  selected = 1;
  sensor = 'D-01';
  sinceVisit = 0;
  mapped = 0;
  // Indices into a fixed catalogue bound the journal to 32,768 entries.
  readonly surveyed = new Set<number>();
  readonly visited = new Set<string>();
  readonly counts = galaxies.map(() => 0);
  readonly frontier = galaxies.map(() => 0);
  private lastSaved = -Infinity;
  private lastCount = -1;
  private storage?: RecordStore;

  constructor(now: number, storage?: RecordStore) {
    this.clock = surveyClock(now);
    const { seconds, cycle } = this.clock;
    this.storage = storage;
    this.fleet = initialFleet(cycle, seconds);
    this.selected = this.fleet.ships.find((s) => s.phase === 'survey')?.id ?? this.fleet.ships[0]?.id ?? 1;
    this.fleet.onSurvey = (p, _, id) => {
      if (id && namedTargets.some((t) => t.id === id)) {
        this.visited.add(id);
        return;
      }
      if (id?.startsWith('sun-') && catalog[Number(id.slice(4))]) {
        this.surveyed.add(Number(id.slice(4)));
        this.lastCount = -1;
        return;
      }
      const s = nearestStar(p);
      if (Math.hypot(p.x - s.x, p.y - s.y) <= 2) {
        this.surveyed.add(catalog.indexOf(s));
        this.lastCount = -1;
      }
    };
    let previous = 0;
    try {
      const saved = JSON.parse(storage?.getItem(saveKey) ?? 'null');
      if (
        saved?.cycle === cycle &&
        Number.isFinite(saved.seconds) &&
        saved.seconds >= 0 &&
        saved.seconds <= seconds &&
        Array.isArray(saved.surveyed) &&
        saved.surveyed.length <= catalog.length &&
        this.fleet.restore(saved.fleet)
      ) {
        for (const id of saved.surveyed)
          if (Number.isInteger(id) && id >= 0 && id < catalog.length) this.surveyed.add(id);
        if (this.fleet.roster.some((c) => c.id === saved.selected)) this.selected = saved.selected;
        if (['D-01', 'D-02', 'R-01', 'R-02'].includes(saved.sensor)) this.sensor = saved.sensor;
        if (Array.isArray(saved.visited))
          for (const t of namedTargets) if (saved.visited.includes(t.id)) this.visited.add(t.id);
        previous = saved.mapped;
        catchUp(this.fleet, saved.seconds, seconds);
      }
    } catch {
      /* A blocked or damaged journal cannot prevent observation. */
    }
    this.mapStars();
    if (Number.isInteger(previous) && previous > 0) this.sinceVisit = Math.max(0, this.mapped - previous);
  }

  private mapStars() {
    const { seconds } = this.clock;
    // The first instrument pass covers the home system. Survey each
    // galaxy outwards, with a faster initial sweep of the dense cores.
    const progress = Math.sqrt(seconds / duration);
    let offset = 0,
      mapped = 0;
    for (const [i, g] of galaxies.entries()) {
      const core = i === 0 ? 1680 : 192;
      const n = core + Math.round((g.stars.length - core) * progress);
      this.frontier[i] = n;
      mapped += n;
    }
    if (this.lastCount === mapped) return;
    this.lastCount = mapped;
    this.mapped = mapped;
    for (const [i, g] of galaxies.entries()) {
      this.counts[i] = this.frontier[i];
      for (const id of this.surveyed) {
        if (id >= offset + this.frontier[i] && id < offset + g.stars.length) {
          this.counts[i]++;
          this.mapped++;
        }
      }
      offset += g.stars.length;
    }
  }

  update(now: number, paused = false) {
    const clock = surveyClock(now);
    if (clock.cycle !== this.clock.cycle) {
      this.fleet.restore(initialFleet(clock.cycle, clock.seconds).snapshot());
      this.selected = 1;
      this.sensor = 'D-01';
      this.surveyed.clear();
      this.visited.clear();
      this.sinceVisit = 0;
      this.lastCount = this.lastSaved = -1;
    } else if (!paused) {
      catchUp(this.fleet, this.clock.seconds, clock.seconds);
    }
    this.clock = clock;
    this.mapStars();
    if (clock.seconds - this.lastSaved >= 5) this.save();
  }

  save() {
    const { seconds, cycle } = this.clock;
    this.lastSaved = seconds;
    if (!this.storage) return;
    try {
      this.storage.setItem(
        saveKey,
        JSON.stringify({
          seconds,
          cycle,
          selected: this.selected,
          sensor: this.sensor,
          mapped: this.mapped,
          surveyed: [...this.surveyed],
          visited: [...this.visited],
          fleet: this.fleet.snapshot(),
        }),
      );
    } catch {
      this.storage = undefined;
    }
  }
}
