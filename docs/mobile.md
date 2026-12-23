# Safar on phones and tablets

[Get the apps](https://nabil-2.github.io/safar/download.html) · [Release history](https://github.com/nabil-2/safar/releases) · [Use the browser](https://nabil-2.github.io/safar/)

Safar uses Capacitor to package the same TypeScript solar and journey calculator for Android and Apple devices. Each installation includes the complete offline data. You can open the app for the first time in airplane mode, enter coordinates and height, look up a flight, calculate all the prayer crossings and save the route. Street tiles, new driving directions and online lookups need internet. Set up those routes before departure.

## Android phones and tablets

1. Download the [signed universal APK](https://github.com/nabil-2/safar/releases/download/v1.0.1/Safar-1.0.1.apk) on Android 8 or later. Use an up-to-date Android System WebView (105 or newer).
2. Open the file in Downloads. If prompted, [allow this browser or file manager to install apps](https://developer.android.com/distribute/marketing-tools/alternative-distribution#unknown-sources). Tap **Install**. You can remove this permission after installation. Device policies can restrict installation.
3. For an update, install the new APK over the existing copy. Keep the same app ID and signing certificate to retain app data. Back up trips before switching to a different signing identity or uninstalling.

The release certificate’s SHA-256 fingerprint is

```text
A0:AA:CB:57:4F:A2:2E:2A:3E:94:3B:C7:33:33:32:F8:FB:4A:4E:00:6C:74:48:CE:17:03:7F:2F:B1:6F:2F:D6
```

This identifies the signer. Each APK has a separate file checksum. To see the signer with the Android SDK, run `apksigner verify --verbose --print-certs Safar-1.0.1.apk`.

## iPhone and iPad

The [IPA](https://github.com/nabil-2/safar/releases/download/v1.0.1/Safar-1.0.1.ipa) is an **unsigned arm64 device build** for iOS and iPadOS 16.4 or later. Apple requires a signature and provisioning for the target device. Downloading the file in Safari saves it to Files. Choose one of these installation paths.

- **AltStore Classic**. Follow the [AltStore Classic guide](https://faq.altstore.io/altstore-classic/your-altstore) to set it up with your own Mac or PC. Allow for the signing tool’s own system requirements. In **My Apps**, tap **+**, choose the IPA and follow the prompts. The [download page](https://nabil-2.github.io/safar/download.html#apple) can also open the IPA in AltStore Classic. To follow Safar releases, add `https://nabil-2.github.io/safar/altstore.json` under **Sources**.
- **Xcode on a Mac**. Follow the build instructions below, open the App target, select **Signing & Capabilities** and enable automatic signing. Choose your own team and a unique bundle identifier you can register. Select your connected device, enable Developer Mode if prompted and run the App scheme.
- **Safari**. To use Safar without signing, open [the web app](https://nabil-2.github.io/safar/) and choose **Share → Add to Home Screen**. Launch the new icon online and wait for **Offline ready**. Download the flight archives in **Offline access** if you want to look up new flights offline. The web app has its own storage and does not schedule local prayer notifications.

[Free personal provisioning expires after seven days](https://developer.apple.com/help/account/basics/about-your-developer-account/). Refresh your app before travelling. For long journeys, take a PDF or standalone HTML copy and a JSON backup so you can still access your timetable if signing expires.

## Before you leave

1. Set the location, height, calculation rules and school. Check the planned departure, arrival and connection times against your ticket. A flight estimate cannot confirm an operating schedule.
2. Select **Save offline** and reopen the trip in **Saved trips**. Try it once in airplane mode. The full route, terrain overview, prayer timeline, settings and any saved road directions remain on the device.
3. To transfer an itinerary, choose **Export** or **Download → Safar backup**, then save the JSON file. On the other installation, open **Saved trips → Import backup**, check the recalculated timeline and select **Save offline**. Files contain trip details. Keep them private.
4. To receive local alerts, tap the bell, select the daily location or a saved trip, choose a lead time and save. Allow notifications when prompted. On Android you can also allow **Alarms & reminders** for more precise timing. Recheck your schedule after a delay or a timetable change.

Daily reminders cover today and the next six days at the selected place. The app skips daily times during a trip with its own reminders. Trip alerts use forward prayer starts in the saved timeline. Sunrise is optional. Conflicting, reversed and skipped events do not trigger alerts. Safar schedules the next 60 alerts in chronological order. Reopen the app each week and during long trips to replenish them. Battery restrictions, notification settings and the device clock can affect delivery.

GPS is optional. Safar requests a position when you ask for it in the foreground. Following a trip uses the clock and the saved path. It does not continuously track the device. Saved journeys stay in private app files. Removing the app can remove them. Browser, phone and tablet installations do not sync automatically. See [data, online services and attributions](data.md).

## Building the apps

Use Node.js 24 and run `npm ci` in a clean checkout. Both projects use `io.github.nabil2.safar` as the default application ID. Their web assets are generated by Vite and copied into the platform builds by Capacitor. No production server URL or API key is required. Run `npm run mobile:sync` after editing the shared code if working from the platform IDEs.

### Android build

Use JDK 21, the Android SDK for API 37 and Android Build Tools 37. Put `platform-tools` and `build-tools/37.0.0` on your PATH. Set `ANDROID_HOME` to your SDK directory.

```sh
npm run mobile:android
```

For local development, open `android/` in Android Studio or build `:app:assembleDebug` with the Gradle wrapper. For a release, the command above creates `android/app/build/outputs/apk/release/app-release-unsigned.apk`. To sign with an existing [Android release key](https://developer.android.com/studio/publish/app-signing), run

```sh
export SAFAR_KEYSTORE=/private/path/to/keystore.p12
export SAFAR_PASSWORD_FILE=/private/path/to/password-file
export SAFAR_ALIAS=safar
bash tools/sign-android.sh
```

The script checks alignment, signs the release and verifies the output in `mobile-out/`. Use a password-protected key with its password file outside the repository. Keep a secure backup of both. The official signing key is private.

### iOS build

Use macOS and Xcode 26 with an iOS SDK. For a personal device build, run

```sh
npm run build
npx cap sync ios
npx cap open ios
```

To make the unsigned arm64 IPA, run `npm run mobile:ios`. It builds for generic iOS devices, verifies the platform, architecture, identifiers and resources, and archives the app under `Payload/Safar.app` in `mobile-out/`.

The [manual iOS build](../.github/workflows/ios-manual.yml) uses a macOS runner. It uploads the device IPA separately from its simulator checks. Run `bash tools/test-ios.sh` after syncing iOS to test iPhone and iPad simulators. The harness is added only to a simulator copy. It blocks external requests, calculates a two-flight trip, saves it, terminates the app, restores the trip and compares the timeline and historical paths.

### Verify downloads and releases

To check a download against the published [SHA256SUMS](https://github.com/nabil-2/safar/releases/download/v1.0.1/SHA256SUMS), compare the matching line with `shasum -a 256 Safar-1.0.1.ipa` or `sha256sum Safar-1.0.1.apk`. On Windows, use `Get-FileHash -Algorithm SHA256` with the file path.

For release testing, run the web build, place both packages in `mobile-out/` and run the checks below with Python 3 and the Android tools in PATH. The checker reads the Android signature, inspects the iOS device executable and privacy manifest, and compares packaged code, data and artwork to the production build. Use `--official` only for the Safar release certificate. Update the [AltStore Classic source](../public/altstore.json) for each new IPA before passing `--source`.

```sh
npm run build
python3 tools/check-mobile.py mobile-out --official --source public/altstore.json > mobile-out/SHA256SUMS
```

For a new release, increment the version and build numbers in both platform projects and `package.json`. Update the website and [AltStore metadata](https://faq.altstore.io/developers/make-a-source). Publish the verified APK, unsigned IPA and SHA256SUMS as GitHub release assets. Test the public links before announcing a build.

## Verification for version 1.0.1

The [source snapshot for the packages](https://github.com/nabil-2/safar/tree/8ed21ee928a523e6a46f79889ec23b278d480a6a) is pinned separately from the website. Use that snapshot for the build comparison. The website also includes the package’s size and checksum in the AltStore listing and an updated Android tablet screenshot. To verify the listing as well, pass the path to the current `public/altstore.json` from `main`.

Testing started with 1.0.0 in airplane mode on Android 13 tablet and Android 16 phone emulators. The tablet planned a connection in Frankfurt using the bundled archives. The phone imported a backup, saved the itinerary and scheduled six local reminders. Upgrading the phone to the signed 1.0.1 APK preserved the trip and all six reminders. The map, altitude chart and timetable agreed on the prayer minute.

The fresh installation test used an Android 13 tablet emulator in airplane mode. Opening the 1.0.1 APK from Downloads launched the Android installer. Safar imported the [sample backup](https://nabil-2.github.io/safar/examples/sq25.json), saved the itinerary and reopened it after an app restart. The tablet exported both the offline travel file and a one-page PDF. Opening the travel file in a separate offline browser showed both Fajr crossings (06:19 and 21:55 UTC) with coordinates, elevations and path comparisons. The file made no network requests.

The [Apple build and simulator run](https://github.com/nabil-2/safar/actions/runs/51407766696) produced a device IPA and independently exercised iPhone and iPad simulators with external requests blocked. Each saved SQ25 from New York to Singapore via Frankfurt, reopened the app, compared the restored timeline and checked five historical flight paths. These checks cover emulated devices. Physical-device signing and installation on Apple hardware have not been tested.

| [iPhone itinerary](../public/screenshots/iphone-journey.jpg) | [iPad itinerary](../public/screenshots/ipad-journey.jpg) |
| --- | --- |
| <img src="../public/screenshots/iphone-journey.jpg" width="240" alt="Safar showing the two-flight itinerary on iPhone"> | <img src="../public/screenshots/ipad-journey.jpg" width="380" alt="The same itinerary and altitude chart beside an iPad prayer timeline"> |
