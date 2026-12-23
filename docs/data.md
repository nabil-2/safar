# Data, credit and offline coverage

Safar can calculate at coordinates without contacting a prayer service. The reference data in a build come from the following sources. The database licenses apply independently of any software license.

## Aircraft tracks

The distributed **Safar flight databases** in [flights](../public/data/flights), [times](../public/data/times) and [services.bin](../public/data/services.bin) derive from [adsb.lol](https://www.adsb.lol/docs/open-data/historical) and the [MrAirspace flight schedules](https://github.com/MrAirspace/aircraft-flight-schedules) compiled from those observations. Credit goes to the receiver volunteers and the projects operating these archives. The source and adapted flight databases are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [Download the public repository ZIP](https://github.com/nabil-2/safar/archive/refs/heads/main.zip) or clone the repository for the complete adapted databases and processing code.

- The samples come from the [globe_history_2026](https://github.com/adsblol/globe_history_2026/releases) prod-0 releases for **13–19 July and 16–22 December 2026 UTC**. The combined set holds **417,660** timed trajectories covering **24,692** directional airport pairs. Coverage varies by place and operator, especially across oceans, at the edge of each week and near UTC midnight. A service may have no matched track.
- The [extractor](../tools/archive.py) separates airborne legs using readsb flags and ground observations, filters for airline callsigns, transport aircraft and plausible airport endpoints, removes bad fixes and reduces point density. The July extractor recovered 17,345 flights split across separate recordings, including overnight services. It uses a temporary per-run key to group consecutive airborne fragments, checks matching callsigns, time and speed, then discards the key. Neither database contains aircraft registrations or transponder addresses.
- There are separate [December](../public/data/flights/index.bin) and [July](../public/data/flights/07/index.bin) indexes. Each gzip-compressed binary index starts with the ASCII signature `SFR1` followed by 22-byte records. The eight-byte callsign is padded with zero bytes, followed by two three-byte airport codes for origin and destination. The last eight bytes hold UTC seconds and duration in seconds as two unsigned big-endian integers. Row i is in file floor(i/512) at offset i modulo 512 in its own directory. The path files use gzip-compressed JSON. Each path is an array of repeated deltas for seconds, latitude and longitude in thousandths of a degree, and metres. Seconds are relative to the index timestamp initially. Negative time deltas flag gaps and their absolute values are elapsed time. The [decoder](../src/travel/archive.ts) loads only the matching files during a normal search.
- Optional searches against [adsb.aero](https://adsb.aero/api/docs) use a separate index of adsb.lol data. The provider publishes its [current date range](https://adsb.aero/api/v1/data-range). A request searches for a callsign or endpoints in a seven-day window. Safar excludes longer callsigns from prefix searches, considers zero-padding and checks each return. It can join compatible airborne fragments in one response if the aircraft and service match and the elapsed motion is plausible. That grouping information is discarded. Where supplied, pressure corrections and height above ground are read as step series within each coverage segment.
- Positions, altitude and inferred airport matches are estimates. Winds, route changes, pressure errors and incomplete coverage all matter. [Forecast details and backtests](forecasts.md) explain outlier rejection, interpolation, matching, retiming and the comparison with withheld recordings.

## Historical timing records and airport hints

The [timing collection](../public/data/times) uses eleven [quarterly releases](https://github.com/MrAirspace/aircraft-flight-schedules/releases) from January 2024 through September 2026. **21,349,996 observations** cover **226,013 normalized callsigns** and **56,285 ordered airport pairs**. These observations contain departure minutes and durations only. They are separate from the position and altitude data. The two collections can describe the same flight.

The [importer](../tools/schedules.py) keeps supported transport aircraft and callsigns, requires unique airport matches, filters average speed and duration, and removes overlapping reports. For 2025 and 2026 the positions must be within 9 km of the matched airports with plausible endpoint heights. The 2024 files lack those coordinates, so the pair must also appear in the source’s callsign route validation. The filters intentionally exclude some flights, including legitimate incomplete observations.

- Each of 512 gzip-compressed JSON files holds rows of callsign, origin, destination and alternating departure-minute deltas and durations in minutes. The first delta is relative to 00:00 UTC on 1 January 2024. Starting from zero, multiply the bucket number by 31, add each successive ASCII code of the normalized callsign, and reduce modulo 512. The [lookup code](../src/travel/services.ts) converts each departure instant to the origin’s local calendar before comparing dates.
- The compressed service directory holds **816,455 callsign and route combinations**. Each record uses 16 bytes, with an eight-byte ASCII callsign padded with zero bytes, two three-byte airport codes, and a two-byte unsigned big-endian observation count. The directory includes combinations with at least three observations. Another **451,361** undated combinations have count zero, derived from [Virtual Radar Server standing data](https://github.com/vradarserver/standing-data/tree/a914e9a64f4881777fecaaa0e14657683ac0f255) under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Those entries only suggest airports. A route hint does not establish a time or that the service still flies.

The route search uses [OurAirports](https://ourairports.com/data/) public-domain data and [Ben Tomlin's iata-utils](https://github.com/benct/iata-utils) code and time-zone mappings ([MIT notice](iata-utils-LICENSE.txt)), supplemented by [Aviation Shop](https://github.com/AviationShop/airline-codes) major airline codes under CC0.

## Places, terrain and maps

- The city index is an adapted subset of [GeoNames cities15000](https://download.geonames.org/export/dump/), distributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Names, coordinates, elevation or DEM fields and time zones are retained. The [timezone lookup](https://github.com/photostructure/tz-lookup) is approximate, particularly near borders and at sea. Civil times depend on the time-zone data in the device.
- The offline map uses [Natural Earth](https://www.naturalearthdata.com/) public-domain 1:50m data packaged as [world-atlas](https://github.com/topojson/world-atlas) 2.0.2 ([notice](world-atlas-LICENSE.txt)). It adds [Natural Earth lakes and rivers](https://www.naturalearthdata.com/downloads/50m-physical-vectors/), elevation shading derived from the bundled relief grid, and local city labels to give geographic context to saved routes. Street detail requires connectivity.
- For a position or route reaching 80° north or south, the app and travel file switch to an azimuthal equidistant map centred on the nearer pole. Distances from that pole are proportional. Other distances and shapes can be distorted, especially far from that hemisphere. Street tiles use Web Mercator and are unavailable on the polar map. Map selections are converted back to latitude and longitude before looking up terrain and calculating prayers.
- The fallback elevation grid is adapted from NOAA National Centers for Environmental Information (2022), [ETOPO 2022 15 Arc-Second Global Relief Model](https://doi.org/10.25921/fd45-gt74), 60 arc-second ice surface product, accessed December 2026. Safar averages 3 × 3 cells after setting negative bathymetry to sea level and encodes square roots of heights. This is roughly 5.6 km per cell at the equator. Low-lying land, isolated peaks and valleys need manual or higher-resolution input. Horizon estimates sample concentric rings within 3.83 km times the square root of local height in metres. The approximation may miss intervening relief.
- Optional terrain requests use [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/), accessed December 2026. See the [provider notices](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) below.
- Online road geometry and itinerary instructions use [FOSSGIS OSRM](https://routing.openstreetmap.de/about.html). Search for street addresses uses [Photon by Komoot](https://github.com/komoot/photon). Street tiles, geocoding and road results are based on data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. [Fix the map](https://www.openstreetmap.org/fixthemap). These public services are for modest use. Road requests are rate limited. Street tiles are requested for visible maps only and excluded from the offline packages under the [tile policy](https://operations.osmfoundation.org/policies/tiles/). A bus uses the driving profile, with an editable journey time. The optional [BRouter](https://brouter.de/) rail profile follows OpenStreetMap tracks. It does not have any knowledge of scheduled train services. Its preview assumes 135 km/h and uses the arrival and departure the traveller selects. Manual routes follow user stops or a track. The itinerary is a planning aid. Follow current road signs and operator guidance.
- Map and route data are estimates. No terrain, prayer or flight result should be used for aircraft navigation.

## Taking the route to another map

The [GPX export](../src/travel/gpx.ts) uses the [GPX 1.1 schema](https://www.topografix.com/GPX/1/1/) with WGS84 positions, elevations in metres and UTC timestamps. Waypoint names carry displayed times. Each waypoint's position and timestamp correspond to the underlying instant before display rounding. Reverse crossings and calculation rule changes are explicitly named. In the track, successive segments share a boundary instant only once. The XML extensions `safar:ground`, `safar:horizon` and `safar:gap` preserve terrain height, horizon height and the incoming segment's interpolation flag for Safar. Other mapping apps can ignore these fields.

The interactive map and downloaded travel file use [OSRM manoeuvres](https://project-osrm.org/docs/v5.24.0/api/#stepmaneuver) for driving steps. Safar matches their coordinates to route vertices in order when available, otherwise using the step durations. The planned clock moves with the supplied trip duration.

## Rebuilding the data

Run from the root with a private scratch directory outside the repository. Normal app builds already include the data and require none of these downloads. The Python tools use Python 3.9 or later, NumPy, Pillow, SciPy, orjson and DuckDB. Upstream indexes can change. Rebuilding the original aviation datasets is a large operation. The original release files for tracks total about 52 GB and the timing inputs total about 7.4 GB. The helper uses curl, processes split files one at a time, verifies sizes and any published checksums, and removes its temporary files. Use the existing airport and airline tables to recreate the flight files in this release.

```bash
export SCRATCH="$(mktemp -d)"
python -m pip install numpy pillow scipy orjson duckdb==1.4.5
python tools/rebuild-flights.py tracks "$SCRATCH"
python tools/rebuild-flights.py times "$SCRATCH"
npm run check:data
```

[Flight input manifest](../tools/flight-inputs.json) · [Download and extraction helper](../tools/rebuild-flights.py) · [Data verification](../tools/check-data.ts)

To update the base tables, run the commands below **before** rebuilding the aviation databases. A newer airport directory can change which flights are accepted.

```bash
python tools/data.py "$SCRATCH"
python tools/terrain.py "$SCRATCH"
python tools/water.py "$SCRATCH"
curl -fLsS https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json -o public/data/world.json
```

## Terrain provider notices

The following attribution statements are from Tilezen's [Terrain Tiles notices](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
* ArcticDEM terrain data DEM(s) were created from DigitalGlobe, Inc., imagery and
  funded under National Science Foundation awards 1043681, 1559691, and 1542736;
* Australia terrain data © Commonwealth of Australia (Geoscience Australia) 2017;
* Austria terrain data © offene Daten Österreichs – Digitales Geländemodell (DGM)
  Österreich;
* Canada terrain data contains information licensed under the Open Government
  Licence – Canada;
* Europe terrain data produced using Copernicus data and information funded by the
  European Union - EU-DEM layers;
* Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration
* Mexico terrain data source: INEGI, Continental relief, 2016;
* New Zealand terrain data Copyright 2011 Crown copyright (c) Land Information New
  Zealand and the New Zealand Government (All rights reserved);
* Norway terrain data © Kartverket;
* United Kingdom terrain data © Environment Agency copyright and/or database right
  2015. All rights reserved;
* United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data
  courtesy of the U.S. Geological Survey.
