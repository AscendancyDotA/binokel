/**
 * Wirtshaussuche, step 2: a cached Overpass answer → one small place file for the game (format:
 * format.ts). This script is also the „method of making the alterations“ that
 * ODbL 4.6 b asks for; the result (a derivative database) stays under the ODbL. The height grid comes from heights.ts.
 *
 *   bun script/build.ts <cache folder> [place id …]
 *
 * What it does: streets within 430 m of the taverns' middle become a graph (widths, names, surfaces), buildings become
 * boxes that leave the street free, streams / ponds / squares / woods / vineyards are cut out and thinned, taverns get
 * their open facts as bits. No ratings, no opinions: only tags of the map and distances measured in it.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FACTS, KINDS, LANDMARKS, type Fact, type Kind, type PlaceFile, type Surface } from "./format";
import { openAt, parseHours } from "./hours";
import { LEFT_OUT, PLACES, type PlaceDef } from "./places";

type P = [number, number];
type LL = { lat: number; lon: number } | null;
interface El {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  nodes?: number[];
  geometry?: LL[];
  members?: { type: string; role: string; geometry?: LL[] }[];
  tags?: Record<string, string>;
}

export const R_STREET = 430;
const OUT = join(import.meta.dir, "..");
const SRC = "© OpenStreetMap contributors, Open Database License (ODbL) 1.0, https://www.openstreetmap.org/copyright";
const HSRC = "Datenquelle: LGL, www.lgl-bw.de, dl-de/by-2-0 (https://www.govdata.de/dl-de/by-2-0), Daten geändert";
/** what heights.ts leaves in the cache folder */
export interface Heights {
  date: string;
  n: number;
  step: number;
  dm: number[];
}

// ---------------------------------------------------------------- geometry
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const area = (r: P[]) => {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const [x0, y0] = r[i]!;
    const [x1, y1] = r[(i + 1) % r.length]!;
    s += x0 * y1 - x1 * y0;
  }
  return s / 2;
};
const centroid = (r: P[]): P => {
  const A = area(r);
  if (Math.abs(A) < 1e-6) return [r.reduce((a, p) => a + p[0], 0) / r.length, r.reduce((a, p) => a + p[1], 0) / r.length];
  let x = 0;
  let y = 0;
  for (let i = 0; i < r.length; i++) {
    const [x0, y0] = r[i]!;
    const [x1, y1] = r[(i + 1) % r.length]!;
    const c = x0 * y1 - x1 * y0;
    x += (x0 + x1) * c;
    y += (y0 + y1) * c;
  }
  return [x / (6 * A), y / (6 * A)];
};
const inside = (r: P[], [x, y]: P) => {
  let on = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i]!;
    const [xj, yj] = r[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on;
  }
  return on;
};
const segD = (p: P, a: P, b: P) => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1e-9)));
  return Math.hypot(p[0] - a[0] - dx * k, p[1] - a[1] - dy * k);
};
const lineD = (p: P, l: P[]) => {
  let d = Infinity;
  for (let i = 1; i < l.length; i++) d = Math.min(d, segD(p, l[i - 1]!, l[i]!));
  return d;
};
/** Douglas-Peucker */
function thin(l: P[], tol: number): P[] {
  if (l.length < 3) return l;
  let far = 0;
  let at = 0;
  for (let i = 1; i < l.length - 1; i++) {
    const d = segD(l[i]!, l[0]!, l[l.length - 1]!);
    if (d > far) {
      far = d;
      at = i;
    }
  }
  if (far <= tol) return [l[0]!, l[l.length - 1]!];
  return [...thin(l.slice(0, at + 1), tol).slice(0, -1), ...thin(l.slice(at), tol)];
}
/** the part of a polygon on the inner side of a line n·p ≤ c */
function cut(r: P[], nx: number, ny: number, c: number): P[] {
  const out: P[] = [];
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!;
    const b = r[(i + 1) % r.length]!;
    const da = a[0] * nx + a[1] * ny - c;
    const db = b[0] * nx + b[1] * ny - c;
    if (da <= 0) out.push(a);
    if (da < 0 !== db < 0 && da !== db) {
      const k = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
    }
  }
  return out;
}
const cutSquare = (r: P[], R: number) => cut(cut(cut(cut(r, 1, 0, R), -1, 0, R), 0, 1, R), 0, -1, R);

