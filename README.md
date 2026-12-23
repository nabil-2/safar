# Safar

[Open Safar](https://nabil-2.github.io/safar/) · [Plan a trip](https://nabil-2.github.io/safar/#plan) · [Try the altitude demo](https://nabil-2.github.io/safar/about.html#height)

Safar calculates Islamic prayer times for a place or a moving traveller. The Sun’s position, horizon correction, school rules and prayer crossings are computed on the device. It runs in a mobile or desktop browser and can be installed as a progressive web app.

![Daily prayer times, location, Qibla and trip planner](docs/today.jpg)

## Plan a journey

1. Open **Trip planner**. Search by flight number and local departure date, or choose airports. For example, try SQ25 from JFK to Frankfurt, then add SQ25 from Frankfurt to Singapore on the following local day.
2. Check the route, altitude, evidence and both airport clocks. Choose **Add another leg** to connect more flights, trains, buses or road segments. The planner includes time spent between legs.
3. Choose **See prayer times**. Select a crossing to see where it occurs. Drag the altitude chart or tap the path to inspect the full local day and Qibla at any position. On phones, use **At point**.
4. Choose **Save offline**. Wait for **Offline ready**, then open the trip from **Saved trips**. Use **Download** for a separate copy before you travel.

![A two-leg forecast with prayer crossings, layover and altitude chart](docs/route.jpg)

The timeline solves for prayer boundaries while you move. The schedule at a selected position tells you the times if you stayed there all day. They answer different questions. Time zones can change along the route, so the timeline starts on one clock and lets you switch to UTC, the arrival zone or the approximate local zone.

## What stays available offline

| Feature | Availability |
| --- | --- |
| Location and prayer calculator | Coordinates, map pins, cities, airports, global terrain, Qibla and settings are stored after setup. Device location depends on the device. |
| Saved trip | Timed path, map overview, elevation, prayer crossings, settings and any downloaded driving directions stay in this browser. |
| New routes | Manual stops, modelled flights and imported GPX, KML, GeoJSON and CSV tracks work offline. Street searches, road and rail routing, detailed elevation and street tiles need internet. |
| Flight history | A local index covers 190,185 flights and 17,390 airport pairs from 16–22 December 2026 UTC. Individual tracks are cached as needed. The 46.3 MB collection is optional under **Offline access**. Online archive searches extend coverage. |

Flight observations come from [adsb.lol](https://www.adsb.lol/docs/open-data/historical), with optional searches through [adsb.aero](https://adsb.aero/api/docs). The adapted database is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See [sources, formats and coverage](docs/data.md).

A historical track can be incomplete. Safar identifies possible outliers, chooses a representative measured path, estimates timing from comparable flights and marks interpolated gaps. **Confirm the route and dates with your ticket.** An estimate does not confirm that a flight operates. Try the operating callsign, search by airports or enter times manually if a number is missing. Routes and times are planning estimates. Check local guidance for religious decisions.

## Height, calculations and schools

The first screen uses Berlin without requesting location access. Select the location to enter coordinates, adjust ground elevation, set height above ground or altitude above sea level, and choose a reference horizon. The distinction matters on plateaus. Weather, obstructions and coarse terrain can change visibility.

The default calculation is based on Harun Acaroğlu’s doctoral thesis, *The Calculation of Islamic Prayer Times According to the Four Sunnī Schools*. Safar offers Hanafi, Maliki, Shafi‘i and Hanbali defaults, independent shadow and twilight settings, regional presets, custom angles, rounding, margins, short-night and polar alternatives. The [calculation notes](docs/calculations.md) describe the implementation and comparison with all 6,222 entries of the Berlin reference table.

[Design research](docs/design.md) · [Original illustrations and prompts](docs/artwork.md) · [Night mode on a phone](docs/night.jpg)

## Download formats

- **Offline travel file** gives you a printable HTML page with the map, timeline and a local solar calculator. Open it in a browser with JavaScript to inspect positions.
- **Safar backup** saves JSON. Import it from Saved trips to restore an itinerary and recalculate it.
- **Prayer timeline** lists all crossings as CSV. **Prayer times by position** samples the full local day at a chosen interval. **Timed route** exports the path with UTC, ground, observer and horizon heights in metres.
- **Calendar** adds forward prayer starts and sunrise as UTC events. **Print** also works with a browser’s PDF option.

No account is required. Preferences and saved trips live in browser storage, which can be cleared or reclaimed. Each device or browser keeps its own data. Downloaded files contain your itinerary. Optional online searches share the requested places, times or flight details with their respective services. The hosting provider can log requests for the app and data files.

## Local development

Use Node.js 22.12 or newer and npm. The reference data are included.

```sh
npm ci
npm run dev
```

For offline testing, build the production version and open the preview on localhost. A deployment needs HTTPS. The development server deliberately leaves the service worker disabled.

```sh
npx playwright install chromium --only-shell
npm run check
npm run preview
```

The check runs unit tests, TypeScript, the production build and Playwright scenarios. The build creates the standalone travel script, bundles the worker, and hashes the offline assets. Deploy the contents of `dist/`, including `.nojekyll`, to the root of the `gh-pages` branch. Source lives on `main`.

- [Astronomy and conventions](src/astro)
- [Travel solver, route matching, forecasting and imports](src/travel)
- [Time zones, terrain and offline geography](src/geo)
- [Storage and travel file generation](src/storage)
- [Rebuild the public data](docs/data.md#rebuilding-the-data)
