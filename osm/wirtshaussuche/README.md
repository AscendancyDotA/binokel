# Karten der Wirtshaussuche / Maps of the Tavern hunt

[English below](#english)

Die „Wirtshaussuche“ ist ein Minispiel im [Binokel Wirtshaus](https://github.com/AscendancyDotA/binokel): Man fährt mit dem Rad
durch echte schwäbische Orte und sucht das Wirtshaus, das zum Abend passt. Hier liegen die zwölf Ortsdateien, die das
Spiel benutzt, zum freien Weiterverwenden.

**Daten: © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), Lizenz
[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)**, abgerufen am 22.12.2026. **Höhen:** Datenquelle: LGL,
[www.lgl-bw.de](https://www.lgl-bw.de), [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0), Daten geändert. Einzelheiten:
[LICENCE.md](LICENCE.md)

- **Orte:** Bad Buchau, Bad Urach, Besigheim, Blaubeuren, Munderkingen, Neuffen, Scheer, Trochtelfingen, Uhlbach,
  Waldenbuch, Wiesensteig, Zwiefalten (`ws-<ort>.json`)
- **Aufbau einer Datei:** beschrieben in [script/format.ts](script/format.ts). Längen in Dezimetern, x nach Osten, z nach Süden.
- **Selbst bauen:** mit [Bun](https://bun.sh), in diesem Ordner. Bitte vorher in `fetch.ts` und `heights.ts` bei `AGENT`
  den eigenen Namen eintragen; jede Antwort wird aufgehoben und nur einmal abgefragt. Höhen gibt es so nur für Baden-Württemberg.

  ```
  bun script/fetch.ts zwischenspeicher
  bun script/heights.ts zwischenspeicher
  bun script/build.ts zwischenspeicher
  ```

- **Etwas stimmt nicht?** Am besten direkt in [OpenStreetMap](https://www.openstreetmap.org) verbessern, dann haben alle etwas davon.
- **Dein Wirtshaus soll nicht vorkommen?** Ein kurzer [Hinweis](https://github.com/AscendancyDotA/binokel/issues) genügt, dann
  nehmen wir es heraus.

Bewertungen gibt es hier keine, weder abgeschriebene noch eigene. Fehlt eine Angabe, heißt das nur: In der Karte steht nichts dazu.

## English

The “Tavern hunt” is a minigame in [Binokel Wirtshaus](https://github.com/AscendancyDotA/binokel): you ride a bicycle through real
Swabian towns and look for the tavern that suits the evening. These are the twelve place files the game uses, free for you
to reuse.

**Data: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), licence
[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)**, fetched on 22 December 2026. **Heights:** source LGL,
[www.lgl-bw.de](https://www.lgl-bw.de), [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0), data modified. Details:
[LICENCE.md](LICENCE.md)

- **Format of a file:** described in [script/format.ts](script/format.ts). Lengths in decimetres, x to the east, z to the south.
- **Build them yourself:** with [Bun](https://bun.sh), in this folder, using the three commands above. Please put your own name
  into `AGENT` in `fetch.ts` and `heights.ts` first; every answer is kept and asked for only once. Heights exist this way
  for Baden-Württemberg only.
- **Something is wrong?** Best fix it in [OpenStreetMap](https://www.openstreetmap.org) itself, so that everybody gains.
- **Your tavern should not be in here?** A short [note](https://github.com/AscendancyDotA/binokel/issues) is enough and we take it out.

There are no ratings here, neither copied nor our own. A missing fact only means that the map says nothing about it.
