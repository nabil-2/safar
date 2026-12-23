#!/usr/bin/env python3
"""Check both device packages against a local build and print sha256sum lines."""
import argparse
import hashlib
import json
from pathlib import Path
import plistlib
import struct
import subprocess
import sys
import zipfile


ROOT = Path(__file__).resolve().parents[1]
VERSION = json.loads((ROOT / "package.json").read_text())["version"]
BUNDLE = "io.github.nabil2.safar"
CERT = "a0aacb574fa22e2a3e943bc7333332f8fb4a4e006c7448ce17037f2fb16f2fd6"


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def sha256(file):
    digest = hashlib.sha256()
    with file.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def common(package, prefix):
    public = prefix + "public/"
    config = json.loads(package.read(prefix + "capacitor.config.json"))
    require(config["appId"] == BUNDLE, "Unexpected app identifier")
    require(not config.get("server", {}).get("url"), "App points to a remote server")
    files = set(package.namelist())
    require(len(files) == len(package.infolist()), "Duplicate paths in archive")
    require(public + "smoke.js" not in files, "Simulator test code is in the device build")
    # The standalone sample can differ at the last decimal of a coordinate on
    # macOS and Linux. It is not part of the installed app's calculation code.
    required = ["index.html", "travel-script.js", "notices.txt", "safar.svg"]
    for folder in ("assets", "art", "data"):
        root = ROOT / "dist" / folder
        expected = {p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()}
        base = public + folder + "/"
        actual = {f[len(base):] for f in files if f.startswith(base) and not f.endswith("/")}
        require(expected and actual == expected, f"{folder} differs: {sorted(actual ^ expected)[:5]}")
        required.extend(folder + "/" + r for r in sorted(expected))
    for rel in required:
        require(package.read(public + rel) == (ROOT / "dist" / rel).read_bytes(),
                f"File differs from production build: {rel}")
    require(package.testzip() is None, "Damaged zip entry")
    print(f"Checked {len(required)} files in {Path(package.filename).name}", file=sys.stderr)


def android(apk, official):
    subprocess.run(["zipalign", "-c", "-P", "16", "4", apk], check=True)
    identity = subprocess.check_output(["apksigner", "verify", "--print-certs", apk], text=True)
    if official:
        certs = [x.split(": ")[-1] for x in identity.splitlines() if "certificate SHA-256 digest:" in x]
        require(certs and set(certs) == {CERT}, "Android signing certificate differs from Safar's")
    meta = subprocess.check_output(["aapt2", "dump", "badging", apk], text=True)
    for field in [f"name='{BUNDLE}'", f"versionName='{VERSION}'", "minSdkVersion:'26'",
                  "targetSdkVersion:'37'", "'arm64-v8a'", "'armeabi-v7a'", "'x86_64'", "'x86'"]:
        require(field in meta, f"Missing Android metadata: {field}")
    require("application-debuggable" not in meta, "Debug Android package")
    with zipfile.ZipFile(apk) as package:
        for item in ["classes.dex", "AndroidManifest.xml"]:
            require(package.getinfo(item).file_size > 0, f"Missing {item}")
        common(package, "assets/")


def apple(ipa):
    prefix = "Payload/Safar.app/"
    with zipfile.ZipFile(ipa) as package:
        info = plistlib.loads(package.read(prefix + "Info.plist"))
        plistlib.loads(package.read(prefix + "PrivacyInfo.xcprivacy"))
        for key, value in {"CFBundleIdentifier": BUNDLE, "CFBundleShortVersionString": VERSION,
                           "CFBundleSupportedPlatforms": ["iPhoneOS"], "MinimumOSVersion": "16.4"}.items():
            require(info[key] == value, f"Unexpected {key}")
        require(set(info["UIDeviceFamily"]) == {1, 2}, "Missing iPhone or iPad support")
        with package.open(prefix + info["CFBundleExecutable"]) as binary:
            require(struct.unpack("<II", binary.read(8)) == (0xFEEDFACF, 0x0100000C),
                    "Expected an arm64 Mach-O executable")
        require(not any(f.endswith(".mobileprovision") or "/_CodeSignature/" in f
                        for f in package.namelist()), "Expected an unsigned personal-signing build")
        common(package, prefix)
        return info


def check_source(path, info, ipa, digest):
    app = json.loads(path.read_text())["apps"][0]
    version = app["versions"][0]
    require(app["bundleIdentifier"] == BUNDLE, "Wrong AltStore identifier")
    privacy = {k: v for k, v in info.items() if k.endswith("UsageDescription")}
    require(app["appPermissions"] == {"privacy": privacy, "entitlements": []},
            "AltStore permission list differs")
    for key, value in {"version": VERSION, "buildVersion": info["CFBundleVersion"],
                       "minOSVersion": info["MinimumOSVersion"], "size": ipa.stat().st_size,
                       "sha256": digest, "downloadURL":
                       f"https://github.com/nabil-2/safar/releases/download/v{VERSION}/{ipa.name}"}.items():
        require(version[key] == value, f"AltStore {key} differs from IPA")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="directory with the APK and IPA")
    parser.add_argument("--official", action="store_true", help="require Safar's Android certificate")
    parser.add_argument("--source", type=Path, help="check the AltStore Classic source JSON")
    args = parser.parse_args()
    apk = args.directory / f"Safar-{VERSION}.apk"
    ipa = args.directory / f"Safar-{VERSION}.ipa"
    android(apk, args.official)
    info = apple(ipa)
    digest = sha256(ipa)
    if args.source:
        check_source(args.source, info, ipa, digest)
    print(f"{sha256(apk)}  {apk.name}\n{digest}  {ipa.name}")
