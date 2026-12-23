# Flight forecasts and their limits

A flight number and date identify the trip you want to plan. They rarely specify the path an aircraft will actually fly. Safar combines **observed trajectories**, **historical departure and arrival records** and **your local times**. The forecast runs on your device. Check each sector and the date at its departure airport against the ticket.

## What the labels mean

| Display | What supports it |
| --- | --- |
| Recorded flight | A matching callsign, departure date and pair of airports with a timed trajectory. Even recorded flights can have marked gaps. |
| Estimated flight | A historical flight path projected to the requested travel times. A different callsign on the same pair is identified when used as a substitute. |
| Observed endpoint times | Only the departure and arrival observations match the requested date. The intervening path is estimated. |
| Modelled flight | A great circle and a climb, cruise and descent model. This may use observed, estimated or manually entered times. |
| Possible routes | An undated airport match. Check the airports and enter the times yourself. |

Dates are interpreted in the departure airport’s time zone. Arrival clocks use the destination time zone. The elapsed duration and all intermediate positions use UTC. A flight can arrive on another local date, including an earlier date. The flights are observations of aircraft near airports, so they can exclude time spent at gates and on taxiways. A selection does not verify a booking, cancellation, future service or viable connection.

## How a trip is estimated

1. Translate two-letter airline codes to operating callsigns where possible. Consider zero-padded variants. Split the matches by callsign and ordered airport pair. This keeps different departure clocks and the sectors of through flights separate. A ticket sold by a codeshare partner may have a different identifier.
2. Prioritize a recording on the requested departure date. A forecast uses earlier observations when available. For dates before the available history, later examples may be used for a clearly labelled retrospective estimate. The track and timing records can cover different years.
3. For a numbered service, look for comparable flights under the same airline schedule. The [Worldwide Airport Slot Guidelines](https://www.iata.org/contentassets/4ede2aabfcc14a55919e468054d714fe/wasg-edition-4-english-version.pdf) define the March and October season changes. Safar uses the latest 42 days of observations when appropriate. For a different schedule season, it prefers at least four observations within 28 calendar days of the target season from the most recent 540 days of history. Five or more matching weekdays take priority within that group. Local clocks are circular so that observations just before and after midnight stay close. Departure and duration outliers are trimmed with median absolute deviations and minimum tolerances. The reported spread describes that historical sample, without guaranteeing the next departure.
4. Screen trajectory samples for corrupt heights, jumps, duplicate times, implausible speeds, airport mismatches and major detours. Compare duration and distance to their respective medians. When adequate observations exist, discard routes dominated by gaps. Compare horizontal and vertical shape at 19 interior points in elapsed time, trim outlying shapes and choose a representative flown path, penalizing missing observations. The selected path retains the turns and step climbs of an actual flight. Its elapsed timestamps are scaled to the estimated or supplied duration.
5. Where reception drops out, interpolate on the sphere and mark the gap. For sufficiently long gaps, nearby flights with measured coverage may provide a median altitude profile between the two known heights. Preserve the observed endpoints. If a long gap begins or ends low, a constrained climb or descent may be used. The flight details disclose these corrections. Oceanic portions can remain highly uncertain.
6. When the number has timing evidence but no path, check for an earlier track on the same ordered airport pair with a similar duration. Prefer the same airline and fewer gaps. Disclose the alternate service and keep the original timing evidence. Without a suitable path, use a modelled flight.
7. For Multi-city, choose a sequence of sectors that connects in airport and time order. Review each choice, edit times or enter missing details. **Adjust times** can rescale a leg offline and can optionally move all subsequent legs by the change in arrival time. Safar then recalculates the moving prayer boundaries, including layovers. The original saved trip remains unchanged until updated.

An unusual landing, return or diversion can leave a few observations on a different airport pair. When building suggestions for a callsign, Safar omits an alternate pair if it has fewer than ten observations and less than 1% of the most common pair's count. Independent airport hints from the route catalogue are retained. If a number has known routes, Safar withholds conflicting estimates with fewer than three observations. A dated record for the requested day is still shown. The regular route may then appear only as an airport suggestion.

For a ticket without a known path, **Compare flights** can show actual operating callsigns on that airport pair. The app prioritizes the same operator, then sorts by local departure time. You decide whether to reuse one of these paths. A different callsign is disclosed in the itinerary, even if its recording is from your exact date. Confirm both airport clocks before saving.

The code for [matching and interpolation](../src/travel/forecast.ts), [timing estimates](../src/travel/services.ts), [connections](../src/travel/findFlights.ts) and [moving crossings](../src/travel/events.ts) is available in this repository. See [data coverage and licensing](data.md) for source details.

## What if the pilot takes another route?

Select **Compare paths** on a forecast with multiple usable flight days. On a connecting trip, choose the sector. The green line is the selected path. Violet lines show other flown routes. A dotted segment marks a reception gap. You can highlight an alternative without changing your plan.

![Safar comparing five paths from New York to Frankfurt at the same planned times](comparison.jpg)

The [calculation](../src/travel/comparison.ts) uses the planned path plus up to six other recent days from the same screened sample. Each path keeps its own altitude, gaps and relative progress through the flight. Its timestamps are scaled to the same planned departure and arrival. This isolates differences due to the track, speed profile and altitude. To check a delay separately, use **Adjust times**.

Each row counts the paths with a forward crossing of that kind during the flight. The earliest and latest displayed minutes use the departure clock, switching to UTC if its offset changes in flight. A day suffix refers to the date on this clock. When a path crosses the same boundary more than once or times are over three hours apart, the individual values are shown without a combined range. The CSV includes flagged reverse crossings, rule changes and coordinates for every sample. The offline travel file calculates the summary on demand.

These are sample ranges. A later flight may follow a different route or use a different cruise altitude. An unobserved part of several tracks may also have been interpolated in similar ways. A narrow spread can therefore underestimate the actual uncertainty.

## How well did it work on unseen flights?

These are historical simulations of the bundled models. They favor regular services with good receiver coverage. They do not measure actual visibility, guarantee a prayer time, assess religious decisions or cover every source of error. The results can differ with the dataset and time-zone rules.

### Timing records

Run `npm run check:forecast`. The [test](../tools/evaluate-times.ts) uses two disjoint sets of callsign buckets. One set uses September 2026. The second rotates through January to September 2026. Each eligible callsign and ordered pair contributes one flight, the last observation of its assigned month. It must be the only observation on its local day. At least 101 records must exist through that month, including at least 30 by the earlier cutoff. The model sees only dates at least one or 90 days before the held-out departure. These are elapsed-time errors in minutes, reported as **median / 90th percentile**.

| Held-out sample | Days ahead | Departure | Duration | Arrival |
| --- | ---: | ---: | ---: | ---: |
| September, 1,537 flights | 1 | 9 / 51 | 4 / 14 | 11 / 55 |
| September, 1,537 flights | 90 | 12 / 82 | 4 / 14 | 14 / 83 |
| Mixed months, 1,241 flights | 1 | 10 / 63 | 4 / 15 | 12 / 66 |
| Mixed months, 1,241 flights | 90 | 15 / 101 | 5 / 17 | 18 / 104 |

The largest uncertainty is usually the departure clock. Enter your own times when you have them.

### Trajectories and prayer crossings

Run `npm run check:paths`. The [test](../tools/evaluate-paths.ts) selects December services whose normalized callsign bucket is divisible by 64. Each ordered pair needs three earlier usable tracks. The last flight must be alone on its local departure day, last at least an hour and have at most 20% reception gaps. Its path and times are withheld. The test compares three journeys with Safar's default calculation settings.

- A reference uses the held-out recording, including the usual corrections for missing data.
- The first forecast uses only earlier tracks for both timing and path.
- The second forecast keeps the projected path but uses the recorded flight’s first and last times. This isolates the effect of knowing when the trip actually starts and ends.

Across 233 flights, the median departure error was 14 minutes. At 4,379 comparable positions sampled every 5% of elapsed time, skipping flagged gaps on the reference flight, the median horizontal deviation was 22.8 km and the median height deviation was 525 m. The 90th percentiles were 94.9 km and 1,751 m.

There were 121 forward crossings of the five prayer starts or sunrise on the reference routes. The comparison pairs each event with the nearest unused crossing of the same kind on that forecast flight. A shift in takeoff or landing can move a prayer into or out of the airborne interval.

| Timing input | Flights with identical ordered event lists | Matched crossings | Missing | Additional | Median / 90th percentile absolute error of matched crossings |
| --- | ---: | ---: | ---: | ---: | ---: |
| Estimated | 188 of 233 | 93 | 28 | 27 | 5.2 / 18.6 min |
| Recorded start and end | 232 of 233 | 121 | 0 | 1 | 0.8 / 5.2 min |

The agreement is between calculations made on different trajectories. The model cannot know future winds, delays, changes of aircraft, weather or reroutes. Use the results for planning and check the route as you travel.

### Seasonal comparison

Run `npm run check:ranges` to repeat the December experiment and apply the same selection rules to July. The July sample includes 325 flights and 150 forward prayer or sunrise crossings. With the projected times, 263 flights had an identical event list, 44 crossings were missed and 38 were added. Absolute errors for the 106 matched crossings were 6.2 minutes at the median and 32 minutes at the 90th percentile. Supplying the actual airborne start and end times raised agreement to 322 flights, with no missing events and three additional events. The matched error fell to 0.7 minutes at the median and 3.3 minutes at the 90th percentile.

For each withheld flight, the test also uses those same start and end times on up to seven previous paths. It compares the displayed minute on the withheld recording with the range in **Compare paths**, including the two endpoints of the range. If a crossing is missing from every comparison path, repeated or too far apart for a single range, it is listed separately.

| Sample | Within range | Outside range | No single range | Range width, median / 90th percentile |
| --- | ---: | ---: | ---: | ---: |
| December | 86 | 34 | 1 | 2 / 5 min |
| July | 107 | 41 | 2 | 1 / 4 min |

Even when the clocks are fixed, 75 of the 268 comparable times fall outside the range of earlier routes. Allow for uncertainty and recheck when your actual position or timing differs from the plan.
