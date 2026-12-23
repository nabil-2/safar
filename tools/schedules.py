"""Filter the MrAirspace ODbL quarterly schedules into per-callsign timing files.

Run at the repository root with Python 3.9+, DuckDB and orjson. The --extract
step only keeps de-identified airline air times. It accepts a single parquet
named YYYY_QN.parquet for one UTC quarter. See docs/data.md.
"""
import argparse
import csv
import gzip
import io
import re
import struct
import tarfile
from pathlib import Path
from collections import defaultdict
from datetime import datetime
import duckdb
import orjson as json

PUBLIC = Path('public/data')
AIRPORTS = [p for p in json.loads((PUBLIC/'airports.json').read_bytes()) if p[0] and p[1]]
OPERATORS = set(a[0] for a in json.loads(Path('src/data/airlines.json').read_bytes()).values())
# Only common commercial transports. Leave business aircraft out of the database.
TYPES = (r'A(1[49]8|2[02][01]|3[A-Z0-9]{2})|B7[A-Z0-9]{2}|E(1[79][05]|[79][05][LWS]|29[05]|'
         r'[79][05]X)|CRJ[12789X]|DH8[ABCD]|AT(4[2356]|7[2356])|SF34|SB20|F(70|100)|MD[89][0-9]|BCS[13]|SU95')
CALL = r'[A-Z]{3}[0-9][A-Z0-9]{0,4}'
BUCKETS = 512


def connection(work):
    return duckdb.connect(config={'threads': 5, 'memory_limit':'11GB','max_temp_directory_size':'600MB',
                                  'temp_directory':str(work/'dbtmp'), 'preserve_insertion_order': False})


def extract(path):
    tag = re.fullmatch(r'(202[4-6])_Q([1-4])',path.stem)
    if not tag:
        raise ValueError('Expected YYYY_QN.parquet')
    y,q = map(int,tag.groups())
    a = datetime(y,3*q-2,1)
    b = datetime(y + int(q==4),3*(q%4)+1,1)
    db = connection(path.parent)
    # Keep the lookup order explicit. Building all possible combinations
    # of world airports before joining the observed pairs is prohibitive.
    db.execute("SET disabled_optimizers='join_order,build_side_probe_side'")
    db.execute('CREATE TABLE ports (icao VARCHAR PRIMARY KEY, code VARCHAR, lat DOUBLE, lon DOUBLE, height DOUBLE)')
    ports = [(p[1],p[0],p[5],p[6],p[7] or 0) for p in AIRPORTS]
    db.execute('INSERT OR IGNORE INTO ports SELECT unnest(?),unnest(?),unnest(?),unnest(?),unnest(?)',
               [list(col) for col in zip(*ports)])
    db.execute('CREATE TABLE operators (prefix VARCHAR PRIMARY KEY)')
    db.execute('INSERT INTO operators SELECT unnest(?)',[sorted(OPERATORS)])
    db.read_parquet(str(path)).create_view('raw')
    # The 2024 files have no position columns. In that case insist on a
    # corroborating route and a single candidate for each airport.
    position = ''
    endpoint = "AND contains(Route_Validation_Based_on_Callsign, o.icao || '-' || d.icao)"
    if y>=2025:
        for side,sign in [('Origin','o'),('Destination','d')]:
            c = 'Track_'+side
            position += f""", try_cast({c}_Lat as double) as {sign}_lat,
                           try_cast({c}_Lon as double) as {sign}_lon, {c}_FL_Ft as {sign}_alt"""
        endpoint = ''
        for k in ('o','d'):
            endpoint += f""" AND great_circle({k}.lat,{k}.lon,{k}_lat,{k}_lon) < 9
                            AND ({k}_alt='ground' OR abs(try_cast({k}_alt AS DOUBLE)*0.3048-{k}.height)<900)"""
    db.execute("""CREATE MACRO great_circle(a,b,c,d) AS
      12742 * asin(sqrt(sin(radians(c-a)*0.5)^2 + cos(radians(a))*cos(radians(c))*sin(radians(d-b)*0.5)^2))""")
    # Normalise the numeric part without dropping a single zero callsign.
    # Times are UTC minutes since 2024. The duration is a separate quantity.
    db.execute(f"""
      CREATE TEMP TABLE clean AS
      WITH endpoints AS (
        SELECT Callsign AS raw_call,
               try_cast(Track_Origin_DateTime_UTC AS TIMESTAMP) AS dep,
               try_cast(Track_Destination_DateTime_UTC AS TIMESTAMP) AS arr,
               substr(Track_Origin_ApplicableAirports,3,4) AS origin,
               substr(Track_Destination_ApplicableAirports,3,4) AS dest,
               Route_Validation_Based_on_Callsign {position}
        FROM raw
        WHERE regexp_full_match(AC_Type,'{TYPES}')
          AND regexp_full_match(Callsign,'{CALL}')
          AND length(Track_Origin_ApplicableAirports)=8
          AND length(Track_Destination_ApplicableAirports)=8
          AND Track_Origin_ApplicableAirports <> Track_Destination_ApplicableAirports
      ), matched AS (
        SELECT prefix || regexp_replace(substr(raw_call,4),'^0+([0-9])','\\1') AS cs,
               o.code AS src,d.code AS dst,
               round(epoch(dep-TIMESTAMP '2024-01-01')/60)::INTEGER AS t,
               round(epoch(arr-dep)/60)::INTEGER AS minutes,
               great_circle(o.lat,o.lon,d.lat,d.lon) AS km
        FROM endpoints JOIN ports o ON o.icao=origin JOIN ports d ON d.icao=dest
        JOIN operators ON prefix=left(raw_call,3)
        WHERE dep>=? AND dep<? AND arr>dep AND o.code<>d.code {endpoint}
      )
      SELECT cs,src,dst,t,minutes
      FROM matched
      WHERE minutes BETWEEN 10 AND 1250 AND km >= 30 AND 60*km/minutes BETWEEN 165 AND 1200
    """,[a,b])
    # Some receiver records overlap. Do not count duplicates in an estimate.
    target = path.with_suffix('.clean.parquet')
    query = """SELECT * FROM clean
        QUALIFY t - coalesce(lag(t) OVER (PARTITION BY cs,src,dst ORDER BY t, minutes),-100) > 10
        ORDER BY cs,src,dst,t"""
    db.sql(query).write_parquet(str(target),compression='zstd')
    db.close()
    print(path.name, '=>',target.name, target.stat().st_size,flush=True)


