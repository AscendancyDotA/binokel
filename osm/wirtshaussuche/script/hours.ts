/**
 * Wirtshaussuche: a small reader for the opening_hours texts of OpenStreetMap – only the common shapes
 * („Tu-Sa 11:30-14:00,17:30-23:00; Su,PH 11:30-15:00; Mo off“). Everything it does not understand (months, week
 * numbers, comments, „sunset“ …) makes the whole answer `null` = unknown, never a guess. Own code, no library
 * (opening_hours.js is LGPL and far bigger than the two questions we ask).
 */
const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
type Span = [number, number];
/** minutes since midnight per weekday (0 = Monday); an end after midnight is > 1440 */
export type Week = Span[][];

const DAY = "(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)";
const DAY_SEL = new RegExp(`^(${DAY}(?:-${DAY})?(?:\\s*,\\s*${DAY}(?:-${DAY})?)*)\\s*`);
const TIME = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\+?$/;
const OPEN_END = /^(\d{1,2}):(\d{2})\+$/;

function days(sel: string): number[] {
  const out: number[] = [];
  for (const part of sel.split(",").map((x) => x.trim())) {
    const [a, b] = part.split("-");
    if (a === "PH") continue;
    const i = DAYS.indexOf(a!);
    if (!b) out.push(i);
    else {
      const k = DAYS.indexOf(b);
      if (k < 0) continue;
      for (let d = i; ; d = (d + 1) % 7) {
        out.push(d);
        if (d === k) break;
      }
    }
  }
  return out;
}

export function parseHours(text: string | undefined): Week | null {
  if (!text) return null;
  const src = text.trim();
  if (src === "24/7") return DAYS.map(() => [[0, 1440]] as Span[]);
  if (/"|\|\||[A-Z][a-z]{2}\b|week|easter|sun(?:rise|set)|\[/.test(src.replace(/\b(?:off|closed|open)\b/g, ""))) return null;
  const week: Week = DAYS.map(() => []);
  for (const rule of src.split(";").map((x) => x.trim()).filter(Boolean)) {
    // „Tu-Fr 12:00-14:00, Tu-Sa 18:00-22:00“: a comma before a day that follows a time starts an ADDITIONAL rule
    const parts = rule.split(new RegExp(`(?<=[\\d+]|off|closed)\\s*,\\s*(?=${DAY})`));
    let first = true;
    for (const part of parts) {
      const m = DAY_SEL.exec(part);
      const ds = m ? days(m[1]!) : [0, 1, 2, 3, 4, 5, 6];
      const rest = (m ? part.slice(m[0].length) : part).trim();
      const spans: Span[] = [];
      if (rest === "off" || rest === "closed") {
        for (const d of ds) week[d] = [];
        first = false;
        continue;
      }
      if (!rest) return null;
      for (const t of rest.split(",").map((x) => x.trim())) {
        const r = TIME.exec(t);
        const o = OPEN_END.exec(t);
        if (r) {
          const a = +r[1]! * 60 + +r[2]!;
          let b = +r[3]! * 60 + +r[4]!;
          if (b <= a) b += 1440;
          spans.push([a, b]);
        } else if (o) spans.push([+o[1]! * 60 + +o[2]!, 1440]);
        else return null;
      }
      // a later „;“ rule replaces what an earlier one said about its days
      for (const d of ds) week[d] = first ? [...spans] : [...week[d]!, ...spans];
      first = false;
    }
  }
  return week;
}

/** open at that weekday (0 = Monday) and minute? null = unknown */
export function openAt(w: Week | null, day: number, min: number): boolean | null {
  if (!w) return null;
  if (w[day]!.some(([a, b]) => min >= a && min < b)) return true;
  return w[(day + 6) % 7]!.some(([a, b]) => min + 1440 >= a && min + 1440 < b);
}
