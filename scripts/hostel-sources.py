"""
Compare free hostel data around one campus (KNUST by default).

Pulls hostels and other places to stay from three open sources, merges the ones
that are the same place, and writes:
  - hostels.csv   one row per place, with its sources and Google Maps links
  - hostels.html  a map to check the pins by eye (colour = which source)

Sources (all free to store and show in AGENTX):
  - OpenStreetMap  (Overpass API, ODbL: credit "© OpenStreetMap contributors")
  - Overture Maps  (places theme, CDLA-Permissive-2.0)
  - Foursquare OS Places (Apache-2.0). Gated on Hugging Face: make a free
    Hugging Face account, accept the dataset terms, then set HF_TOKEN.
    Without HF_TOKEN this source is skipped.

Nothing is taken from Google. The Google Maps links only send people there.

Setup:   pip install duckdb requests
Run:     python scripts/hostel-sources.py
Other campus:
         python scripts/hostel-sources.py --name ug --lat 5.6506 --lon -0.1962 --km 3 --town Accra
"""
import argparse, csv, difflib, html, json, math, os, re, sys, urllib.parse

import duckdb
import requests

UA = {"User-Agent": "agentx-hostel-sources/1.0"}

# ---------- what counts as a hostel ----------
HOSTEL_WORDS = re.compile(r"\b(hostels?|dorm\w*|student\s+(housing|lodge|village|residence))\b", re.I)
# university halls of residence, e.g. "Unity Hall", "Queen Elizabeth II Hall", "Hall 7"
HALL = re.compile(r"^[\w .'()-]*\bhall( \d+)?$|^hall \d+$", re.I)
STAY_WORDS = re.compile(r"\b(guest\s*house|apartments?|homes?|villa|inn|suites?|motel|hotel|lodge|annex)\b", re.I)
# parts of a campus or shops that only borrow a hall's name
NOT_A_STAY = re.compile(r"\b(dining|lecture|great hall|market|canteen|gym|tennis|court(yard)?|common room|study|kingdom hall|"
                        r"conference|shops?|car park|driveway|entrance|jcr|shuttle|rank|station|fellowship|cockerel|church|porter'?s|chapel|mosque|clinic|"
                        r"library|office|faculty|department|school|restaurant|bar|pharmacy|salon)\b", re.I)
HOSTEL_CATS = {"hostel", "dormitory", "student_housing", "student_accommodation", "residence_hall"}
STAY_CATS = {"lodging", "guest_house", "hotel", "motel", "apartment", "apartments", "bed_and_breakfast", "inn", "resort", "accommodation"}


def kind_of(name, cats):
    name = (name or "").strip()
    cats = {c for c in cats if c}
    if not name or NOT_A_STAY.search(name) or re.fullmatch(r"(annex )?block [a-z0-9]+", name, re.I):
        return ""
    if cats & HOSTEL_CATS or HOSTEL_WORDS.search(name) or HALL.search(name):
        return "hostel"
    if cats & STAY_CATS or STAY_WORDS.search(name):
        return "other stay"
    return ""


def km_between(a_lat, a_lon, b_lat, b_lon):
    r = 6371.0
    p1, p2 = math.radians(a_lat), math.radians(b_lat)
    dp, dl = p2 - p1, math.radians(b_lon - a_lon)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def box(lat, lon, km):
    dlat = km / 111.32
    dlon = km / (111.32 * math.cos(math.radians(lat)))
    return lat - dlat, lon - dlon, lat + dlat, lon + dlon  # south, west, north, east


