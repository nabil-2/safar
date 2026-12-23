# How Safar finds a prayer time

The main reference is Harun Acaroğlu, *The Calculation of Islamic Prayer Times According to the Four Sunnī Schools*, Humboldt-Universität zu Berlin, dissertation defended 4 February 2025. All page numbers below refer to the printed pagination. The reference document and annual table remain outside this repository.

## Position of the Sun

1. Convert a UTC instant to Julian day. Evaluate the 2,425 periodic terms of VSOP87D for Earth. The three series give ecliptic longitude, latitude and distance. Convert to geocentric FK5 coordinates.
2. Use all 106 IAU 1980 nutation terms, true obliquity and aberration to obtain apparent right ascension and declination. For aberration, Safar analytically differentiates the longitude series and removes precession before applying the light travel time. This replaces the separate velocity series in equation 4.37.
3. Apply the small Fourier correction from table 4.1. The input is the unshifted Julian day that reproduces the worked example. Adding a separate terrestrial time offset would double-count the displacement represented by the fit. This is a contemporary calendar model. Its precision does not extend indefinitely into the past or future.
4. Calculate the equation of time and the local hour angle. The engine iterates with the instantaneous declination and equation of time, then brackets difficult crossings near the polar circles. The four-point interpolation of the slowly varying solar coordinates uses six-hour samples. It handles the 360° wrap in right ascension.
5. Apply time zones only to civil input and display. The selected day is the solar cycle whose upper transit lies closest to the selected local noon. Times can fall on another civil date. A time zone change during a trip cannot move the Sun.

The derivation is in chapter 4, especially equations 4.17–48. Source tables are [VSOP87D Earth from IMCCE](https://ftp.imcce.fr/pub/ephem/planets/vsop87/VSOP87D.ear) by P. Bretagnon and G. Francou, and [IAU 1980 coefficients from IERS](https://hpiers.obspm.fr/eop-pc/models/nutations/nut_IAU1980.dat). These data tables are packaged locally. The TypeScript implementation in [src/astro](../src/astro) makes no network requests.

## Whose horizon?

Observer elevation is the sum of ground elevation and height above ground. Effective local height is the non-negative difference between observer elevation and the reference horizon elevation. The difference matters on plateaus. An observer at 3,300 m looking out over a 2,000 m plateau has 1,300 m of effective height (p. 136). A traveller 11,000 m above sea level over the ocean has 11,000 m.

The true geometric dip uses the latitude-dependent ellipsoidal radius. Subtract the refraction of the depressed horizon (equations 4.56–58 and 4.76). Parallax uses a stable vector norm at the poles. For the default profile, sunset and sunrise use the upper limb, a conservative 976.42 arcsecond semidiameter and 60 arcminutes of horizon refraction. Other profiles default to 16 and 34 arcminutes respectively. The temperature and pressure controls govern refraction above the horizon. Near the horizon the atmosphere is much less predictable. Weather, skyline, local relief and window obstructions can shift visibility by minutes. The dip refraction approximation is limited to the first 20 km of height. The model is intended for terrestrial and passenger flight use.

A single traveller's elevation affects both morning and evening horizon crossings. This extends the city precaution method in table 6.1, which uses minimal elevation for the latest morning and maximal elevation for the latest evening. City bounds are an optional engine input. A place name alone selects a point.

## Choices in the calendar

- The research profile separates the 19° upper-limb dawn used for Imsak from the 18° centre used for the Fajr prayer. The latter is normally capped at 20 minutes after the first. Chapters 5 and 6 discuss the uncertainty and the special case near astronomical midnight. Table 6.1 and the worked table 6.2 guide the centre convention.
- Perceptible decline at noon uses the one arcminute criterion. Alternatives include the complete disk passing the meridian, transit with a margin, and the Ottoman sunset correction. The Asr calculation adds one or two object lengths to the noon shadow and accounts for the two limb radii in equations 5.15–17. The noon zenith distance is absolute, so the method works on both sides of the subsolar point.
- The red and white twilight markers default to 17° and 19°. A seasonal option uses red in the local summer half of the year. A fixed interval from sunset is also available. The Ramadan extension is explicit so a device calendar cannot silently impose a fasting date.
- Legal midday is halfway from dawn to sunset. Thirds and the midpoint of the night use the next dawn by default under the research profile. Sunrise, Fajr prayer time, and the earlier dawn are separate choices. The school settings reflect the distinctions on pp. 60–63. They are starting points, with independent choices for Asr, twilight and preferred boundaries. No assumption about combining prayers, obligation or exemptions is made.
- Modern conventions set input angles and margins. The [PrayTimes comparison](https://praytimes.org/docs/calculation) and [Batoul Apps parameter descriptions](https://github.com/batoulapps/adhan-js/blob/main/src/CalculationMethod.ts) provide secondary references. The angle presets approximate named conventions. Local religious authorities may use other data or rules.
- Qibla is the initial great-circle bearing from true north toward 21°25′21.0″ N, 39°49′34.3″ E (p. 164). At a geographic pole, at the Kaaba or its antipode the direction is left undefined.

## Short nights and polar regions

Chapter 6 distinguishes a solar event, a reduced correction when the Sun barely reaches the angle, and a substituted time. Safar retains the basis of each result. In the research profile, it reduces corrections toward the attainable minimum, uses lower meridian passage for persistent twilight where there is still sunset, and computes the perceptible end of the lower passage for Fajr. In the half degree transition at red twilight, it uses an arcminute above the minimum. The five-minute gap protects the transition to dawn.

The seasonal estimate reverses the declination by reflecting latitude, retains the actual equation of time and transfers the fraction of sunset to next sunrise occupied by twilight (eq. 6.29). The geographic alternative uses a regular reference latitude in the same hemisphere (eq. 6.24). Defaults are 45° for red and 42.5° for white. If that reference still lacks the requested event, the engine looks closer to the equator. Other options use the elapsed interval, the nearest regular date, fractions of night, or no estimate.

For continuous light or darkness, the default interpolates missing events between surviving boundaries in the proportions of the reference day (eqs. 6.35–36). Consecutive meridian passages serve as anchors when no other event remains. These results are marked as estimates. The observed-only option leaves unavailable times blank.

## Reproducing the Berlin check

The numerical test in [prayer.test.ts](../tests/prayer.test.ts) checks the worked example for 16 September 2024 and the travel extensions. Use the same height and bounds for an annual comparison. The southern coordinate printed in equation 4.91 is 52°30′17.68″, which would place the listed high point outside the rectangle. The annual table agrees much more closely with 52°20′17.68″. The validation uses the latter latitude, the other three published limits and 118 m over a zero reference. It treats the city sunrise as the latest crossing rounded down, as in appendix B. The appendix also differs by one minute from the May example in the text.

In a local comparison against all 366 rows of appendix B.1, 6,139 of 6,222 displayed values agreed to the minute. 6,220 were within one minute. The largest two deviations were at Fajr on May 18 and July 25 near the summer switch. Differences also arise from rounding, changing solar coordinates and the reference used in the seasonal estimate. This check is against the author's calendar and does not establish a physical accuracy guarantee.
