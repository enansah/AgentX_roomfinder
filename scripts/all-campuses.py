"""
Run hostel-sources.py for every campus in data/campuses.csv, then write data/summary.csv.

Campuses that already have data/<folder>/hostels.csv are skipped, so the run can be
stopped and started again. Use --again to redo them all, or --only ucc,uew for a few.

Run:  python scripts/all-campuses.py
"""
import argparse, csv, os, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")


def run_one(c, km):
    cmd = [sys.executable, os.path.join(HERE, "hostel-sources.py"), "--name", c["folder"],
           "--lat", c["lat"], "--lon", c["lon"], "--km", str(km), "--town", c["town"]]
    for attempt in range(3):  # OpenStreetMap's servers are sometimes busy
        p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
        if p.returncode == 0:
            return True
        print(f"   busy, waiting a minute (try {attempt + 1} of 3)")
        time.sleep(60)
    print("   gave up for now; run the script again later to finish it")
    return False


def summarise(campuses):
    rows = []
    for c in campuses:
        path = os.path.join(DATA, c["folder"], "hostels.csv")
        if not os.path.exists(path):
            rows.append(dict(campus=c["short"], name=c["name"], type=c["type"], hostels="not run yet"))
            continue
        with open(path, encoding="utf-8-sig") as f:
            r = list(csv.DictReader(f))
        h = [x for x in r if x["kind"] == "hostel"]
        rows.append(dict(
            campus=c["short"], name=c["name"], type=c["type"], hostels=len(h),
            other_stays=len(r) - len(h),
            osm=sum("osm" in x["sources"] for x in h),
            overture=sum("overture" in x["sources"] for x in h),
            only_overture=sum(x["sources"] == "overture" for x in h),
            in_both=sum(int(x["source_count"]) > 1 for x in h),
            with_buildings=sum(int(x.get("building_count") or 1) > 1 for x in h),
        ))
    out = os.path.join(DATA, "summary.csv")
    keys = ["campus", "name", "type", "hostels", "other_stays", "osm", "overture", "only_overture", "in_both", "with_buildings"]
    with open(out, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=keys, restval="")
        w.writeheader()
        w.writerows(rows)
    return out, rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--km", type=float, default=3.0)
    ap.add_argument("--again", action="store_true", help="redo campuses that already have a list")
    ap.add_argument("--only", default="", help="comma-separated folders, e.g. ucc,uew")
    a = ap.parse_args()

    with open(os.path.join(DATA, "campuses.csv"), encoding="utf-8") as f:
        campuses = list(csv.DictReader(f))
    only = {x.strip() for x in a.only.split(",") if x.strip()}
    todo = [c for c in campuses if (not only or c["folder"] in only)
            and (a.again or only or not os.path.exists(os.path.join(DATA, c["folder"], "hostels.csv")))]

    print(f"{len(todo)} campuses to run")
    for i, c in enumerate(todo, 1):
        print(f"[{i}/{len(todo)}] {c['name']}")
        run_one(c, a.km)
        time.sleep(5)  # be gentle with the free OpenStreetMap servers

    out, rows = summarise(campuses)
    done = [r for r in rows if r["hostels"] != "not run yet"]
    print(f"\n{len(done)} of {len(rows)} campuses have a list. Summary: {os.path.abspath(out)}")


if __name__ == "__main__":
    main()