# ---------- sources ----------
def from_osm(s, w, n, e, cache):
    q = f"""[out:json][timeout:90];
(
  nwr["tourism"~"^(hostel|guest_house|apartment|motel|hotel)$"]({s},{w},{n},{e});
  nwr["building"~"^(dormitory|residential_hall)$"]({s},{w},{n},{e});
  nwr["amenity"="student_accommodation"]({s},{w},{n},{e});
  nwr["name"~"hostel|hall|annex|lodge",i]({s},{w},{n},{e});
);
out center tags;"""
    # the public Overpass servers are sometimes busy, so try a second one, then the last saved download
    elements = None
    for url in ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter",
                "https://overpass-api.de/api/interpreter"]:
        try:
            r = requests.post(url, data={"data": q}, headers=UA, timeout=120)
            r.raise_for_status()
            elements = r.json().get("elements", [])
            with open(cache, "w", encoding="utf-8") as f:
                json.dump(elements, f)
            break
        except requests.RequestException as ex:
            print(f"  {url.split('/')[2]} busy ({ex.__class__.__name__}), trying again")
    if elements is None:
        if not os.path.exists(cache):
            raise RuntimeError("OpenStreetMap servers did not answer. Run the script again in a few minutes.")
        print("  using the last saved OpenStreetMap download")
        with open(cache, encoding="utf-8") as f:
            elements = json.load(f)
    out = []
    for el in elements:
        t = el.get("tags", {})
        name = t.get("name", "").strip()
        lat = el.get("lat") or el.get("center", {}).get("lat")
        lon = el.get("lon") or el.get("center", {}).get("lon")
        if not name or lat is None:
            continue
        if t.get("disused") or t.get("abandoned"):
            continue
        cats = [t.get("tourism"), t.get("building"), t.get("amenity")]
        if t.get("amenity") == "student_accommodation":
            cats.append("student_accommodation")
        k = kind_of(name, cats)
        if not k or (t.get("amenity") in ("place_of_worship", "school") and k != "hostel"):
            continue
        out.append(dict(src="osm", name=name, lat=lat, lon=lon, kind=k, conf="",
                        cat=t.get("tourism") or t.get("building") or t.get("amenity") or "",
                        ref=f"https://www.openstreetmap.org/{el['type']}/{el['id']}"))
    return out


def overture_release():
    r = requests.get("https://stac.overturemaps.org/catalog.json", headers=UA, timeout=30)
    r.raise_for_status()
    return r.json()["latest"]


def from_overture(con, s, w, n, e):
    rel = overture_release()
    con.sql("SET s3_region='us-west-2'")
    rows = con.sql(f"""
        SELECT id, names.primary, basic_category, taxonomy.primary, taxonomy.alternates,
               confidence, operating_status, bbox.ymin, bbox.xmin
        FROM read_parquet('s3://overturemaps-us-west-2/release/{rel}/theme=places/type=place/*', hive_partitioning=1)
        WHERE bbox.xmin BETWEEN {w} AND {e} AND bbox.ymin BETWEEN {s} AND {n}
    """).fetchall()
    out = []
    for pid, name, basic, tax, alts, conf, status, lat, lon in rows:
        if not name or (status and status != "open"):
            continue
        k = kind_of(name, [basic, tax, *(alts or [])])
        if not k:
            continue
        out.append(dict(src="overture", name=name.strip(), lat=lat, lon=lon, kind=k,
                        conf=round(conf or 0, 2), cat=tax or basic or "", ref=f"overture:{pid}"))
    print(f"  Overture release {rel}")
    return out


def from_foursquare(con, s, w, n, e):
    tok = os.environ.get("HF_TOKEN")
    if not tok:
        print("  Foursquare skipped: set HF_TOKEN (see the note at the top of this file)")
        return []
    hdr = {**UA, "Authorization": f"Bearer {tok}"}
    r = requests.get("https://huggingface.co/api/datasets/foursquare/fsq-os-places/tree/main/release", headers=hdr, timeout=30)
    r.raise_for_status()
    dts = sorted(x["path"] for x in r.json() if x.get("type") == "directory")
    if not dts:
        print("  Foursquare skipped: no releases visible (did you accept the dataset terms?)")
        return []
    path = f"hf://datasets/foursquare/fsq-os-places/{dts[-1]}/places/parquet/*.parquet"
    con.sql(f"CREATE OR REPLACE SECRET hf (TYPE huggingface, TOKEN '{tok}')")
    rows = con.sql(f"""
        SELECT fsq_place_id, name, latitude, longitude, fsq_category_labels, date_closed
        FROM read_parquet('{path}')
        WHERE latitude BETWEEN {s} AND {n} AND longitude BETWEEN {w} AND {e}
    """).fetchall()
    out = []
    for pid, name, lat, lon, labels, closed in rows:
        if not name or closed:
            continue
        cats = []
        for lab in labels or []:
            cats += [re.sub(r"[^a-z]+", "_", p.strip().lower()).strip("_") for p in lab.split(">")]
        k = kind_of(name, cats)
        if not k:
            continue
        out.append(dict(src="foursquare", name=name.strip(), lat=lat, lon=lon, kind=k, conf="",
                        cat=(labels or [""])[-1], ref=f"fsq:{pid}"))
    print(f"  Foursquare release {dts[-1].split('/')[-1]}")
    return out