interface Box {
  x: number;
  y: number;
  w: number;
  d: number;
  a: number;
}
/** smallest box around a ring, one side along one of its edges */
function minBox(r: P[]): Box {
  let best: Box | null = null;
  let bestA = Infinity;
  for (let i = 0; i < r.length; i++) {
    const p = r[i]!;
    const q = r[(i + 1) % r.length]!;
    if (dist(p, q) < 0.8) continue;
    const a = Math.atan2(q[1] - p[1], q[0] - p[0]);
    const c = Math.cos(a);
    const s = Math.sin(a);
    let u0 = Infinity;
    let u1 = -Infinity;
    let v0 = Infinity;
    let v1 = -Infinity;
    for (const [x, y] of r) {
      const u = x * c + y * s;
      const v = -x * s + y * c;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const A = (u1 - u0) * (v1 - v0);
    if (A < bestA) {
      bestA = A;
      const u = (u0 + u1) / 2;
      const v = (v0 + v1) / 2;
      best = { x: u * c - v * s, y: u * s + v * c, w: u1 - u0, d: v1 - v0, a };
    }
  }
  const b = best ?? { x: r[0]![0], y: r[0]![1], w: 1, d: 1, a: 0 };
  return b.w >= b.d ? b : { ...b, w: b.d, d: b.w, a: b.a + Math.PI / 2 };
}
/** one box, or up to four when the footprint is an L, a U or a long bent row */
function boxesOf(r: P[], depth = 0): Box[] {
  const b = minBox(r);
  const fill = Math.abs(area(r)) / (b.w * b.d || 1);
  if (fill > 0.74 || depth >= 2 || b.w < 9) return [b];
  const nx = Math.cos(b.a);
  const ny = Math.sin(b.a);
  const c = b.x * nx + b.y * ny;
  return [cut(r, nx, ny, c), cut(r, -nx, -ny, -c)].filter((h) => h.length > 2 && Math.abs(area(h)) > 6).flatMap((h) => boxesOf(h, depth + 1));
}

const num = (t: string | undefined): number | null => {
  const m = /^\s*(\d+(?:[.,]\d+)?)/.exec(t ?? "");
  return m ? Number(m[1]!.replace(",", ".")) : null;
};
const delta = (l: P[], x0 = 0, y0 = 0): number[] => {
  const out: number[] = [];
  let px = x0;
  let py = y0;
  for (const [x, y] of l) {
    const X = Math.round(x * 10);
    const Y = Math.round(y * 10);
    out.push(X - px, Y - py);
    px = X;
    py = Y;
  }
  return out;
};
const hash = (n: number) => (Math.imul(n ^ (n >>> 13), 0x5bd1e995) >>> 8) & 0xffff;

// ---------------------------------------------------------------- the facts
const ANIMAL = /l(?:ö|oe)wen?\b|hirsch|adler|ochsen?\b|rössle|\brössl|\bross\b|\bbären?\b|\blamm|schwanen?\b|\bhahn|\bhecht|\bfuchs|storchen?\b|\bpfau|\braben?\b|falken?\b|\bwolf\b|biber\b|forelle|krebs\b|einhorn|elefant|schwälble|\bkuh|\bgans\b|\benten?\b|\bpferd|\bstier|dachs/i;
const SKY = /krone\b|kron(?:en)?\b|\bsonne|stern(?:en)?\b|\bengel\b|\bmond|himmel|kaiser|könig|\bstella\b|\bsole\b|paradies/i;
const PLANT = /traube|\blinden?\b|lindenhof|\brosen?\b|\beiche|\bbaum|blume|\btanne|\bbirken?\b|\breben?\b|apfel|\bolive|lilie|\bkranz|\bwald|palme|\bnuss|kelter/i;
const LOCAL = /regional|german|swab|schwäb|local|heuriger|bavarian/;
const WORLD = /italian|pizza|greek|chinese|asian|indian|thai|turkish|spanish|mexican|vietnam|balkan|portug|mediterran|sushi|japan|croat|kebab|syrian|arab|afghan|persian|french|american/;

const HW: Record<string, { k: Kind; w: number; s: Surface }> = {
  primary: { k: "main", w: 7.5, s: 0 },
  secondary: { k: "main", w: 7, s: 0 },
  tertiary: { k: "main", w: 6.5, s: 0 },
  unclassified: { k: "street", w: 5.5, s: 0 },
  residential: { k: "street", w: 5.5, s: 0 },
  living_street: { k: "lane", w: 5, s: 1 },
  pedestrian: { k: "plaza", w: 5.5, s: 1 },
  service: { k: "lane", w: 4, s: 0 },
  track: { k: "track", w: 3.4, s: 2 },
  cycleway: { k: "track", w: 3.2, s: 0 },
};
const surfaceOf = (t: Record<string, string>, d: Surface): Surface => {
  const s = t.surface ?? "";
  if (/cobble|sett|paving|stone|brick/.test(s)) return 1;
  if (/gravel|ground|dirt|compacted|unpaved|grass|fine_gravel|earth|sand/.test(s)) return 2;
  if (/asphalt|concrete|paved/.test(s)) return 0;
  return d;
};

const isTavern = (def: PlaceDef, t: Record<string, string>) => /^(restaurant|pub|biergarten)$/.test(t.amenity ?? "") && !!t.name && !t["disused:amenity"] && !LEFT_OUT.some((o) => o.place === def.id && o.name === t.name) && !/^(closed|off)\b/.test(t.opening_hours ?? "");
/** geometric median (Weiszfeld): one inn far outside does not pull the map away from the village */
function middle(ps: P[]): P {
  let mid: P = [0, 0];
  for (let i = 0; i < 60; i++) {
    let sx = 0;
    let sy = 0;
    let sw = 0;
    for (const p of ps) {
      const w = 1 / Math.max(5, dist(p, mid));
      sx += p[0] * w;
      sy += p[1] * w;
      sw += w;
    }
    mid = [sx / sw, sy / sw];
  }
  return mid;
}

// ---------------------------------------------------------------- one place
/** latitude and longitude of a place's origin (the middle of its taverns) */
export const originOf = (def: PlaceDef, raw: { elements: El[] }): { lat: number; lon: number } => {
  const [lat, lon] = buildPlace(def, raw, null).file.o;
  return { lat, lon };
};

export function buildPlace(def: PlaceDef, raw: { elements: El[]; osm3s?: { timestamp_osm_base?: string } }, heights: Heights | null): { file: PlaceFile; report: string } {
  const kx = 111_320 * Math.cos((def.lat * Math.PI) / 180);
  let ox = 0;
  let oy = 0;
  const xy = (g: { lat: number; lon: number }): P => [(g.lon - def.lon) * kx - ox, (def.lat - g.lat) * 110_950 - oy];
  const els = raw.elements;
  const line = (e: El): P[] => (e.geometry ?? []).filter((g): g is NonNullable<LL> => !!g).map(xy);
  const rings = (e: El): P[][] => {
    if (e.type === "way") return [line(e)];
    // relation: join its outer ways end to end
    const parts = (e.members ?? []).filter((m) => m.type === "way" && m.role !== "inner").map((m) => (m.geometry ?? []).filter((g): g is NonNullable<LL> => !!g).map(xy));
    const out: P[][] = [];
    while (parts.length) {
      let cur = parts.pop()!;
      for (let grew = true; grew && dist(cur[0]!, cur[cur.length - 1]!) > 0.2; ) {
        grew = false;
        for (let i = 0; i < parts.length; i++) {
          const q = parts[i]!;
          const end = cur[cur.length - 1]!;
          if (dist(end, q[0]!) < 0.2) cur = [...cur, ...q.slice(1)];
          else if (dist(end, q[q.length - 1]!) < 0.2) cur = [...cur, ...[...q].reverse().slice(1)];
          else continue;
          parts.splice(i, 1);
          grew = true;
          break;
        }
      }
      if (cur.length > 2) out.push(cur);
    }
    return out;
  };
  const posOf = (e: El): P => (e.type === "node" ? xy({ lat: e.lat!, lon: e.lon! }) : centroid(rings(e)[0] ?? [[0, 0]]));

  // taverns first: their middle is the middle of the map
  const tv0 = els.filter((e) => e.tags && isTavern(def, e.tags)).map((e) => ({ e, p: posOf(e) }));
  const mid = middle(tv0.map((t) => t.p));
  ox = mid[0];
  oy = mid[1];
  const R = R_STREET;

  // ---------- streets → graph
  type E = { a: number; b: number; w: number; k: Kind; s: Surface; n: string | null; br: boolean; pts: P[] };
  const names: (string | null)[] = [];
  const ways = els.filter((e) => {
    if (e.type !== "way" || !e.tags?.highway || !e.nodes) return false;
    const t = e.tags;
    if (t.tunnel === "yes" && t.highway !== "residential") return false;
    if (/^(private|no)$/.test(t.access ?? "") && !t.name) return false;
    if (t.highway === "service") return !/parking_aisle|drive-through|emergency_access/.test(t.service ?? "") && !(t.service === "driveway" && !t.name);
    // footways count as alleys only when they carry a name and are no stairs, or bicycles are welcome
    if (/^(footway|path)$/.test(t.highway)) return /yes|designated|permissive/.test(t.bicycle ?? "") || (!!t.name && !/crossing|sidewalk/.test(t.footway ?? ""));
    return t.highway in HW;
  });
  // the other footpaths and steps: not streets, but some of them save a long way round (chosen below)
  const feet = els.filter((e) => {
    const t = e.tags ?? {};
    return e.type === "way" && !!e.nodes && /^(footway|path|steps)$/.test(t.highway ?? "") && !ways.includes(e) && !/^(private|no|customers)$/.test(t.access ?? "") && !/^(no|dismount)$/.test(t.bicycle ?? "") && !/crossing|sidewalk/.test(t.footway ?? "") && t.area !== "yes" && t.tunnel !== "yes" && !t.indoor;
  });
  const use = new Map<number, number>();
  for (const w of [...ways, ...feet]) w.nodes!.forEach((n, i) => use.set(n, (use.get(n) ?? 0) + (i === 0 || i === w.nodes!.length - 1 ? 2 : 1)));
  const at = new Map<number, P>();
  const edges: E[] = [];
  const squares: P[][] = [];
  for (const w of [...ways, ...feet]) {
    const t = w.tags!;
    const cut0 = feet.includes(w);
    const foot = cut0 || /^(footway|path)$/.test(t.highway!);
    const d = cut0 ? { k: (t.highway === "steps" ? "steps" : "path") as Kind, w: 2.6, s: (t.highway === "steps" ? 1 : 2) as Surface } : foot ? { k: "alley" as Kind, w: 2.8, s: 1 as Surface } : HW[t.highway!]!;
    const br = !!t.bridge && t.bridge !== "no";
    const g = w.geometry!;
    const isArea = t.area === "yes";
    if (isArea) {
      const ring = cutSquare(line(w), R + 20);
      if (ring.length > 2) squares.push(ring);
    }
    const width = Math.max(foot ? 2.6 : 3.2, Math.min(9, isArea ? 3.2 : (num(t.width) ?? d.w)));
    let cur: P[] = [];
    let from = -1;
    const flush = (to: number) => {
      if (from >= 0 && cur.length > 1 && from !== to) edges.push({ a: from, b: to, w: width, k: isArea ? "plaza" : d.k, s: surfaceOf(t, d.s), n: t.name ?? null, br, pts: cur });
      else if (from >= 0 && from === to && cur.length > 3) {
        // a loop: split it in the middle
        const m = cur.length >> 1;
        const id = -(w.id * 100 + edges.length);
        at.set(id, cur[m]!);
        edges.push({ a: from, b: id, w: width, k: d.k, s: surfaceOf(t, d.s), n: t.name ?? null, br, pts: cur.slice(0, m + 1) });
        edges.push({ a: id, b: to, w: width, k: d.k, s: surfaceOf(t, d.s), n: t.name ?? null, br, pts: cur.slice(m) });
      }
    };
    for (let i = 0; i < g.length; i++) {
      const id = w.nodes![i]!;
      const p = g[i] ? xy(g[i]!) : null;
      if (!p || Math.hypot(...p) > R) {
        if (cur.length > 1) {
          const last = w.nodes![i - 1]!;
          flush(last);
        }
        cur = [];
        from = -1;
        continue;
      }
      at.set(id, p);
      if (from < 0) {
        from = id;
        cur = [p];
        continue;
      }
      cur.push(p);
      if ((use.get(id) ?? 0) > 1 || i === g.length - 1) {
        flush(id);
        from = id;
        cur = [p];
      }
    }
  }
  const lenOf = (l: P[]) => l.reduce((a, p, i) => (i ? a + dist(p, l[i - 1]!) : 0), 0);
  const isCut = (e: E) => e.k === "path" || e.k === "steps";
  const cuts = edges.filter((e) => isCut(e) && lenOf(e.pts) > 0.3);
  let live = edges.filter((e) => !isCut(e) && lenOf(e.pts) > 0.3);
  // the biggest connected part
  const comp = () => {
    const up = new Map<number, number>();
    const find = (n: number): number => {
      let r = n;
      while ((up.get(r) ?? r) !== r) r = up.get(r)!;
      return r;
    };
    for (const e of live) up.set(find(e.a), find(e.b));
    const len = new Map<number, number>();
    for (const e of live) len.set(find(e.a), (len.get(find(e.a)) ?? 0) + lenOf(e.pts));
    const best = [...len].sort((a, b) => b[1] - a[1])[0]![0];
    live = live.filter((e) => find(e.a) === best);
  };
  comp();
  const degree = () => {
    const m = new Map<number, E[]>();
    for (const e of live) for (const n of [e.a, e.b]) (m.get(n) ?? m.set(n, []).get(n)!).push(e);
    return m;
  };
  // short dead ends without a name are yards, not streets
  for (let k = 0; k < 3; k++) {
    const dg = degree();
    live = live.filter((e) => !((dg.get(e.a)!.length === 1 || dg.get(e.b)!.length === 1) && !e.n && lenOf(e.pts) < (e.k === "lane" || e.k === "track" || e.k === "alley" ? 30 : 12)));
  }
  // shortcuts: a footpath between two street corners that are at least twice as far apart along the streets. The best
  // three of a place, near the middle first
  const short: { es: E[]; len: number; round: number; mid: P }[] = [];
  {
    const links = (list: E[]) => {
      const m = new Map<number, { to: number; e: E }[]>();
      for (const e of list) for (const [a, b] of [[e.a, e.b], [e.b, e.a]] as const) (m.get(a) ?? m.set(a, []).get(a)!).push({ to: b, e });
      return m;
    };
    /** metres from a node to all others; `stop` = go no further than these nodes */
    const reach = (g: Map<number, { to: number; e: E }[]>, from: number, stop: Set<number> | null) => {
      const d = new Map<number, number>([[from, 0]]);
      const via = new Map<number, { from: number; e: E }>();
      const open = new Set([from]);
      while (open.size) {
        let n = -1;
        for (const k of open) if (n === -1 || d.get(k)! < d.get(n)!) n = k;
        open.delete(n);
        if (stop?.has(n) && n !== from) continue;
        for (const l of g.get(n) ?? []) {
          const q = d.get(n)! + lenOf(l.e.pts);
          if (q < (d.get(l.to) ?? Infinity) - 1e-6) {
            d.set(l.to, q);
            via.set(l.to, { from: n, e: l.e });
            open.add(l.to);
          }
        }
      }
      return { d, via };
    };
    const onStreet = new Set(live.flatMap((e) => [e.a, e.b]));
    const gs = links(live);
    const gc = links(cuts);
    const found: (typeof short)[number][] = [];
    for (const a of onStreet) {
      if (!gc.has(a)) continue;
      const foot = reach(gc, a, onStreet);
      const road = reach(gs, a, null).d;
      for (const [b, len] of foot.d) {
        const round = road.get(b) ?? 0;
        if (b <= a || !onStreet.has(b) || len < 14 || len > 170 || round < len * 2 || round - len < 60) continue;
        const es: E[] = [];
        for (let n = b; n !== a; n = foot.via.get(n)!.from) es.push(foot.via.get(n)!.e);
        const m = es[es.length >> 1]!.pts;
        found.push({ es, len, round, mid: m[m.length >> 1]! });
      }
    }
    const worth = (s: (typeof short)[number]) => Math.min(260, s.round - s.len) / (1 + Math.hypot(...s.mid) / 220);
    for (const s of found.sort((p, q) => worth(q) - worth(p))) {
      if (short.length === 3) break;
      if (short.some((o) => dist(o.mid, s.mid) < 60 || o.es.some((e) => s.es.includes(e)))) continue;
      short.push(s);
    }
    live.push(...short.flatMap((s) => s.es));
  }
  // nodes where nothing meets: join the two edges
  for (let again = true; again; ) {
    again = false;
    for (const [n, es] of degree()) {
      if (es.length !== 2) continue;
      const [p, q] = es as [E, E];
      if (p === q || p.n !== q.n || p.k !== q.k || p.s !== q.s || p.br !== q.br || Math.abs(p.w - q.w) > 0.8) continue;
      const pp = p.b === n ? p.pts : [...p.pts].reverse();
      const qp = q.a === n ? q.pts : [...q.pts].reverse();
      const a = p.b === n ? p.a : p.b;
      const b = q.a === n ? q.b : q.a;
      if (a === b) continue;
      live = live.filter((e) => e !== p && e !== q);
      live.push({ ...p, a, b, pts: [...pp, ...qp.slice(1)] });
      again = true;
      break;
    }
  }
  for (const e of live) e.pts = thin(e.pts, 0.45);
  const ids = [...new Set(live.flatMap((e) => [e.a, e.b]))].sort((a, b) => at.get(a)![0] - at.get(b)![0]);
  const idx = new Map(ids.map((n, i) => [n, i]));
  for (const e of live) if (e.n && !names.includes(e.n)) names.push(e.n);
  const roadD = (p: P, max = 80) => {
    let d = max;
    let hit: E | null = null;
    for (const e of live) {
      const x = lineD(p, e.pts);
      if (x < d) {
        d = x;
        hit = e;
      }
    }
    return { d, e: hit };
  };
  /** centre line points every metre with the half width: what a building must keep free */
  const free: { p: P; r: number }[] = [];
  for (const e of live)
    for (let i = 1; i < e.pts.length; i++) {
      const a = e.pts[i - 1]!;
      const b = e.pts[i]!;
      const n = Math.max(1, Math.ceil(dist(a, b)));
      for (let k = 0; k < n; k++) free.push({ p: [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], r: e.w / 2 + 0.35 });
    }
  const cell = new Map<string, { p: P; r: number }[]>();
  for (const f of free) {
    const k = `${Math.floor(f.p[0] / 20)},${Math.floor(f.p[1] / 20)}`;
    (cell.get(k) ?? cell.set(k, []).get(k)!).push(f);
  }
  const around = (p: P, r: number) => {
    const out: { p: P; r: number }[] = [];
    for (let i = Math.floor((p[0] - r) / 20); i <= Math.floor((p[0] + r) / 20); i++) for (let j = Math.floor((p[1] - r) / 20); j <= Math.floor((p[1] + r) / 20); j++) out.push(...(cell.get(`${i},${j}`) ?? []));
    return out;
  };
  /** push the box's sides back until the street is free; null = nothing worth drawing is left */
  const clearStreet = (b0: Box): Box | null => {
    const b = { ...b0 };
    for (let k = 0; k < 24; k++) {
      const c = Math.cos(b.a);
      const s = Math.sin(b.a);
      let worst = 0;
      let side = 0;
      for (const f of around([b.x, b.y], Math.hypot(b.w, b.d) / 2 + 8)) {
        const dx = f.p[0] - b.x;
        const dy = f.p[1] - b.y;
        const u = dx * c + dy * s;
        const v = -dx * s + dy * c;
        const pu = b.w / 2 + f.r - Math.abs(u);
        const pv = b.d / 2 + f.r - Math.abs(v);
        const pen = Math.min(pu, pv);
        if (pen > worst) {
          worst = pen;
          side = pu < pv ? (u > 0 ? 1 : 2) : v > 0 ? 3 : 4;
        }
      }
      if (worst < 0.05) return b;
      const m = Math.min(worst, 1.5);
      if (side < 3) {
        b.w -= m;
        const q = (side === 1 ? -1 : 1) * (m / 2);
        b.x += c * q;
        b.y += s * q;
      } else {
        b.d -= m;
        const q = (side === 3 ? -1 : 1) * (m / 2);
        b.x += -s * q;
        b.y += c * q;
      }
      if (b.w < 3 || b.d < 3) return null;
    }
    return null;
  };

  // ---------- landmarks
  const marks: { k: (typeof LANDMARKS)[number]; b: Box }[] = [];
  const used = new Set<number>();
  const halls: P[] = [];
  for (const e of els) {
    const t = e.tags ?? {};
    const p = posOf(e);
    if (Math.hypot(...p) > R + 60) continue;
    const kind = t.amenity === "fountain" ? "fountain" : t.historic === "city_gate" ? "gate" : t.historic === "castle" ? "castle" : /^(church|cathedral|chapel)$/.test(t.building ?? "") || (t.amenity === "place_of_worship" && t.religion === "christian" && !!t.building) ? "church" : t.historic === "tower" || t.man_made === "tower" ? "tower" : t.amenity === "townhall" ? "hall" : null;
    if (!kind) continue;
    if (kind === "hall") halls.push(p);
    if (e.type === "node") {
      if (kind === "fountain") marks.push({ k: kind, b: { x: p[0], y: p[1], w: 3, d: 3, a: 0 } });
      continue;
    }
    if (kind === "hall" || kind === "castle") continue; // drawn as an ordinary (big) house
    const b = minBox(rings(e)[0]!);
    if (kind === "church" && b.w * b.d < 45) continue;
    if (marks.some((m) => dist([m.b.x, m.b.y], [b.x, b.y]) < 12)) {
      used.add(e.id);
      continue;
    }
    used.add(e.id);
    const c = kind === "fountain" ? b : clearStreet(b);
    if (c) marks.push({ k: kind, b: kind === "fountain" ? { ...c, w: Math.min(5, c.w), d: Math.min(5, c.d) } : c });
  }
  const churches = marks.filter((m) => m.k === "church").map((m): P => [m.b.x, m.b.y]);

  // ---------- buildings
  const boxes: { b: Box; h: number; c: number; area: number; ring: P[]; id: number; t: Record<string, string> }[] = [];
  for (const e of els) {
    const t = e.tags ?? {};
    if (!t.building || t.building === "no" || used.has(e.id) || /^(roof|carport|greenhouse|ruins|construction)$/.test(t.building)) continue;
    for (const ring of rings(e)) {
      if (ring.length < 4) continue;
      const A = Math.abs(area(ring));
      const c = centroid(ring);
      if (A < 20 || Math.hypot(...c) > R + 30) continue;
      if (roadD(c, 60).d > 42 + Math.sqrt(A) / 2) continue;
      const lv = num(t["building:levels"]);
      const small = /garage|shed|hut|service/.test(t.building) || A < 34;
      const barn = /barn|farm_auxiliary|industrial|warehouse|stable|sty/.test(t.building);
      const h = Math.min(11, lv ? 1.2 + lv * 2.5 : small ? 2.5 : barn ? 4.6 : A > 420 ? 7.6 : 5 + (hash(e.id) % 5) * 0.5);
      for (const b0 of boxesOf(ring)) {
        const b = clearStreet(b0);
        if (b && b.w * b.d > 14) boxes.push({ b, h, c: barn ? 7 : small ? 6 : hash(e.id) % 6, area: A, ring, id: e.id, t });
      }
    }
  }

  // ---------- water, squares, woods
  const lines: number[][] = [];
  const waterLines: P[][] = [];
  const S = R + 70;
  for (const e of els) {
    const t = e.tags ?? {};
    if (e.type !== "way" || !/^(river|stream|canal)$/.test(t.waterway ?? "") || /yes|culvert|building_passage|flooded/.test(t.tunnel ?? "")) continue;
    const w = Math.max(1.6, Math.min(24, num(t.width) ?? (t.waterway === "river" ? 9 : t.waterway === "canal" ? 3.5 : 2.4)));
    let run: P[] = [];
    const push = () => {
      if (run.length > 1) {
        const l = thin(run, 0.8);
        waterLines.push(l);
        lines.push([Math.round(w * 10), ...delta(l)]);
      }
      run = [];
    };
    for (const p of line(e)) {
      if (Math.max(Math.abs(p[0]), Math.abs(p[1])) > S) push();
      else run.push(p);
    }
    push();
  }
  const ponds: P[][] = [];
  const woods: P[][] = [];
  const vines: P[][] = [];
  for (const e of els) {
    const t = e.tags ?? {};
    const into = t.natural === "water" ? ponds : t.natural === "wood" || t.landuse === "forest" || t.landuse === "orchard" ? woods : t.landuse === "vineyard" ? vines : null;
    if (!into || e.type === "node") continue;
    for (const r of rings(e)) {
      const c = cutSquare(r, S);
      if (c.length > 2 && Math.abs(area(c)) > 25) into.push(thin([...c, c[0]!], into === ponds ? 0.8 : 3).slice(0, -1));
    }
  }
  const scatter = (rs: P[][], step0: number, max: number, keep: number): P[] => {
    for (let step = step0; ; step *= 1.12) {
      const out: P[] = [];
      for (let i = -Math.ceil(S / step); i * step < S; i++)
        for (let j = -Math.ceil(S / step); j * step < S; j++) {
          const h = hash(i * 7919 + j * 104729 + 17);
          const p: P = [(i + ((h & 255) / 255 - 0.5) * 0.8) * step, (j + ((h >> 8) / 255 - 0.5) * 0.8) * step];
          if (Math.hypot(...p) > S || !rs.some((r) => inside(r, p))) continue;
          if (around(p, 12).some((f) => dist(f.p, p) < f.r + keep) || boxes.some((b) => dist([b.b.x, b.b.y], p) < Math.hypot(b.b.w, b.b.d) / 2 + 1) || ponds.some((r) => inside(r, p))) continue;
          out.push(p);
        }
      if (out.length <= max) return out;
    }
  };
  const trees = scatter(woods, 11, 420, 3);
  const vineP = scatter(vines, 8, 320, 2);

  // ---------- taverns
  const seen: { n: string; p: P }[] = [];
  const old = (t: Record<string, string>) => {
    const y = Number(/^~?(?:C)?(\d{4})/.exec(t.start_date ?? "")?.[1] ?? Number.NaN);
    return { year: Number.isFinite(y) && y < 2030 ? y : null, listed: !!t.heritage || /^(building|yes|monument|house)$/.test(t.historic ?? "") };
  };
  const taverns: PlaceFile["i"] = [];
  const facts: { name: string; f: Set<Fact>; p: P }[] = [];
  const dull: string[] = [];
  const inMap = tv0
    .map(({ e }) => ({ e, p: posOf(e) }))
    .filter(({ p }) => Math.hypot(...p) < R + 10 && roadD(p, 60).d < 45)
    .sort((a, b) => Math.hypot(...a.p) - Math.hypot(...b.p));
  const far = [...inMap].sort((a, b) => Math.hypot(...b.p) - Math.hypot(...a.p)).slice(0, Math.max(1, Math.floor(inMap.length / 3)));
  for (const { e, p } of inMap) {
    const t = e.tags!;
    const name = t.name!.replace(/\s+/g, " ").trim();
    if (seen.some((s) => s.n.toLowerCase() === name.toLowerCase() && dist(s.p, p) < 60)) continue;
    seen.push({ n: name, p });
    const f = new Set<Fact>();
    const house = boxes.filter((b) => inside(b.ring, p));
    const hb = house[0] ?? boxes.filter((b) => dist([b.b.x, b.b.y], p) < Math.hypot(b.b.w, b.b.d) / 2 + 6).sort((a, b) => dist([a.b.x, a.b.y], p) - dist([b.b.x, b.b.y], p))[0];
    const ht = { ...(house[0]?.t ?? {}), ...t };
    if (t.amenity === "biergarten" || t.biergarten === "yes" || t.beer_garden === "yes") f.add("garden");
    if (t.amenity === "biergarten" || /^(yes|garden|terrace|patio|sidewalk|pedestrian_zone|parklet|veranda|balcony)/.test(t.outdoor_seating ?? "")) f.add("outside");
    if (t.microbrewery === "yes" || t.craft === "brewery" || els.some((x) => x.tags?.craft === "brewery" && dist(posOf(x), p) < 45)) f.add("brewery");
    if (/^(yes|designated)$/.test(t.wheelchair ?? "")) f.add("access");
    const w = parseHours(t.opening_hours);
    if (openAt(w, 6, 12 * 60 + 30)) f.add("sunday");
    if (openAt(w, 0, 19 * 60)) f.add("monday");
    if (LOCAL.test(t.cuisine ?? "")) f.add("local");
    if (WORLD.test(t.cuisine ?? "")) f.add("world");
    const o = old(ht);
    if ((o.year !== null && o.year < 1900) || o.listed) f.add("old");
    if (ANIMAL.test(name)) f.add("animal");
    if (SKY.test(name)) f.add("sky");
    if (PLANT.test(name)) f.add("plant");
    if (waterLines.some((l) => lineD(p, l) <= 70) || ponds.some((r) => inside(r, p) || lineD(p, [...r, r[0]!]) <= 70)) f.add("water");
    if (churches.some((c) => dist(c, p) <= 110)) f.add("church");
    if (halls.some((h) => dist(h, p) <= 90) || roadD(p, 60).e?.k === "plaza") f.add("square");
    if (far.some((x) => x.e === e)) f.add("edge");
    if (!f.size) {
      // the map knows nothing but the name: a dull find, left out (the house still stands there)
      dull.push(name);
      continue;
    }
    facts.push({ name, f, p });
    const bits = FACTS.reduce((a, k, i) => a + (f.has(k) ? 1 << i : 0), 0);
    taverns.push({ n: name.length > 34 ? `${name.slice(0, 33)}…` : name, x: Math.round(p[0] * 10), z: Math.round(p[1] * 10), f: bits, ...(o.year !== null && o.year < 1900 ? { year: o.year } : {}), ...(hb ? { b: boxes.indexOf(hb) } : {}) });
  }

  const A = at;
  const nodeDm = ids.map((n): P => A.get(n)!);
  const file: PlaceFile = {
    v: 2,
    id: def.id,
    name: def.name,
    sub: def.sub,
    src: SRC,
    date: (raw.osm3s?.timestamp_osm_base ?? "").slice(0, 10),
    o: [Number((def.lat - oy / 110_950).toFixed(6)), Number((def.lon + ox / kx).toFixed(6))],
    hsrc: HSRC,
    hdate: heights?.date ?? "",
    h: heights ? [heights.n, heights.step, ...heights.dm.map((v, i) => v - (i === 0 ? 0 : i % heights.n ? heights.dm[i - 1]! : heights.dm[i - heights.n]!))] : [],
    s: names as string[],
    n: delta(nodeDm),
    e: live.map((e) => {
      const a = nodeDm[idx.get(e.a)!]!;
      return [idx.get(e.a)!, idx.get(e.b)!, Math.round(e.w * 10), KINDS.indexOf(e.k), e.s + (e.br ? 4 : 0), e.n ? names.indexOf(e.n) : -1, ...delta(e.pts.slice(1, -1), Math.round(a[0] * 10), Math.round(a[1] * 10))];
    }),
    b: boxes.flatMap(({ b, h, c }) => [Math.round(b.x * 10), Math.round(b.y * 10), Math.round(b.w * 10), Math.round(b.d * 10), Math.round((((b.a * 180) / Math.PI) % 360) + 360) % 180, Math.round(h * 10), c]),
    w: lines,
    p: ponds.map((r) => delta(r)),
    q: squares.map((r) => delta(thin([...r, r[0]!], 0.6).slice(0, -1))),
    t: delta(trees),
    y: delta(vineP),
    l: marks.map(({ k, b }) => [LANDMARKS.indexOf(k), Math.round(b.x * 10), Math.round(b.y * 10), Math.round(b.w * 10), Math.round(b.d * 10), Math.round((b.a * 180) / Math.PI)]),
    i: taverns,
  };
  const km = live.reduce((a, e) => a + lenOf(e.pts), 0) / 1000;
  const report = `${def.name}: ${taverns.length} taverns, ${live.length} streets (${km.toFixed(1)} km, ${names.length} names), ${boxes.length} boxes, ${trees.length} trees, ${vineP.length} vines, ${lines.length + ponds.length} waters, ${marks.map((m) => m.k).join(" ")}${short.map((s) => `\n    shortcut: ${s.len.toFixed(0)} m instead of ${s.round.toFixed(0)} m (${[...new Set(s.es.map((e) => e.k))].join(" + ")})`).join("")}${dull.length ? `\n    left out, no fact known: ${dull.join(", ")}` : ""}\n${facts.map((x) => `    ${x.name}: ${[...x.f].join(" ")}`).join("\n")}`;
  return { file, report };
}

if (import.meta.main) {
  const [dir, ...only] = process.argv.slice(2);
  if (!dir) throw new Error("usage: bun script/build.ts <cache folder> [place id …]");
  mkdirSync(OUT, { recursive: true });
  for (const def of PLACES.filter((p) => !only.length || only.includes(p.id))) {
    const f = join(dir, `${def.id}.json`);
    if (!existsSync(f)) {
      console.log(`${def.id}: not fetched yet`);
      continue;
    }
    const hf = join(dir, `${def.id}.heights.json`);
    if (!existsSync(hf)) console.log(`${def.id}: no heights yet (heights.ts), built flat`);
    const { file, report } = buildPlace(def, JSON.parse(readFileSync(f, "utf8")) as { elements: El[] }, existsSync(hf) ? (JSON.parse(readFileSync(hf, "utf8")) as Heights) : null);
    const json = `${JSON.stringify(file).replace(/,"(h|s|n|e|b|w|p|q|t|y|l|i)":/g, ',\n"$1":')}\n`;
    writeFileSync(join(OUT, `ws-${def.id}.json`), json);
    console.log(`${(json.length / 1024).toFixed(1)} KB  ${report}`);
  }
}
