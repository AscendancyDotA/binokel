/**
 * Wirtshaussuche: the lie of the land. Reads the open terrain model DGM1 of the state survey of
 * Baden-Württemberg (LGL) and keeps one coarse grid per place: a height every 20 m, 1 km x 1 km around the middle of the
 * taverns. build.ts puts it into the place file. The tiles (2 km x 2 km, about 15 MB each) are fetched one at a time with a
 * pause, each once, and thrown away again: what stays in the cache folder is the small grid.
 *
 *   bun script/heights.ts <cache folder> [place id …]      (after fetch.ts)
 *
 * Datenquelle: LGL, www.lgl-bw.de, dl-de/by-2-0 (www.govdata.de/dl-de/by-2-0). Daten geändert: averaged to a 20 m grid.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { originOf } from "./build";
import { PLACES } from "./places";

/** who is asking: put your own name here when you run it for your own places */
const AGENT = "binokel-wirtshaus-prototype/0.2 (hobby game, one-off height grid of 12 villages, results cached)";
const TILE = (e: number, n: number) => `https://opengeodata.lgl-bw.de/data/dgm/dgm1_32_${e}_${n}_2_bw.zip`;
export const GRID = { n: 51, step: 20 };

/** ETRS89 longitude / latitude → UTM zone 32 (Krüger series, good to a millimetre) */
export function utm32(lat: number, lon: number): [number, number] {
  const a = 6378137;
  const f = 1 / 298.257222101;
  const n = f / (2 - f);
  const la = (lat * Math.PI) / 180;
  const lo = ((lon - 9) * Math.PI) / 180;
  const q = (2 * Math.sqrt(n)) / (1 + n);
  const t = Math.sinh(Math.atanh(Math.sin(la)) - q * Math.atanh(q * Math.sin(la)));
  const xi = Math.atan2(t, Math.cos(lo));
  const eta = Math.asinh(Math.sin(lo) / Math.hypot(t, Math.cos(lo)));
  const A = (a / (1 + n)) * (1 + (n * n) / 4 + n ** 4 / 64);
  const al = [n / 2 - (2 * n * n) / 3 + (5 * n ** 3) / 16, (13 * n * n) / 48 - (3 * n ** 3) / 5, (61 * n ** 3) / 240];
  let e = eta;
  let k = xi;
  al.forEach((c, i) => {
    e += c * Math.cos(2 * (i + 1) * xi) * Math.sinh(2 * (i + 1) * eta);
    k += c * Math.sin(2 * (i + 1) * xi) * Math.cosh(2 * (i + 1) * eta);
  });
  return [500_000 + 0.9996 * A * e, 0.9996 * A * k];
}