# ---------- merging ----------
# words that name a part of the same hostel (annex, new block, main gate...) or the area, not the hostel itself
DROP = re.compile(r"\b(hostels?|the|ltd|limited|knust|ug|ucc|annex|lodge|residence|hall|gh|ghana|kumasi|accra|"
                  r"block|main|new|old|gate|complex|jcr|newsite|site|[a-z])\b")


def key(name):
    k = re.sub(r"[^a-z0-9 ]+", " ", name.lower().replace("'s", "s"))
    k = DROP.sub(" ", k)
    return " ".join(k.split())


def is_short_form(s, long):
    """'indece' is a short form of 'independence': same start, letters in order."""
    if " " in s or " " in long:  # only single words, so "Amen" does not swallow "Amen Apartments"
        return False
    if len(s) < 4 or len(s) >= len(long) or s[:4] != long[:4]:  # 4 letters, so "unity" is not "university"
        return False
    it = iter(long)
    return all(ch in it for ch in s)


def same_place(a, b):
    d = km_between(a["lat"], a["lon"], b["lat"], b["lon"]) * 1000
    ka, kb = key(a["name"]), key(b["name"])
    if not ka or not kb:
        return d <= 25 and a["name"].lower() == b["name"].lower()
    # campus halls are big and sources pin different corners of them
    # one hostel's main house, annexes and blocks can be a few streets apart; treat them as one package
    far = 1000
    if ka == kb:
        return d <= far
    if ka[:3] == kb[:3] and difflib.SequenceMatcher(None, ka, kb).ratio() >= 0.8:  # spelling slips: "Hsotel", "Westend"/"WestEnd"
        return d <= far
    short, long = sorted((ka, kb), key=len)
    if is_short_form(short, long):  # "Indece Hall" = "Independence Hall"
        return d <= far
    if (HALL.search(a["name"]) and HALL.search(b["name"]) and " " not in short
            and short.rstrip("s") == long.split()[0].rstrip("s")):
        return d <= far  # "Queens Hall" = "Queen Elizabeth II Hall"
    ta, tb = set(ka.split()), set(kb.split())
    overlap = len(ta & tb) / len(ta | tb)
    return (overlap >= 0.6 and d <= 150) or ((ka in kb or kb in ka) and d <= 150)


PART = re.compile(r"\b(annex|gate|block|old|new|main|complex|jcr|newsite)\b", re.I)


def best_name(g):
    """Prefer the whole place over a part of it, then the full name over nicknames."""
    rank = {"owner": -1, "osm": 0, "overture": 1, "foursquare": 2}
    return min(g, key=lambda x: (bool(PART.search(x["name"])), not re.search(r"\b(hall|hostels?)\b", x["name"], re.I),
                                 -len(key(x["name"])), rank[x["src"]], -(x["conf"] or 0)))


def tidy(name):
    """One clean name for the whole place: drop '(Old block)', ' gate', ', KNUST' and fix all-lowercase names."""
    n = re.sub(r"\s*\((?:[^)]*\b(?:block|main|new|old|site)\b[^)]*)\)", "", name, flags=re.I)
    n = re.sub(r"\s+(annex|gate|main|new block|old block)$", "", n, flags=re.I)
    n = re.sub(r",\s*(knust|ug|ucc|kumasi|accra)$", "", n, flags=re.I).strip()
    if n == n.upper():
        n = n.lower()
    n = " ".join(w[0].upper() + w[1:] if w[0].islower() else w for w in n.split())
    n = re.sub(r"\bhostel\b", "Hostel", n)
    return n


# hand fixes from people who know the campus: data/fixes.json
#   "names":    {"Evandi Hostel": "Evandy Hostel"}       rename a place
#   "drop":     ["overture:<id>", "https://www.openstreetmap.org/node/<id>"]   remove a wrong pin
#   "separate": [["St. Theresa's Hostel", "St. Peter's Hostel"]]   checked: two different places
#   "add":      [{"name": "...", "lat": 5.57, "lon": -0.22}]   a place the owner pinned themselves (never from Google Maps)
FIXES = {}
DROP_REFS = set()
SEPARATE = set()
ADD = []

