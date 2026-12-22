# Lizenz der Kartendateien / Licence of the map files

> Contains information from [OpenStreetMap](https://www.openstreetmap.org), which is made available here under the
> [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
> © OpenStreetMap contributors, <https://www.openstreetmap.org/copyright>
>
> Höhen / heights: Datenquelle: LGL, [www.lgl-bw.de](https://www.lgl-bw.de), [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0),
> Digitales Geländemodell DGM1 (<https://opengeodata.lgl-bw.de>), Daten geändert / data modified

## Deutsch

Die Dateien `ws-*.json` sind umgerechnete Auszüge aus OpenStreetMap, eine abgeleitete Datenbank (Derivative Database).

- **Sie stehen unter der ODbL 1.0.** Du darfst sie benutzen, ändern und weitergeben, auch gewerblich. Nenne dabei
  OpenStreetMap als Quelle und gib geänderte Fassungen wieder unter der ODbL weiter.
- **Quelle und Datum:** Overpass API (overpass-api.de), abgerufen am 22.12.2026. Der Datenstand steht in jeder Datei
  unter `date`.
- **Was geändert wurde:** Ausschnitt von 430 m um die Mitte der Wirtshäuser, Straßen als Netz, Gebäude als Kästen,
  Angaben zu den Wirtshäusern als Ja-Merkmale, Koordinaten auf 10 cm gerundet. Das genaue Verfahren ist das Skript
  (`places.ts`, `fetch.ts`, `heights.ts`, `build.ts`, `hours.ts`, `format.ts`).
- **Höhen (`h`):** aus dem Geländemodell DGM1 des Landesamts für Geoinformation und Landentwicklung Baden-Württemberg, Stand
  unter `hdate`, auf ein Raster von 20 m gemittelt. Die Datenlizenz Deutschland, Namensnennung 2.0, erlaubt das
  Zusammenführen mit anderen Daten. Wer die Dateien weitergibt, nennt auch diese Quelle; sie steht in jeder Datei unter `hsrc`.
- Die Lizenz gilt für die Kartendateien, nicht für das Spiel und nicht für das Skript.

## English

The files `ws-*.json` are converted extracts of OpenStreetMap, a Derivative Database.

- **They are licensed under the ODbL 1.0.** You may use, change and share them, also commercially. Name OpenStreetMap as
  the source and share changed versions under the ODbL again.
- **Source and date:** Overpass API (overpass-api.de), fetched on 22 December 2026. Each file states the date of its map
  data in `date`.
- **What was changed:** cut to 430 m around the middle of the taverns, streets as a graph, buildings as boxes, facts about
  the taverns as yes-flags, coordinates rounded to 10 cm. The exact method is the script (`places.ts`, `fetch.ts`,
  `heights.ts`, `build.ts`, `hours.ts`, `format.ts`).
- **Heights (`h`):** from the terrain model DGM1 of the state survey of Baden-Württemberg (LGL), dated in `hdate`, averaged to
  a 20 m grid. The Data licence Germany, attribution 2.0, allows merging with other data. Whoever shares the files names
  this source too; it stands in each file in `hsrc`.
- The licence covers the map files, not the game and not the script.
