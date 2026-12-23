# Data, credit and offline coverage

Safar can calculate at coordinates without contacting a prayer service. The reference data in a build come from the following sources. The database licenses apply independently of any software license.

## Aircraft tracks

The distributed **Safar flight database** in [public/data/flights](../public/data/flights) is derived from the [adsb.lol historical archive](https://www.adsb.lol/docs/open-data/historical), made possible by the adsb.lol feeders. Both the original and the adapted flight databases are made available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The complete adapted data, machine-readable [index](../public/data/flights/index.bin), [extraction tool](../tools/archive.py) and [decoder](../src/travel/archive.ts) are public. To obtain all data in bulk, [download the repository ZIP](https://github.com/nabil-2/safar/archive/refs/heads/main.zip) or clone the repository.

- The snapshot uses [globe_history_2026](https://github.com/adsblol/globe_history_2026/releases) prod-0 releases for **16–22 December 2026 UTC**. The resulting 190,185 airline legs cover 17,390 directional airport pairs. These are sample observations from receivers with variable coverage. The service does not guarantee every flight, airline, date, ticket number or connection. Flights spanning UTC midnight or beyond receiver coverage can be missing. The first and last received airborne points differ from gate times.
- The generator splits legs on readsb flags and ground observations, filters for airline callsigns, transport aircraft and plausible airport endpoints, removes bad fixes, downsamples and packs differences. The files are gzip-compressed JSON. The index contains callsign, origin IATA, arrival IATA, UTC seconds and duration in seconds. Row i is in shard floor(i/512) at offset i modulo 512. Each path is an array of repeated deltas for seconds, latitude and longitude in thousandths of a degree, and metres. Seconds are relative to the index timestamp initially. Negative time deltas flag gaps and their absolute values are elapsed time. The adapted database omits aircraft registrations and transponder addresses.
- Optional searches against [adsb.aero](https://adsb.aero/api/docs) use its separately indexed adsb.lol history. That service publishes its [current date range](https://adsb.aero/api/v1/data-range). Requests look up a callsign or endpoints on demand. The service uses prefix matching. Safar excludes longer alphanumeric continuations before paging and checks each return against the requested operating callsign. Callsigns can be missing or inconsistent. A two-letter ticket code can differ from an operating callsign, especially with codeshares. Try the three-letter callsign or the airport pair and verify the result.
- Forecasts group by ordered airport pair. They prefer observations predating the requested day. For dates before available history, a clearly labelled retrospective estimate can use later examples. The procedure screens for unrealistic speeds, jumps, endpoints, duration and path-length outliers. It compares horizontal and vertical shape on normalized elapsed time, rejects distant patterns, and chooses a representative measured path near the median with a penalty for gaps. Departure uses a circular local-time median and duration uses the median of the retained examples. The user can set both endpoints in time.
- Each segmented trace retains gap information. During a gap, positions are interpolated on the sphere and heights in elapsed time. Electronic pressure altitude is approximate. Where available, QNH corrections and terrain series are applied. A projected path cannot predict reroutes, winds, delays or actual cabin visibility. Always compare the airports and local dates with the ticket.

The route search uses [OurAirports](https://ourairports.com/data/) public-domain data and [Ben Tomlin's iata-utils](https://github.com/benct/iata-utils) code and time-zone mappings ([MIT notice](iata-utils-LICENSE.txt)), supplemented by [Aviation Shop](https://github.com/AviationShop/airline-codes) major airline codes under CC0.

## Places, terrain and maps

- The city index is an adapted subset of [GeoNames cities15000](https://download.geonames.org/export/dump/), distributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Names, coordinates, elevation or DEM fields and time zones are retained. The [timezone lookup](https://github.com/photostructure/tz-lookup) is approximate, particularly near borders and at sea. Civil times depend on the time-zone data in the device.
- The offline map uses [Natural Earth](https://www.naturalearthdata.com/) public-domain 1:50m data packaged as [world-atlas](https://github.com/topojson/world-atlas) 2.0.2 ([notice](world-atlas-LICENSE.txt)). It adds [Natural Earth lakes and rivers](https://www.naturalearthdata.com/downloads/50m-physical-vectors/), elevation shading derived from the bundled relief grid, and local city labels to give geographic context to saved routes. Street detail requires connectivity.
- The fallback elevation grid is adapted from NOAA National Centers for Environmental Information (2022), [ETOPO 2022 15 Arc-Second Global Relief Model](https://doi.org/10.25921/fd45-gt74), 60 arc-second ice surface product, accessed December 2026. Safar averages 3 × 3 cells after setting negative bathymetry to sea level and encodes square roots of heights. This is roughly 5.6 km per cell at the equator. Low-lying land, isolated peaks and valleys need manual or higher-resolution input. Horizon estimates sample concentric rings within 3.83 km times the square root of local height in metres. The approximation may miss intervening relief.
- Optional terrain requests use [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/), accessed December 2026. See the [provider notices](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) below.
- Online road geometry and itinerary instructions use [FOSSGIS OSRM](https://routing.openstreetmap.de/about.html). Search for street addresses uses [Photon by Komoot](https://github.com/komoot/photon). Street tiles, geocoding and road results are based on data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. [Fix the map](https://www.openstreetmap.org/fixthemap). These public services are for modest use. Road requests are rate limited. Street tiles are requested for visible maps only and excluded from the offline packages under the [tile policy](https://operations.osmfoundation.org/policies/tiles/). A bus uses the driving profile, with an editable journey time. The optional [BRouter](https://brouter.de/) rail profile follows OpenStreetMap tracks. It does not have any knowledge of scheduled train services. Its preview assumes 135 km/h and uses the arrival and departure the traveller selects. Manual routes follow user stops or a track. The itinerary is a planning aid. Follow current road signs and operator guidance.
- Map and route data are estimates. No terrain, prayer or flight result should be used for aircraft navigation.

## Rebuilding the data

Run from the root with a private scratch directory outside the repository. The Python tools require Python 3.9 or later, NumPy, Pillow, SciPy and orjson. Upstream indexes change over time.

```bash
python tools/data.py "$SCRATCH"
python tools/terrain.py "$SCRATCH"
python tools/water.py "$SCRATCH"
curl -fLsS https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json -o public/data/world.json
for d in 16 17 18 19 20 21 22; do
  tag=v2026.12.$d-planes-readsb-prod-0
  for part in aa ab; do
    curl -fLsS "https://github.com/adsblol/globe_history_2026/releases/download/$tag/$tag.tar.$part"
  done | python tools/archive.py --extract "$SCRATCH/$tag.gz"
done
python tools/archive.py --publish "$SCRATCH"/v2026.12.*-planes-readsb-prod-0.gz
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
