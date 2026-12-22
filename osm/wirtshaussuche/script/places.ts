/**
 * Wirtshaussuche: the twelve places of the prototype. Swabian villages and small towns with at least
 * three taverns within about 700 m (counted with one Overpass query on 22.12.2026). `lat/lon` = the OSM place node.
 */
export interface PlaceDef {
  id: string;
  name: string;
  /** the second line of the place's sign */
  sub: string;
  lat: number;
  lon: number;
}

export const PLACES: PlaceDef[] = [
  { id: "wiesensteig", name: "Wiesensteig", sub: "Landkreis Göppingen", lat: 48.5621, lon: 9.6264 },
  { id: "zwiefalten", name: "Zwiefalten", sub: "Landkreis Reutlingen", lat: 48.2332, lon: 9.4615 },
  { id: "badbuchau", name: "Bad Buchau", sub: "Landkreis Biberach", lat: 48.0656, lon: 9.6098 },
  { id: "trochtelfingen", name: "Trochtelfingen", sub: "Landkreis Reutlingen", lat: 48.3078, lon: 9.2448 },
  { id: "neuffen", name: "Neuffen", sub: "Landkreis Esslingen", lat: 48.5546, lon: 9.3765 },
  { id: "uhlbach", name: "Uhlbach", sub: "Stadt Stuttgart", lat: 48.7758, lon: 9.2802 },
  { id: "munderkingen", name: "Munderkingen", sub: "Alb-Donau-Kreis", lat: 48.2358, lon: 9.6442 },
  { id: "badurach", name: "Bad Urach", sub: "Landkreis Reutlingen", lat: 48.4938, lon: 9.3979 },
  { id: "scheer", name: "Scheer", sub: "Landkreis Sigmaringen", lat: 48.0732, lon: 9.2965 },
  { id: "waldenbuch", name: "Waldenbuch", sub: "Landkreis Böblingen", lat: 48.6374, lon: 9.1312 },
  { id: "blaubeuren", name: "Blaubeuren", sub: "Alb-Donau-Kreis", lat: 48.4121, lon: 9.7847 },
  { id: "besigheim", name: "Besigheim", sub: "Landkreis Ludwigsburg", lat: 48.9996, lon: 9.1418 },
];

/** Taverns taken out on request, by their name in the map: `{ place: "scheer", name: "…" }`, then run build.ts again. */
export const LEFT_OUT: { place: string; name: string }[] = [];