LABEL = re.compile(r"\b(?:(annex|block)\s*([a-z0-9])\b|(annex|old|new|main|complex)\b)", re.I)


def building_label(name):
    """Which part of a hostel a name points to: 'old', 'new', 'main', 'annex a', 'complex'... or '' for the plain name."""
    m = LABEL.search(name)
    if not m:
        return ""
    return (m.group(1) + " " + m.group(2)).lower() if m.group(1) else m.group(3).lower()


def buildings_of(g):
    """Split one hostel into its buildings.
    Pins with different part names ('Old block', 'Annex A') are separate buildings, even when close.
    Pins more than 40 m apart with different names are separate buildings. A plain-name pin joins the building
    it sits on, or the pin with exactly the same name."""
    rank = {"owner": -1, "osm": 0, "overture": 1, "foursquare": 2}
    blds = []
    for x in sorted(g, key=lambda x: (building_label(x["name"]) == "", rank[x["src"]])):
        lab = building_label(x["name"])
        home = None
        for b in blds:
            near = km_between(x["lat"], x["lon"], b["lat"], b["lon"]) * 1000 <= 40
            if near and (lab == "" or lab == b["label"] or b["label"] == ""):
                home = b
                break
            # the same plain name pinned twice is one building with a pin slightly off, not two buildings
            if lab == "" and b["label"] == "" and key(x["name"]) == key(b["names"][0]):
                home = b
                break
        if home:
            home["names"].append(x["name"])
            if not home["label"] and lab:
                home["label"] = lab
        else:
            blds.append(dict(label=lab, names=[x["name"]], lat=x["lat"], lon=x["lon"]))
    for b in blds:
        b["name"] = min(b["names"], key=lambda n: (building_label(n) == "", -len(n)))
    return blds