/** the files of a zip archive that end in .xyz */
function* unzip(z: Buffer): Generator<Buffer> {
  let end = z.length - 22;
  while (end >= 0 && z.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error("no zip archive");
  let at = z.readUInt32LE(end + 16);
  for (let i = z.readUInt16LE(end + 10); i > 0; i--) {
    const how = z.readUInt16LE(at + 10);
    const size = z.readUInt32LE(at + 20);
    const nl = z.readUInt16LE(at + 28);
    const name = z.toString("latin1", at + 46, at + 46 + nl);
    const head = z.readUInt32LE(at + 42);
    at += 46 + nl + z.readUInt16LE(at + 30) + z.readUInt16LE(at + 32);
    if (!/\.xyz$/i.test(name)) continue;
    const from = head + 30 + z.readUInt16LE(head + 26) + z.readUInt16LE(head + 28);
    const raw = z.subarray(from, from + size);
    yield how === 0 ? raw : inflateRawSync(raw, { maxOutputLength: 600_000_000 });
  }
}

/** one tile as a 2000 x 2000 raster, row = metres north of its corner */
function raster(zip: Buffer, e0: number, n0: number): Float32Array {
  const out = new Float32Array(4_000_000).fill(Number.NaN);
  for (const t of unzip(zip)) {
    let i = 0;
    const num = () => {
      while (i < t.length && t[i]! <= 32) i++;
      let v = 0;
      let scale = 0;
      let minus = false;
      for (; i < t.length && t[i]! > 32; i++) {
        const c = t[i]!;
        if (c === 45) minus = true;
        else if (c === 46) scale = 1;
        else {
          v = v * 10 + (c - 48);
          scale *= 10;
        }
      }
      return (minus ? -v : v) / (scale || 1);
    };
    while (i < t.length) {
      const e = num();
      const n = num();
      const h = num();
      const c = Math.floor(e - e0);
      const r = Math.floor(n - n0);
      if (c >= 0 && c < 2000 && r >= 0 && r < 2000 && h > 50) out[r * 2000 + c] = h;
    }
  }
  return out;
}

if (import.meta.main) {
  const [dir, ...only] = process.argv.slice(2);
  if (!dir) throw new Error("usage: bun script/heights.ts <cache folder> [place id …]");
  let asked = 0;
  for (const def of PLACES.filter((x) => !only.length || only.includes(x.id))) {
    const f = join(dir, `${def.id}.heights.json`);
    if (existsSync(f)) {
      console.log(`${def.id}: cached`);
      continue;
    }
    const o = originOf(def, JSON.parse(readFileSync(join(dir, `${def.id}.json`), "utf8")));
    const kx = 111_320 * Math.cos((def.lat * Math.PI) / 180);
    const half = ((GRID.n - 1) / 2) * GRID.step;
    const pts: [number, number][] = [];
    for (let j = 0; j < GRID.n; j++) for (let i = 0; i < GRID.n; i++) pts.push(utm32(o.lat - (j * GRID.step - half) / 110_950, o.lon + (i * GRID.step - half) / kx));
    // tiles start at an odd kilometre in the east and an even one in the north
    const tileOf = (e: number, n: number): [number, number] => [Math.floor((e / 1000 - 1) / 2) * 2 + 1, Math.floor(n / 2000) * 2];
    const need = new Map<string, [number, number]>();
    for (const [e, n] of pts) for (const d of [-8, 8]) for (const k of [-8, 8]) need.set(tileOf(e + d, n + k).join("_"), tileOf(e + d, n + k));
    const sum = new Float64Array(pts.length);
    const cnt = new Uint32Array(pts.length);
    let date = "";
    for (const [te, tn] of need.values()) {
      if (asked++) await new Promise((r) => setTimeout(r, 4000));
      const r = await fetch(TILE(te, tn), { headers: { "user-agent": AGENT } });
      if (!r.ok) throw new Error(`${TILE(te, tn)}: ${r.status}`);
      date = new Date(r.headers.get("last-modified") ?? Date.now()).toISOString().slice(0, 10);
      const zip = Buffer.from(await r.arrayBuffer());
      const h = raster(zip, te * 1000, tn * 1000);
      // each grid point is the mean of the 1 m heights within 7 m
      pts.forEach(([e, n], q) => {
        for (let dy = -7; dy <= 7; dy++)
          for (let dx = -7; dx <= 7; dx++) {
            if (dx * dx + dy * dy > 49) continue;
            const c = Math.floor(e + dx - te * 1000);
            const s = Math.floor(n + dy - tn * 1000);
            const v = c >= 0 && c < 2000 && s >= 0 && s < 2000 ? h[s * 2000 + c]! : Number.NaN;
            if (v === v) {
              sum[q]! += v;
              cnt[q]!++;
            }
          }
      });
      console.log(`  ${te}_${tn}: ${(zip.length / 1e6).toFixed(1)} MB`);
    }
    const holes = [...cnt].filter((c) => !c).length;
    if (holes) throw new Error(`${def.id}: ${holes} grid points without a height`);
    const dm = [...sum].map((s, i) => Math.round((s / cnt[i]!) * 10));
    writeFileSync(f, JSON.stringify({ date, n: GRID.n, step: GRID.step, dm }));
    console.log(`${def.id}: ${need.size} tiles, ${Math.min(...dm) / 10} to ${Math.max(...dm) / 10} m`);
  }
}
