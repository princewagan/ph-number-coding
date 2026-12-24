# /// script
# requires-python = ">=3.11"
# dependencies = ["osmium>=4", "shapely>=2.1"]
# ///
"""Cut the map out of an OpenStreetMap extract: the borders of Metro Manila's 17 local
governments and the main roads named in Annex B of the Metro Manila Traffic Code of 2023. Alabang-Zapote Road is
not in Annex B, but the MMDA and Muntinlupa both say it has number coding.

Usage: uv run tools/build_map.py philippines-latest.osm.pbf
Output: data/map.geojson. © OpenStreetMap contributors, ODbL 1.0.
"""
import json
import sys
from collections import defaultdict
from pathlib import Path

import osmium
import shapely
from shapely import wkb

# Road in Annex B -> (name, national route number) in OpenStreetMap. None means any.
ROADS = {
    "C1": [("C. M. Recto Avenue", None)],
    "C2": [("Quirino Avenue", "140")],
    "C3": [("Gregorio Araneta Avenue", None)],
    "C4": [("EDSA", None)],
    "C5": [("Carlos P. Garcia Avenue", None), (None, "11")],
    "C6": [("Laguna Lake Highway", None)],
    "R1": [("Roxas Boulevard", None)],
    "R2": [("Taft Avenue", None)],
    "R3": [("Osmeña Highway", None)],
    "R4": [("Shaw Boulevard", None)],
    "R5": [("Ortigas Avenue", None)],
    "R6": [("Magsaysay Boulevard", None), ("Aurora Boulevard", "59"), ("Aurora Boulevard", "180")],
    "R7": [("Quezon Avenue", None), ("Commonwealth Avenue", None)],
    "R8": [("Andres Bonifacio Avenue", None)],
    "R9": [("Rizal Avenue", "150"), ("Rizal Avenue Extension", "150")],
    "R10": [("Mel Lopez Boulevard", "120"), ("Radial Road 10", None), ("MacArthur Highway", None)],
    "Marcos Highway": [("Marcos Highway", None)],
    "Elliptical Road": [("Elliptical Road", None)],
    "Mindanao Avenue": [("Mindanao Avenue", "128")],
    "Alabang-Zapote Road": [("Alabang-Zapote Road", None)],
}
NAMES = {(name, ref): road for road, names in ROADS.items() for name, ref in names}
MANILA_BAY = shapely.Point(120.90, 14.52)


def slug(name: str) -> str:
    name = name.translate(str.maketrans("ñáéíóú", "naeiou")).lower()
    return name.replace("city of ", "").replace(" city", "").replace(" ", "-")


def read(pbf: str):
    fab, cities, lines, coast, lake = osmium.geom.WKBFactory(), {}, defaultdict(list), [], []
    borders = osmium.FileProcessor(pbf).with_areas(osmium.filter.TagFilter(("boundary", "administrative"), ("natural", "water")))
    for o in borders.with_filter(osmium.filter.KeyFilter("admin_level", "highway", "natural")):
        if o.is_area() and o.tags.get("admin_level") == "6" and o.tags.get("ref", "").startswith("13"):
            cities[o.tags["name"]] = wkb.loads(fab.create_multipolygon(o), hex=True)
        elif o.is_way() and o.tags.get("highway") in {"trunk", "primary", "secondary"}:
            name, ref = o.tags.get("name"), o.tags.get("ref")
            road = NAMES.get((name, None)) or NAMES.get((name, ref)) or NAMES.get((None, ref))
            if road:
                lines[road].append(wkb.loads(fab.create_linestring(o), hex=True))
        elif o.is_way() and o.tags.get("natural") == "coastline":
            coast.append(wkb.loads(fab.create_linestring(o), hex=True))
        elif o.is_area() and o.tags.get("natural") == "water" and o.tags.get("name") == "Laguna de Bay":
            lake.append(wkb.loads(fab.create_multipolygon(o), hex=True))
    return cities, lines, coast, lake


def feature(geometry, **properties):
    return {"type": "Feature", "properties": properties, "geometry": json.loads(shapely.to_geojson(shapely.set_precision(geometry, 1e-4)))}


def main(pbf: str) -> None:
    cities, lines, coast, lake = read(pbf)
    if len(cities) != 17:
        raise SystemExit(f"expected 17 local governments, found {len(cities)}: {sorted(cities)}")
    if missing := set(ROADS) - set(lines):
        raise SystemExit(f"no road found for {sorted(missing)}")
    # Some borders run far into Manila Bay and Laguna de Bay. Cut them at the shore.
    frame = shapely.box(*shapely.total_bounds(list(cities.values()))).buffer(0.01)
    shore = shapely.union_all([frame.exterior, *(shapely.intersection(c, frame) for c in coast if c.intersects(frame))])
    bay = next(p for p in shapely.get_parts(shapely.polygonize([shore])) if p.contains(MANILA_BAY))
    water = shapely.union_all([bay, *lake])
    cities = {name: shapely.difference(shape, water) for name, shape in cities.items()}
    names, region, out = sorted(cities), shapely.union_all(list(cities.values())), []
    # Simplify all borders together, so neighbours still touch. 0.0006 degrees is about 65 m.
    for name, shape in zip(names, shapely.coverage_simplify([cities[n] for n in names], 0.0006)):
        parts = [p for p in shapely.get_parts(shape) if p.area > 2e-6]  # drops specks such as tiny sea walls
        shape = shapely.MultiPolygon(parts) if len(parts) > 1 else parts[0]
        centre = shapely.maximum_inscribed_circle(shape, 1e-4).coords[0]
        out.append(feature(shape, id=slug(name), label=[round(c, 4) for c in centre]))
    for road in ROADS:
        # Inside Makati only EDSA surely follows the MMDA's hours, so the other roads stop at its border.
        area = region.buffer(0.0005) if road == "C4" else region.buffer(0.0005).difference(cities["Makati"])
        line = shapely.line_merge(shapely.intersection(shapely.MultiLineString(lines[road]), area))
        parts = [p for p in shapely.get_parts(line) if p.length > 0.0015]  # drops short slip roads
        out.append(feature(shapely.simplify(shapely.MultiLineString(parts), 0.0003), road=road))
    path = Path(__file__).parent.parent / "data/map.geojson"
    path.write_text(json.dumps({"type": "FeatureCollection", "license": "ODbL 1.0, © OpenStreetMap contributors", "features": out}, separators=(",", ":")) + "\n")
    print(path.stat().st_size, "bytes;", len(out), "features")


if __name__ == "__main__":
    main(sys.argv[1])