def merge(items):
    parent = list(range(len(items)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i in range(len(items)):
        for j in range(i + 1, len(items)):
            if same_place(items[i], items[j]):
                parent[find(i)] = find(j)
    groups = {}
    for i, it in enumerate(items):
        groups.setdefault(find(i), []).append(it)
    rank = {"owner": -1, "osm": 0, "overture": 1, "foursquare": 2}
    out = []
    for g in groups.values():
        g.sort(key=lambda x: (rank[x["src"]], -(x["conf"] or 0)))
        best = best_name(g)
        pin = g[0]  # OpenStreetMap's pin when it has one: it is usually drawn on the building
        name = FIXES.get(tidy(best["name"]).lower(), tidy(best["name"]))
        blds = buildings_of(g)
        out.append(dict(
            name=name,
            buildings=[dict(name=b["name"], lat=round(b["lat"], 6), lon=round(b["lon"], 6)) for b in blds],
            kind="hostel" if any(x["kind"] == "hostel" for x in g) else "other stay",
            lat=round(pin["lat"], 6),
            lon=round(pin["lon"], 6),
            sources=sorted({x["src"] for x in g}, key=rank.get),
            other_names=sorted({x["name"] for x in g} - {name}),
            conf=max((x["conf"] for x in g if x["conf"] != ""), default=""),
            cat=best["cat"],
            refs=[x["ref"] for x in g],
        ))
    return out


# ---------- output ----------
def gmaps(name, lat, lon, town):
    by_name = "https://www.google.com/maps/search/?api=1&query=" + urllib.parse.quote(f"{name}, {town}")
    by_pin = f"https://www.google.com/maps/search/?api=1&query={lat},{lon}"
    return by_name, by_pin


def write_html(path, places, lat, lon, km, title):
    data = json.dumps([dict(n=p["name"], k=p["kind"], s=p["sources"], g=p["gmaps_name"],
                            b=[dict(n=b["name"], a=b["lat"], o=b["lon"]) for b in p["buildings"]]) for p in places])
    page = f"""<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html.escape(title)}</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#m{{height:100%;margin:0;font:14px system-ui,sans-serif}}
.k{{position:absolute;z-index:999;top:10px;right:10px;background:#fff;padding:8px 10px;border-radius:10px;box-shadow:0 2px 10px #0003;line-height:1.7}}
.k i{{display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:6px;vertical-align:-1px}}</style></head>
<body><div id="m"></div><div class="k"><b>{html.escape(title)}</b><br>
<i style="background:#0e6e8c"></i>OpenStreetMap only<br><i style="background:#f08a24"></i>Overture only<br>
<i style="background:#8e44ad"></i>Foursquare only<br><i style="background:#1e7a48"></i>In 2 or more<br>
Small dot = other place to stay</div>
<script>
const P = {data};
const m = L.map('m').setView([{lat}, {lon}], 15);
L.tileLayer('https://tile.openstreetmap.org/{{z}}/{{x}}/{{y}}.png', {{maxZoom: 19, attribution: '&copy; OpenStreetMap contributors'}}).addTo(m);
L.circle([{lat}, {lon}], {{radius: {km * 1000}, color: '#888', weight: 1, fill: false}}).addTo(m);
const col = (s) => s.length > 1 ? '#1e7a48' : s[0] === 'osm' ? '#0e6e8c' : s[0] === 'overture' ? '#f08a24' : '#8e44ad';
for (const p of P) {{
  const e = (t) => t.replace(/[&<>"]/g, (c) => ({{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}})[c]);
  if (p.b.length > 1) L.polyline(p.b.map((b) => [b.a, b.o]), {{color: col(p.s), weight: 2, dashArray: '4 4'}}).addTo(m);
  for (const b of p.b) {{
    const mk = L.circleMarker([b.a, b.o], {{radius: p.k === 'hostel' ? 7 : 4, color: '#fff', weight: 1.5, fillColor: col(p.s), fillOpacity: .95}}).addTo(m);
    const blds = p.b.length > 1 ? '<br>' + p.b.length + ' buildings: ' + p.b.map((x) => x.n === b.n ? '<b>' + e(x.n) + '</b>' : e(x.n)).join(', ') : '';
    mk.bindPopup('<b>' + e(p.n) + '</b>' + blds + '<br>' + p.k + ' · ' + p.s.join(', ') + '<br><a target="_blank" href="' + p.g + '">See on Google Maps</a>');
  }}
}}
</script></body></html>"""
    with open(path, "w", encoding="utf-8") as f:
        f.write(page)


def main():
    ap = argparse.ArgumentParser(description="Compare open hostel data around a campus.")
    ap.add_argument("--name", default="knust")
    ap.add_argument("--lat", type=float, default=6.6745)
    ap.add_argument("--lon", type=float, default=-1.5716)
    ap.add_argument("--km", type=float, default=3.0, help="radius around the campus")
    ap.add_argument("--town", default="Kumasi", help="added to Google Maps name searches")
    ap.add_argument("--out", default=None, help="output folder (default data/<name>)")
    a = ap.parse_args()

    out_dir = a.out or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", a.name)
    os.makedirs(out_dir, exist_ok=True)
    s, w, n, e = box(a.lat, a.lon, a.km)

    con = duckdb.connect()
    con.sql("INSTALL httpfs; LOAD httpfs;")

    fx = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "fixes.json")
    if os.path.exists(fx):
        with open(fx, encoding="utf-8") as f:
            fj = json.load(f)
        FIXES.update({k.lower(): v for k, v in fj.get("names", {}).items()})
        DROP_REFS.update(x for x in fj.get("drop", []) if not x.startswith("_"))
        SEPARATE.update(frozenset(n.lower() for n in pair) for pair in fj.get("separate", []))
        ADD.extend(fj.get("add", []))

    found, failed = {}, []
    for label, fn in [("OpenStreetMap", lambda: from_osm(s, w, n, e, os.path.join(out_dir, "osm-download.json"))),
                      ("Overture", lambda: from_overture(con, s, w, n, e)),
                      ("Foursquare", lambda: from_foursquare(con, s, w, n, e))]:
        print(f"Reading {label}...")
        try:
            rows = fn()
        except Exception as ex:  # keep going with the other sources
            print(f"  {label} failed: {ex}")
            failed.append(label)
            rows = []
        rows = [r for r in rows if km_between(a.lat, a.lon, r["lat"], r["lon"]) <= a.km and r["ref"] not in DROP_REFS]
        found[label] = rows
        print(f"  {len(rows)} places ({sum(r['kind'] == 'hostel' for r in rows)} hostels)")
    if failed:  # don't overwrite a good list with a half one
        print(f"\nStopped: {', '.join(failed)} did not answer, so nothing was written. Run it again in a few minutes.")
        return 1

    own = [dict(src="owner", name=x["name"], lat=float(x["lat"]), lon=float(x["lon"]), kind=x.get("kind", "hostel"), conf="", cat="added by owner",
                ref="owner:" + x["name"]) for x in ADD]
    own = [r for r in own if km_between(a.lat, a.lon, r["lat"], r["lon"]) <= a.km]
    if own:
        print(f"  {len(own)} places added by the owner")
    places = merge([r for rows in found.values() for r in rows] + own)
    for p in places:
        p["km"] = round(km_between(a.lat, a.lon, p["lat"], p["lon"]), 2)
        p["gmaps_name"], p["gmaps_pin"] = gmaps(p["name"], p["lat"], p["lon"], a.town)
    places.sort(key=lambda p: (p["kind"] != "hostel", p["km"]))

    csv_path = os.path.join(out_dir, "hostels.csv")
    try:
        f = open(csv_path, "w", newline="", encoding="utf-8-sig")
    except PermissionError:  # the list is open in Excel: don't touch it, write a new file next to it
        csv_path = os.path.join(out_dir, "hostels-new.csv")
        print("\nhostels.csv is open in another program, so this run is saved as hostels-new.csv")
        f = open(csv_path, "w", newline="", encoding="utf-8-sig")
    with f:
        wr = csv.writer(f)
        wr.writerow(["name", "kind", "km_from_campus", "lat", "lon", "building_count", "buildings", "sources", "source_count", "other_names",
                     "overture_confidence", "category", "google_maps_by_name", "google_maps_by_pin", "source_ids"])
        for p in places:
            wr.writerow([p["name"], p["kind"], p["km"], p["lat"], p["lon"], len(p["buildings"]),
                         " | ".join(f"{b['name']} ({b['lat']}, {b['lon']})" for b in p["buildings"]) if len(p["buildings"]) > 1 else "",
                         " + ".join(p["sources"]), len(p["sources"]),
                         " | ".join(p["other_names"]), p["conf"], p["cat"], p["gmaps_name"], p["gmaps_pin"], " ".join(p["refs"])])
    html_path = os.path.join(out_dir, "hostels.html")
    write_html(html_path, places, a.lat, a.lon, a.km, f"{a.name.upper()} hostels · {a.km:g} km")

    hostels = [p for p in places if p["kind"] == "hostel"]
    maybe = []  # look-alike names close together that were kept apart, to check by eye
    for i, p in enumerate(hostels):
        for q in hostels[i + 1:]:
            if frozenset((p["name"].lower(), q["name"].lower())) in SEPARATE:
                continue
            kp, kq = key(p["name"]), key(q["name"])
            d = km_between(p["lat"], p["lon"], q["lat"], q["lon"])
            if kp and kq and kp == kq:  # same name over 1 km apart: a second branch, or one pin is wrong
                maybe.append(f"{p['name']}  /  {q['name']}  ({d:.1f} km apart: second branch or wrong pin?)")
            elif kp and kq and difflib.SequenceMatcher(None, kp, kq).ratio() >= 0.7 and d <= 0.8:
                maybe.append(f"{p['name']}  /  {q['name']}")
    if maybe:
        print("\nKept apart, but check if these are the same place:")
        for m in maybe[:20]:
            print("  " + m)
    print()
    print(f"Merged: {len(places)} places within {a.km:g} km of {a.name.upper()}, {len(hostels)} of them hostels")
    for src in ["osm", "overture", "foursquare"]:
        only = sum(1 for p in hostels if p["sources"] == [src])
        any_ = sum(1 for p in hostels if src in p["sources"])
        print(f"  {src:<10} hostels: {any_:>4} in total, {only:>4} found only here")
    print(f"  in 2+ sources: {sum(1 for p in hostels if len(p['sources']) > 1)}")
    print(f"\nWrote {os.path.abspath(csv_path)}\n      {os.path.abspath(html_path)}")


if __name__ == "__main__":
    sys.exit(main())
