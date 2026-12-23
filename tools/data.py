"""Rebuild Safar's static geographic and astronomical reference tables.

Usage: python tools/data.py <private scratch directory>. Downloads public files
to that directory on first use. Sources and terms are in docs/data.md.
"""
import csv
import json
import io
import re
import sys
import urllib.request
from zipfile import ZipFile
from pathlib import Path

cache = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(".cache")
public = Path("public/data")
source = Path("src/data")


def obtain(name, url):
    f = cache / name
    if not f.exists():
        f.parent.mkdir(exist_ok=True, parents=True)
        print(f"Downloading {name}", flush=True)
        urllib.request.urlretrieve(url, f)
    return f


def write(target, obj):
    target.parent.mkdir(exist_ok=True, parents=True)
    data = json.dumps(obj, separators=(",", ":"), ensure_ascii=False)
    target.write_text(data + "\n", encoding="utf-8")
    print(target, len(obj), "entries")


def astronomy():
    vsop = obtain("VSOP87D.ear", "https://ftp.imcce.fr/pub/ephem/planets/vsop87/VSOP87D.ear")
    data = [[], [], []]
    for line in vsop.read_text().splitlines():
        if "VSOP" in line:
            output = []
            coord, power = map(int, re.search(r"VARIABLE (\d).*T\*\*(\d)", line).groups())
            assert power == len(data[coord-1])
            data[coord-1].append(output)
        else:
            output.extend(float(v) for v in line.split()[-3:])
    assert sum(len(v) for series in data for v in series) == 3 * 2425
    write(source / "vsop87d.json", data)
    nut = obtain("nut_IAU1980.dat", "https://hpiers.obspm.fr/eop-pc/models/nutations/nut_IAU1980.dat")
    terms = []
    for line in nut.read_text().splitlines():
        if line.startswith("#") or not line.strip():
            continue
        row = list(map(float, line.split()))
        assert len(row) == 10
        terms.append(row[:5] + row[6:])
    assert len(terms) == 106
    write(source / "nutation.json", terms)


def airports():
    def read(name, url, sep=","):
        return csv.DictReader(obtain(name, url).open(encoding="utf-8-sig"), delimiter=sep)

    base = "https://raw.githubusercontent.com/benct/iata-utils/master/generated/"
    codes = {r["iata_code"]: r["time_zone"] for r in
             read("iata_tz.csv", base+"iata_tz.csv", "^")}
    rows = []
    for a in read("airports.csv", "https://davidmegginson.github.io/ourairports-data/airports.csv"):
        key = a["iata_code"]
        if a["type"] == "closed" or (not key and a["scheduled_service"] != "yes"
                and a["type"] not in ("medium_airport", "large_airport")):
            continue
        rows.append([key, a["icao_code"] or a["ident"], a["name"], a["municipality"],
                     a["iso_country"], round(float(a["latitude_deg"]), 5),
                     round(float(a["longitude_deg"]), 5),
                     round(float(a["elevation_ft"])*.3048) if a["elevation_ft"] else None,
                     codes.get(key, "") if key else "", a["type"] == "large_airport"])
    rows.sort(key=lambda r: (not r[-1], not r[0], r[0], r[1]))
    write(public / "airports.json", rows)
    mapping = {r["iata_code"]: [r["icao_code"], r["name"]]
               for r in read("airlines.csv", base+"iata_airlines.csv", "^")
               if re.fullmatch("[A-Z]{3}", r["icao_code"] or "")}
    for r in read("major.csv", "https://raw.githubusercontent.com/AviationShop/airline-codes/main/airline-codes.csv"):
        mapping[r["iata"]] = [r["icao"], r["airline"]]
    write(source / "airlines.json", mapping)


def cities():
    path = obtain("cities15000.zip", "https://download.geonames.org/export/dump/cities15000.zip")
    rows = []
    with ZipFile(path) as zipfile:
        for line in io.TextIOWrapper(zipfile.open("cities15000.txt"), encoding="utf-8"):
            row = line.rstrip().split("\t")
            name, ascii_name = row[1:3]
            rows.append([name, ascii_name if name != ascii_name else "", row[8],
                         round(float(row[4]), 5), round(float(row[5]), 5),
                         int(row[15] or row[16] or 0), row[17], int(row[14])])
    rows.sort(key=lambda r: -r[-1])
    write(public / "cities.json", [r[:-1] for r in rows])


if __name__ == "__main__":
    airports()
    cities()
    astronomy()
