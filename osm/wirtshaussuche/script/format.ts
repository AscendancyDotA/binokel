/**
 * Wirtshaussuche: the format of a place file, written by `script/build.ts`. All lengths are
 * whole decimetres, x = east, z = south, origin = the middle of the place's taverns; polylines are delta coded.
 *
 * The files are an extract of OpenStreetMap (a derivative database): © OpenStreetMap contributors, Open Database
 * License 1.0. The height grid comes from the state survey: Datenquelle: LGL, www.lgl-bw.de, dl-de/by-2-0, changed.
 * See LICENCE.md next to them.
 */

/** what a street looks like and how it rides */
export const KINDS = [
  "main",
  "street",
  "lane",
  "track",
  "alley",
  "plaza",
  "path", // a footpath that saves a long way round: a shortcut
  "steps", // the same as a flight of steps
] as const;
export type Kind = (typeof KINDS)[number];
/** 0 = asphalt, 1 = cobbles / paving (it bumps), 2 = gravel */
export type Surface = 0 | 1 | 2;

/** the open facts about a tavern, as bits – only what the map says or what geometry shows; a missing bit = „not noted“ */
export const FACTS = [
  "garden", // beer garden
  "outside", // seats outside
  "brewery", // brews its own beer
  "access", // step-free (wheelchair=yes)
  "sunday", // open at Sunday noon
  "monday", // open on Monday evening
  "local", // regional / German kitchen
  "world", // a kitchen from elsewhere
  "old", // a building of known age before 1900 or listed
  "animal", // an animal in the name
  "sky", // crown, sun, star, angel … in the name
  "plant", // a tree, a flower, a grape in the name
  "water", // ≤ 70 m to a stream, a river, a pond
  "church", // ≤ 110 m to a church
  "square", // ≤ 90 m to the town hall or on a pedestrian street
  "edge", // the outer third of the place's taverns
] as const;
export type Fact = (typeof FACTS)[number];

export interface PlaceFile {
  v: 2;
  id: string;
  name: string;
  sub: string;
  /** licence line of the extract and the date of the map data */
  src: string;
  date: string;
  /** latitude and longitude of the origin */
  o: [number, number];
  /** credit line of the heights and the date of the terrain model */
  hsrc: string;
  hdate: string;
  /** heights: points per side, metres between them, then row by row from north-west, decimetres above sea level, delta coded */
  h: number[];
  /** street names */
  s: string[];
  /** graph nodes: x, z, delta coded */
  n: number[];
  /** edges: from, to, width, kind, surface (+ 4 = a bridge), name index (-1 = none), then the inner points, delta coded from `from` */
  e: number[][];
  /** buildings as boxes: x, z, length, depth, angle in degrees, wall height, seven numbers each with a colour 0…7 */
  b: number[];
  /** streams and rivers: width, then points (delta coded) */
  w: number[][];
  /** ponds, lakes, river banks: rings (delta coded) */
  p: number[][];
  /** paved squares: rings (delta coded) */
  q: number[][];
  /** trees (woods and orchards), vines: x, z pairs */
  t: number[];
  y: number[];
  /** churches, castles, gates, towers, fountains: kind, x, z, length, depth, angle */
  l: number[][];
  /** taverns the map says something about; one without any fact is left out */
  i: { n: string; x: number; z: number; f: number; year?: number; b?: number }[];
}

export const LANDMARKS = ["church", "castle", "gate", "tower", "fountain", "hall"] as const;
