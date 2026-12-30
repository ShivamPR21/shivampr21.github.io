export type Point = { x: number; y: number };
export type Body = Point & { r: number };
type Edge = { from: Point; to: Point; length: number; body?: Body; sweep: number };

const tau = 2 * Math.PI;
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const angle = (c: Point, p: Point) => Math.atan2(p.y - c.y, p.x - c.x);

// For disjoint discs the shortest free path alternates between common tangents
// and arcs. Treat the two endpoints as discs of zero radius.
export function plotCourse(start: Point, target: Point, bodies: Body[]): Point[] {
  function clear(a: Point, b: Point) {
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const length2 = dx * dx + dy * dy;
    return bodies.every((c) => {
      const t = length2 ? Math.min(1, Math.max(0, ((c.x - a.x) * dx + (c.y - a.y) * dy) / length2)) : 0;
      return Math.hypot(a.x + t * dx - c.x, a.y + t * dy - c.y) >= c.r - 1e-9;
    });
  }
  if (clear(start, target)) return [start, target];

  const graph = new Map<Point, Edge[]>();
  function connect(a: Point, b: Point, length: number, body?: Body, sweep = 0) {
    if (!graph.has(a)) graph.set(a, []);
    if (!graph.has(b)) graph.set(b, []);
    graph.get(a)!.push({ from: a, to: b, length, body, sweep });
    graph.get(b)!.push({ from: b, to: a, length, body, sweep: -sweep });
  }

  const discs = [{ ...start, r: 0 }, { ...target, r: 0 }, ...bodies];
  const rings = discs.map(() => [] as Point[]);
  for (let i = 0; i < discs.length; i++) {
    const a = discs[i];
    for (let j = Math.max(i + 1, 2); j < discs.length; j++) {
      const b = discs[j],
        d = distance(a, b);
      const bearing = angle(a, b);
      // Equal signs give the two outer tangents, opposite signs the inner pair.
      for (const sign of a.r ? [1, -1] : [1]) {
        const offset = Math.acos(Math.min(1, Math.max(-1, (a.r - sign * b.r) / d)));
        for (const side of [-1, 1]) {
          const theta = bearing + side * offset;
          const x = Math.cos(theta),
            y = Math.sin(theta);
          const p = a.r ? { x: a.x + a.r * x, y: a.y + a.r * y } : i === 0 ? start : target;
          const q = { x: b.x + sign * b.r * x, y: b.y + sign * b.r * y };
          if (!clear(p, q)) continue;
          if (a.r) rings[i].push(p);
          rings[j].push(q);
          connect(p, q, distance(p, q));
        }
      }
    }
  }

  for (let i = 2; i < discs.length; i++) {
    const c = discs[i],
      ring = rings[i];
    // Split at the nearest point to each neighbour so even a very narrow
    // gap contains the circumscribed polyline used to sample the arc below.
    for (const other of bodies) {
      if (other === c) continue;
      const theta = angle(c, other);
      ring.push({ x: c.x + c.r * Math.cos(theta), y: c.y + c.r * Math.sin(theta) });
    }
    ring.sort((a, b) => angle(c, a) - angle(c, b));
    ring.forEach((a, k) => {
      const b = ring[(k + 1) % ring.length];
      const sweep = angle(c, b) - angle(c, a) + (k + 1 === ring.length ? tau : 0);
      connect(a, b, c.r * sweep, c, sweep);
    });
  }

  const remaining = new Set(graph.keys());
  const costs = new Map([[start, 0]]);
  const previous = new Map<Point, Edge>();
  while (remaining.size) {
    let best: Point | undefined;
    let cost = Infinity;
    for (const p of remaining) {
      const candidate = costs.get(p) ?? Infinity;
      if (candidate < cost) {
        best = p;
        cost = candidate;
      }
    }
    if (!best || best === target) break;
    remaining.delete(best);
    for (const edge of graph.get(best)!) {
      if (cost + edge.length >= (costs.get(edge.to) ?? Infinity)) continue;
      costs.set(edge.to, cost + edge.length);
      previous.set(edge.to, edge);
    }
  }

  const route: Edge[] = [];
  for (let p = target; p !== start;) {
    const edge = previous.get(p);
    if (!edge) return [start];
    route.push(edge);
    p = edge.from;
  }
  const path = [start];
  for (const { from, to, body, sweep } of route.reverse()) {
    if (body && sweep) {
      // Intersect successive tangents instead of cutting through the disc with chords.
      const count = Math.ceil(Math.abs(sweep) / 0.045);
      const step = sweep / count,
        radius = body.r / Math.cos(step / 2);
      const initial = angle(body, from);
      for (let j = 0; j < count; j++) {
        const theta = initial + (j + 0.5) * step;
        path.push({ x: body.x + radius * Math.cos(theta), y: body.y + radius * Math.sin(theta) });
      }
    }
    if (distance(path[path.length - 1], to) > 1e-9) path.push(to);
  }
  path[path.length - 1] = target;
  return path;
}
