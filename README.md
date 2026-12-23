# Safar

[Open Safar](https://nabil-2.github.io/safar/) · [Plan a trip](https://nabil-2.github.io/safar/#plan) · [Try the altitude demo](https://nabil-2.github.io/safar/about.html#height) · [Open a sample trip](https://nabil-2.github.io/safar/examples/sq25.html) · [One-page PDF](https://nabil-2.github.io/safar/art/jfk-fra-sin.pdf)

Safar calculates Islamic prayer times for a place or a moving traveller. The Sun’s position, horizon correction, school rules and prayer crossings are computed on the device. It runs on Android, iPhone, iPad and the web.

## Get the app

[Download for phones and tablets](https://nabil-2.github.io/safar/download.html) · [Installation and builds](docs/mobile.md) · [Release files and checksums](https://github.com/nabil-2/safar/releases/latest)

- **Android 8 or later** — [Signed APK](https://github.com/nabil-2/safar/releases/download/v1.0.1/Safar-1.0.1.apk) for phones and tablets. Keep Android System WebView up to date.
- **iOS and iPadOS 16.4 or later** — [Device IPA](https://github.com/nabil-2/safar/releases/download/v1.0.1/Safar-1.0.1.ipa). The file is unsigned. [Personal signing](docs/mobile.md#iphone-and-ipad) is required to install it.
- **Web** — [Open Safar](https://nabil-2.github.io/safar/), wait for **Offline ready** and install it from your browser. On iPhone and iPad, use Safari’s **Share → Add to Home Screen**.

Both device packages include the offline maps, terrain, cities, airports and flight archives. Open the bell to set local prayer reminders for your selected place or a saved journey. The browser has separate storage. Move trips between installations with **Safar backup** and **Saved trips → Import backup**.

![Daily prayer times, location, Qibla and trip planner](docs/today.jpg)

## Plan a journey

The [sample travel file](https://nabil-2.github.io/safar/about.html#sample) follows an estimated SQ25 from New York via Frankfurt to Singapore. Explore the two Fajr crossings or download the file to use without internet. Import the sample JSON in **Saved trips** to adjust the itinerary or recalculate with your own settings.

1. Open **Trip planner**. Choose **Flight number**, **Airports** or **Multi-city**. For a connecting trip, choose Multi-city and **Try SQ25 via FRA**. The second sector departs Frankfurt on the next local day.
2. Check the route, altitude, evidence and both airport clocks. Choose **Add another leg** to connect more flights, trains, buses or road segments. The planner includes time spent between legs.
3. Choose **See prayer times**. Select a crossing to see where it occurs. Drag the altitude chart or tap the path to inspect the full local day and Qibla at any position. On phones, use **At point**. The Qibla card also gives the turn from the estimated course along the route.
4. Choose **Save offline**. In the browser, wait for **Offline ready**. Open the trip from **Saved trips** and use **Download** or **Export** for a separate copy before you travel.
5. If your departure or arrival changes, choose **Adjust times**. You can shift one leg or keep the same layovers by shifting later legs too. Safar recalculates offline. Select **Update trip** to save the change.

![A two-leg forecast with prayer crossings, layover and altitude chart](docs/route.jpg)

The timeline solves for prayer boundaries while you move. The schedule at a selected position tells you the times if you stayed there all day. They answer different questions. Time zones can change along the route, so the timeline starts on one clock and lets you switch to UTC, the arrival zone or the approximate local zone.

Use **Next on route** to jump to the next main crossing from the selected position. **Before & after the trip** gives the last prayer start at the origin and the next one at the destination, each on its local clock. It opens automatically on short trips with no prayer starts. Both features work in the offline travel file.

During the trip, **Following now** uses the device clock to follow the plan. **Find nearest point on route** requests one device location and selects the nearest planned position, showing how far it is from that fix. This keeps the planned time and altitude at that point. The course is estimated from successive positions and can differ from the direction the vehicle or your seat faces. For an independent calculation at your actual location, use the location button on **Today**.

## What stays available offline

| Feature | Availability |
| --- | --- |
| Location and prayer calculator | Coordinates, map pins, cities, airports, global terrain, Qibla and settings are bundled in the installed apps and cached after setup on the web. Device location depends on the device. |
| Saved trip | Timed path, map overview, elevation, prayer crossings, settings and any downloaded driving directions stay in this installation. |
| New routes | Manual stops, modelled flights and imported GPX, KML, GeoJSON and CSV tracks work offline. Street searches, road and rail routing, detailed elevation and street tiles need internet. |
| Flight tracks | A local index covers 417,660 trajectories and 24,692 directional airport pairs from 13–19 July and 16–22 December 2026 UTC. The installed apps include the full 104.1 MB collection. The browser caches individual files as needed and offers the whole collection in **Offline access**. |
| Historical times | A 74.3 MB collection adds 21,349,996 historical departures and durations from January 2024 to September 2026. It is included in the installed apps. A browser search downloads one small timing file per callsign unless the archive is already cached. The app also includes undated route hints. |

Flight observations come from [adsb.lol](https://www.adsb.lol/docs/open-data/historical) and [MrAirspace](https://github.com/MrAirspace/aircraft-flight-schedules), with optional searches through [adsb.aero](https://adsb.aero/api/docs). The adapted databases are available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See [sources, formats and coverage](docs/data.md).

A historical track can be incomplete. Safar identifies possible outliers, chooses a representative measured path, estimates timing from comparable flights and marks interpolated gaps. **Confirm the route and dates with your ticket.** An estimate does not confirm that a flight operates. Try the operating callsign, search by airports or enter times manually if a number is missing. A [comparison with held-out flights](docs/forecasts.md) shows why supplying your own times matters. Check local guidance for religious decisions.

On an estimate with more than one suitable flight day, choose **Compare paths**. Highlight a different historical flight to see its track and calculated times with your departure and arrival held fixed. The [example from New York to Frankfurt](docs/comparison.jpg) shows why the time can vary even when you know both airport clocks. This comparison works offline, including in the travel file. You can also download the individual results as CSV.

Some flights use a different code over the radio. If you have an airport match but no usable track, **Compare flights** lists other callsigns on the same pair, prioritizing the same airline. Pick a representative path and edit the times. Safar keeps the number from your ticket and identifies the service behind the estimate. You can also use this option when filling in a missing Multi-city leg.

## Height, calculations and schools

The first screen uses Berlin without requesting location access. Select the location to enter coordinates, adjust ground elevation, set height above ground or altitude above sea level, and choose a reference horizon. The distinction matters on plateaus. Weather, obstructions and coarse terrain can change visibility.

The default calculation is based on Harun Acaroğlu’s doctoral thesis, *The Calculation of Islamic Prayer Times According to the Four Sunnī Schools*. Safar offers Hanafi, Maliki, Shafi‘i and Hanbali defaults, independent shadow and twilight settings, regional presets, custom angles, rounding, margins, short-night and polar alternatives. The [calculation notes](docs/calculations.md) describe the implementation and comparison with all 6,222 entries of the Berlin reference table.

[Design research](docs/design.md) · [Original illustrations and prompts](docs/artwork.md) · [Night mode on a phone](docs/night.jpg)

## Download formats

- **Offline travel file** gives you a printable HTML page with the map, timeline and a local solar calculator. Open it in a browser with JavaScript. Select a prayer, tap the track or move the slider to inspect a position. Arrow keys move one minute and Page Up or Down moves 15 minutes.
- **Safar backup** saves JSON. Import it from Saved trips to restore an itinerary and recalculate it.
- **Prayer timeline** lists all crossings as CSV. **Prayer times by position** samples the full local day at a chosen interval. **Timed route** exports the path with UTC, ground, observer and horizon heights in metres.
- **Calendar** adds forward prayer starts and sunrise as UTC events. **Print or save PDF** puts the entire route on a light map, with the selected clock and local times side by side. With local times selected, the second clock shows UTC. The printout includes altitude and Qibla for each stop and crossing. Select **Show all crossings** for the extended table, or enable **Print driving directions** to add road steps.
- **Map with prayer markers** exports a GPX track with timed stops, observer elevation and prayer waypoints. Open it in a compatible mapping app. Safar retains ground height, horizon and gap flags when importing its own GPX. Use the JSON backup to keep separate legs, calculation settings and alternative flight paths.

On a road journey, **At point** includes the planned driving step and **Trip details** lists every turn. Tap a step to inspect its location. The offline travel file includes the directions, too. They follow your planned time and path. Check signs and current conditions.

No Safar account is required. The installed apps keep saved trips in private files. Browser storage can be cleared or reclaimed. Each installation keeps its own data. Downloaded files contain your itinerary. Optional online searches share the requested places, times or flight details with their respective services. The hosting provider can log requests for the app and data files.

## Local development

Use Node.js 24 or newer and npm. The reference data are included. See [the device build instructions](docs/mobile.md#building-the-apps) for the Android SDK and Xcode projects.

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

The build also runs [the sample trip generator](tools/build-example.ts) offline against the local flight archives. It produces the HTML, JSON and GPX examples. The sample image is the offline map rendered when exporting this trip in Safar. If the chosen paths or crossing positions change, refresh `public/art/jfk-fra-sin.png` from the exported file and check the new map markers. The [example PDF](public/art/jfk-fra-sin.pdf) is a printout of the sample backup with the default departure clock on A4 paper.

Run `npm run check:data` to validate all local flight files. Use `npm run check:forecast` and `npm run check:paths` to reproduce the backtests. The longer `npm run check:ranges` tests the multi-path comparisons in both seasons. The [annual comparison](docs/calculations.md#reproducing-the-berlin-check) uses your own copy of the dissertation.

- [Astronomy and conventions](src/astro)
- [Travel solver, route matching, forecasting and imports](src/travel)
- [Time zones, terrain and offline geography](src/geo)
- [Storage and travel file generation](src/storage)
- [Rebuild the public data](docs/data.md#rebuilding-the-data)
