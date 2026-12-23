# Designing for a journey

The daily screen needs to answer two quick questions, which prayer comes next and how long remains. The trip screen has a different task. It has to explain where a time comes from while the traveller is crossing time zones and changing altitude.

## Product research

- [Pillars](https://apps.apple.com/us/app/pillars-prayer-times-qibla/id1559086853) puts privacy, calculation methods and the Asr choice in the foreground. In Safar, tapping a prayer explains its rule. Settings preview today’s changes before they are applied. A school supplies initial values that can be adjusted independently.
- [HalalTrip](https://www.halaltrip.com/about-us/ht-app/) combines travel planning, in-flight prayer information and Qibla. Safar lets the traveller select any position and compare its full local day with the timeline for someone in motion.
- [Flighty’s offline guidance](https://flighty.com/help/offline-mode) makes access without a connection explicit. Safar checks its cache before showing “Offline ready”. Recorded tracks, projected flights and paths from manual inputs use different labels. Dotted segments identify gaps.
- [Calm’s background scenes](https://support.calm.com/hc/en-us/articles/115002474307-Calm-Scenes-Guide-Change-Background-Volume-Playback-Timer) and [Headspace’s sleepcasts](https://www.headspace.com/sleep/sleepcasts) informed the use of quiet landscapes. Safar has light and night illustrations, no sound, no automatic carousel and no animated sky. The scene is decorative. Its lighting is independent of the calculated time.

These are product references. The mark, interface, map styling, prayer icons, compass and [three illustrations](artwork.md) were made for Safar. DM Sans and Newsreader are stored locally. The deployed [notices](https://nabil-2.github.io/safar/notices.txt) include the font and component licenses.

## Decisions specific to Safar

- A date is local to the departure point. Both endpoint clocks are editable before a leg is added. A repeated hour shows both valid UTC offsets. A skipped clock time is rejected.
- The timeline defaults to one clock for the whole trip. Choosing local clocks can repeat or skip dates, so every time includes its UTC offset. Events stay ordered by instant. Tapping the route, the altitude profile or an event selects the same instant across the view.
- On a phone, the bottom navigation keeps trips and daily prayer times accessible. In trip results, Timeline, At point and Trip details use the same selected position. Desktop shows the views together.
- Users can take a trip out of browser storage. The standalone HTML keeps an embedded calculation engine and a printable overview. The CSV for individual positions separates a full local day at each sample from crossings during travel.
- Geolocation is optional. The first screen starts in Berlin, the worked location in the thesis. Safar asks for a device location only when the traveller chooses that action.
