/**
 * Wirtshaussuche, step 1: one Overpass request per place, politely: one at a time, a pause between them,
 * a named user agent, exponential backoff on 429 / 5xx – and never twice: an answer that lies in the cache folder is
 * not asked for again.
 *
 *   bun script/fetch.ts <cache folder> [place id …]
 *
 * Data © OpenStreetMap contributors, Open Database License 1.0 (https://www.openstreetmap.org/copyright).
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PLACES, type PlaceDef } from "./places";

const ENDPOINT = "https://overpass-api.de/api/interpreter";
/** who is asking: put your own name here when you run it for your own places */
const AGENT = "binokel-wirtshaus-prototype/0.1 (hobby game, one-off extract of 12 villages, results cached)";
export const FETCH_R = 650;

export const query = (p: PlaceDef) => {
  const a = `(around:${FETCH_R},${p.lat},${p.lon})`;
  return `[out:json][timeout:90][maxsize:134217728];
(
  way${a}[highway];
  way${a}[building];
  relation${a}[building];
  way${a}[waterway~"^(river|stream|canal)$"];
  way${a}[natural~"^(water|wood)$"];
  relation${a}[natural~"^(water|wood)$"];
  way${a}[landuse~"^(forest|vineyard|orchard)$"];
  relation${a}[landuse="forest"];
  nwr${a}[amenity~"^(restaurant|pub|biergarten|fountain|place_of_worship|townhall)$"];
  nwr${a}[microbrewery=yes];
  nwr${a}[craft=brewery];
  nwr${a}[historic~"^(castle|city_gate|tower|monastery)$"];
  nwr${a}[man_made=tower];
);
out body geom;`;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function ask(q: string): Promise<string> {
  let wait = 20_000;
  for (let i = 0; i < 8; i++) {
    let status = "";
    try {
      const r = await fetch(ENDPOINT, { method: "POST", headers: { "user-agent": AGENT, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ data: q }).toString() });
      status = String(r.status);
      const t = await r.text();
      if (r.ok && t.trimStart().startsWith("{")) return t;
    } catch (e) {
      status = String(e);
    }
    console.log(`  ${status} – wait ${wait / 1000} s`);
    await sleep(wait);
    wait = Math.min(120_000, wait * 2);
  }
  throw new Error("Overpass is busy – try again later");
}

if (import.meta.main) {
  const [dir, ...only] = process.argv.slice(2);
  if (!dir) throw new Error("usage: bun script/fetch.ts <cache folder> [place id …]");
  mkdirSync(dir, { recursive: true });
  for (const p of PLACES.filter((x) => !only.length || only.includes(x.id))) {
    const f = join(dir, `${p.id}.json`);
    if (existsSync(f)) {
      console.log(`${p.id}: cached`);
      continue;
    }
    const t = await ask(query(p));
    writeFileSync(f, t);
    console.log(`${p.id}: ${Math.round(t.length / 1024)} KB, ${(JSON.parse(t) as { elements: unknown[] }).elements.length} elements`);
    await sleep(12_000);
  }
}