def bucket(call):
    key = 0
    for ch in call:
        key = (key*31+ord(ch))%BUCKETS
    return key


def route_hints(file):
    ports = {p[1]:p[0] for p in AIRPORTS}
    with tarfile.open(file) as data:
        for item in data:
            if not item.isfile() or '/routes/schema-01/' not in item.name or not item.name.endswith('.csv'):
                continue
            with io.TextIOWrapper(data.extractfile(item), encoding='utf-8-sig') as f:
                for row in csv.DictReader(f):
                    call = row['Callsign'].strip().upper()
                    if call[:3] not in OPERATORS or not re.fullmatch(CALL,call):
                        continue
                    call = call[:3]+re.sub('^0+(?=[0-9])','',call[3:])
                    parts=row['AirportCodes'].split('-')
                    for src,dst in zip(parts,parts[1:]):
                        if src in ports and dst in ports and src!=dst:
                            yield call,ports[src],ports[dst]


def encode_hints(hints):
    # Keep fixed-width rows so an offline search can use binary search in the
    # byte buffer without creating hundreds of thousands of JavaScript arrays.
    pack = struct.Struct('>8s3s3sH').pack
    content = bytearray()
    for call,src,dst,count in hints:
        content.extend(pack(call.encode('ascii'),src.encode('ascii'),dst.encode('ascii'),count))
    return gzip.compress(content,compresslevel=8,mtime=0)


def publish(folder):
    sources = sorted(map(str,folder.glob('*.clean.parquet')))
    if not sources:
        raise ValueError('Extract quarters first')
    db=connection(folder)
    db.read_parquet(sources).create_view('timings')
    # Aggregate in SQL so each callsign is written together without building a
    # Python object for every flight in every file.
    db.execute("""WITH unique_rows AS (
        SELECT *,t-coalesce(lag(t) OVER(PARTITION BY cs,src,dst ORDER BY t),0) AS delta
        FROM timings)
        SELECT cs,src,dst, flatten(list([delta,minutes] ORDER BY t)) AS data
        FROM unique_rows GROUP BY cs,src,dst ORDER BY cs,src,dst""")
    output=PUBLIC/'times'
    output.mkdir(exist_ok=True)
    records=0
    pairs=set()
    calls=set()
    services={}
    # Rows are already sorted by callsign. Assemble gzip JSON arrays in chunks.
    groups=defaultdict(list)
    while True:
        batch=db.fetchmany(1024)
        if not batch:
            break
        for cs,src,dst,items in batch:
            count=len(items)//2
            records+=count
            pairs.add((src,dst))
            calls.add(cs)
            groups[bucket(cs)].append(json.dumps([cs,src,dst,items]))
            if count >=3:
                services[(cs,src,dst)] = count
    for n in range(BUCKETS):
        raw = b'['+b','.join(groups.pop(n,[]))+b']'
        (output/(str(n)+'.bin')).write_bytes(gzip.compress(raw,compresslevel=7,mtime=0))
    db.close()
    for key in route_hints(folder/'routes.tar.gz'):
        if key not in services:
            services[key] = 0
    hints = [(*k,n) for k,n in sorted(services.items())]
    (PUBLIC/'services.bin').write_bytes(encode_hints(hints))
    print(records,'observations for',len(calls),'callsigns and',len(pairs),'pairs.',len(hints),'suggestions including',sum(1 for n in services.values() if n==0),'undated routes.')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    mode=parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--extract',type=Path)
    mode.add_argument('--publish',type=Path)
    args=parser.parse_args()
    if args.extract: extract(args.extract)
    else: publish(args.publish)
