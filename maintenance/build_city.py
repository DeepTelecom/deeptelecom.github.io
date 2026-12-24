#!/usr/bin/env python3
"""Build a new DeepTelecom city map from OpenStreetMap buildings and Sionna RT 2.2.1.

It writes, in the output folder:
  scene/<key>.xml, scene/meshes/*.ply   the Sionna RT scene (buildings and ground, ITU concrete)
  data/city.json                        building triangles for the 3D view
  data/meta.json                        stations, frequencies and the street grid
  data/cover-<site>.png                 path gain at 1.5 m, 3.5 / 10 / 28 GHz, 2 m cells
  data/rays-<site>.json                 up to 7 strongest paths per street point, 28 GHz
  preview.png                           buildings, stations and street grid, to check the area
  build.json                            inputs and software versions

Two steps. The first needs internet and no GPU; check preview.png before the second.
  python3 build_city.py geometry --key paris_local --lat 48.874 --lon 2.295 --size 1200 --out paris_local_build
  python3 build_city.py radio --out paris_local_build           # NVIDIA GPU recommended
To pin a GPU:  CUDA_VISIBLE_DEVICES=1 python3 build_city.py radio --out paris_local_build

Requirements:  pip install sionna-rt==2.2.1 trimesh shapely mapbox_earcut pillow requests
"""
import argparse, base64, json, math, pathlib, struct, sys, time
from importlib.metadata import version

import numpy as np

BANDS_GHZ = [3.5, 10.0, 28.0]
ITU_CONCRETE = (5.24, 0.0, 0.0462, 0.7822)       # ITU-R P.2040: eps = a f^b, sigma = c f^d, f in GHz
SCALE = 50                                       # city.json and rays store metres x 50 in int16: |x| <= 655 m
STEP = 8                                         # street grid, metres (as Paris; keeps the ray files small)
CELL = 2                                         # coverage cells, metres
RX_HEIGHT = 1.5


def db_byte(g_db):
    """The website stores gain as u, with gain = -50 - u / 1.7 dB. 255 means no signal."""
    g = np.asarray(g_db, float)
    u = np.round((-50.0 - g) * 1.7)
    u = np.where(np.isfinite(g), u, 255)
    return np.clip(u, 0, 255).astype(np.uint8)


# ---------------------------------------------------------------- geometry
def fetch_osm(lat, lon, half_m, cache):
    if cache.exists():
        return json.loads(cache.read_text())
    import requests
    dlat, dlon = (half_m + 150) / 110540.0, (half_m + 150) / (111320.0 * math.cos(math.radians(lat)))
    bbox = f"{lat - dlat},{lon - dlon},{lat + dlat},{lon + dlon}"
    q = f'[out:json][timeout:180];(way["building"]({bbox});relation["building"]({bbox}););out body;>;out skel qt;'
    for url in ("https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"):
        try:
            r = requests.post(url, data={"data": q}, timeout=240)
            r.raise_for_status()
            cache.write_text(r.text)
            return r.json()
        except Exception as e:                     # try the next server
            print(f"  {url}: {e}")
    raise SystemExit("Could not download OpenStreetMap buildings. Save an Overpass JSON export as " + str(cache))


def height_of(tags):
    for k in ("height", "building:height"):
        v = tags.get(k)
        if v:
            try:
                return max(3.0, float(str(v).split()[0].replace(",", ".")))
            except ValueError:
                pass
    lv = tags.get("building:levels")
    if lv:
        try:
            return max(3.0, float(str(lv).split(";")[0]) * 3.5 + 1.0)
        except ValueError:
            pass
    return 10.0


def buildings(osm, lat0, lon0, half):
    from shapely.geometry import Polygon, LineString, box
    from shapely.ops import polygonize, unary_union
    kx, ky = 111320.0 * math.cos(math.radians(lat0)), 110540.0
    nodes = {e["id"]: ((e["lon"] - lon0) * kx, (e["lat"] - lat0) * ky) for e in osm["elements"] if e["type"] == "node"}
    ways = {e["id"]: e for e in osm["elements"] if e["type"] == "way"}
    area, out = box(-half, -half, half, half), []

    def add(poly, tags):
        poly = poly.buffer(0)
        if poly.is_empty:
            return
        poly = poly.intersection(area)
        for p in getattr(poly, "geoms", [poly]):
            if p.geom_type == "Polygon" and p.area > 8:
                out.append((p, height_of(tags)))

    used = set()
    for e in osm["elements"]:
        if e["type"] == "relation" and "building" in e.get("tags", {}):
            outer, inner = [], []
            for m in e.get("members", []):
                w = ways.get(m["ref"]) if m["type"] == "way" else None
                if not w:
                    continue
                pts = [nodes[n] for n in w["nodes"] if n in nodes]
                if len(pts) >= 2:
                    (inner if m.get("role") == "inner" else outer).append(LineString(pts))
                used.add(m["ref"])
            if outer:
                shape = unary_union(list(polygonize(outer)))
                if inner:
                    shape = shape.difference(unary_union(list(polygonize(inner))))
                add(shape, e["tags"])
    for w in ways.values():
        t = w.get("tags", {})
        if "building" not in t or w["id"] in used:
            continue
        pts = [nodes[n] for n in w["nodes"] if n in nodes]
        if len(pts) >= 4:
            add(Polygon(pts), t)
    return out


def geometry(a):
    import trimesh
    from shapely.geometry import Point
    from shapely.strtree import STRtree
    out = pathlib.Path(a.out)
    (out / "scene" / "meshes").mkdir(parents=True, exist_ok=True)
    (out / "data").mkdir(exist_ok=True)
    half = a.size / 2
    if half * SCALE > 32000:
        raise SystemExit("--size must be 1300 m or less: the website stores coordinates as int16 x 50.")
    osm = fetch_osm(a.lat, a.lon, half, out / "osm.json")
    blds = buildings(osm, a.lat, a.lon, half)
    if not blds:
        raise SystemExit("No buildings found in this area.")
    print(f"{len(blds)} building footprints")

    meshes = [trimesh.creation.extrude_polygon(p, h) for p, h in blds]
    town = trimesh.util.concatenate(meshes)
    town.merge_vertices()
    town.export(out / "scene" / "meshes" / "buildings.ply", encoding="binary")
    g = half + 100
    ground = trimesh.Trimesh(vertices=[[-g, -g, 0], [g, -g, 0], [g, g, 0], [-g, g, 0]], faces=[[0, 1, 2], [0, 2, 3]])
    ground.export(out / "scene" / "meshes" / "ground.ply", encoding="binary")
    (out / "scene" / f"{a.key}.xml").write_text(f"""<scene version="2.1.0">
	<bsdf type="itu-radio-material" id="concrete">
		<string name="type" value="concrete"/>
		<float name="thickness" value="0.2"/>
	</bsdf>
	<shape type="ply" id="mesh-ground">
		<string name="filename" value="meshes/ground.ply"/>
		<boolean name="face_normals" value="true"/>
		<ref id="concrete" name="bsdf"/>
	</shape>
	<shape type="ply" id="mesh-buildings">
		<string name="filename" value="meshes/buildings.ply"/>
		<boolean name="face_normals" value="true"/>
		<ref id="concrete" name="bsdf"/>
	</shape>
</scene>
""")

    # the 3D view: triangles as int16, metres x 50
    tri = np.round(town.vertices[town.faces].reshape(-1, 9) * SCALE)
    if np.abs(tri).max() > 32767:
        raise SystemExit("Coordinates exceed the int16 range.")
    mats = {"concrete": [[ITU_CONCRETE[0] * f ** ITU_CONCRETE[1], ITU_CONCRETE[2] * f ** ITU_CONCRETE[3]] for f in BANDS_GHZ]}
    city = {"mats": mats, "scale": SCALE,
            "parts": [{"mat": "concrete", "n": int(len(tri)), "v": base64.b64encode(tri.astype("<i2").tobytes()).decode()}]}
    (out / "data" / "city.json").write_text(json.dumps(city, separators=(",", ":")))

    # street grid: every street-grid cell centre that is not inside a building
    polys = [p.buffer(0.5) for p, _ in blds]
    tree = STRtree(polys)
    nx = ny = int(a.size // STEP)
    x0 = y0 = -half + STEP / 2
    ids = []
    for j in range(ny):
        for i in range(nx):
            pt = Point(x0 + i * STEP, y0 + j * STEP)
            if not any(polys[k].contains(pt) for k in tree.query(pt)):
                ids.append(j * nx + i)
    if len(ids) > 65535:
        raise SystemExit("Too many street points for uint16 ids.")

    # stations: the tallest roof near the centre, and a street lamp at 8 m near the centre
    sites = {}
    for spec in a.site or []:
        name, xyz = spec.split("=")
        sites[name] = [float(v) for v in xyz.split(",")]
    if "roof" not in sites:
        near = [(h, p) for p, h in blds if p.centroid.distance(Point(0, 0)) < a.size / 4] or [(h, p) for p, h in blds]
        h, p = max(near, key=lambda t: (t[0], -t[1].centroid.distance(Point(0, 0))))
        # at the roof edge nearest the centre, 1.5 m inside, as an antenna would be mounted:
        # from the middle of a wide roof the roof itself hides the nearby streets
        from shapely.ops import nearest_points
        inner = p.buffer(-1.5)
        edge = nearest_points(p.exterior, Point(0, 0))[0]
        c = nearest_points(inner, edge)[0] if not inner.is_empty else p.representative_point()
        sites["roof"] = [round(c.x, 1), round(c.y, 1), round(h + 3, 1)]
    if "street" not in sites:
        free = [g for g in ids if min((polys[k].distance(Point(x0 + g % nx * STEP, y0 + g // nx * STEP)) for k in tree.query(Point(x0 + g % nx * STEP, y0 + g // nx * STEP).buffer(12))), default=99) > 6]
        g = min(free or ids, key=lambda g: math.hypot(x0 + g % nx * STEP, y0 + g // nx * STEP))
        sites["street"] = [x0 + g % nx * STEP, y0 + g // nx * STEP, 8.0]
    meta = {"sites": sites, "bands": [f * 1e9 for f in BANDS_GHZ],
            "grid": {"step": STEP, "x0": x0, "y0": y0, "nx": nx, "ny": ny},
            "ids": base64.b64encode(np.asarray(ids, "<u2").tobytes()).decode(), "ext": [a.size, a.size], "mid": [0, 0]}
    (out / "data" / "meta.json").write_text(json.dumps(meta, separators=(",", ":")))
    (out / "build.json").write_text(json.dumps({"key": a.key, "name": a.name, "lat": a.lat, "lon": a.lon, "size_m": a.size,
                                                "buildings": len(blds), "triangles": int(len(tri)), "street_points": len(ids),
                                                "height_rule": "height tag, else levels x 3.5 + 1 m, else 10 m",
                                                "material": "ITU concrete for buildings and ground",
                                                "osm": "Buildings (c) OpenStreetMap contributors, ODbL"}, indent=1))

    from PIL import Image, ImageDraw
    px = 900 / a.size
    im = Image.new("RGB", (900, 900), "#f4f7fb")
    d = ImageDraw.Draw(im)
    T = lambda x, y: ((x + half) * px, (half - y) * px)
    for g in ids:
        x, y = T(x0 + g % nx * STEP, y0 + g // nx * STEP)
        d.point((x, y), fill="#b8c7d9")
    for p, h in blds:
        d.polygon([T(*c) for c in p.exterior.coords], fill=(110, 130, 160) if h < 20 else (40, 60, 95), outline="#22324a")
    for name, (x, y, z) in sites.items():
        X, Y = T(x, y)
        d.ellipse((X - 7, Y - 7, X + 7, Y + 7), fill="#c8431f")
        d.text((X + 10, Y - 6), f"{name} {z:.0f} m", fill="#c8431f")
    d.text((10, 10), f"{a.name}: {a.size} m x {a.size} m, {len(blds)} buildings, {len(ids)} street points. North is up.", fill="#22324a")
    im.save(out / "preview.png")
    print(f"Sites: {sites}")
    print(f"Wrote {out}/preview.png. Check the area, then run: python3 build_city.py radio --out {out}")


# ---------------------------------------------------------------- radio
def radio(a):
    import sionna.rt as rt
    import drjit as dr
    from PIL import Image
    if version("sionna-rt") != "2.2.1":
        raise SystemExit("Use sionna-rt==2.2.1.")
    out = pathlib.Path(a.out)
    info = json.loads((out / "build.json").read_text())
    meta = json.loads((out / "data" / "meta.json").read_text())
    G = meta["grid"]
    ids = np.frombuffer(base64.b64decode(meta["ids"]), "<u2").astype(int)
    rx_xy = np.stack([G["x0"] + ids % G["nx"] * G["step"], G["y0"] + ids // G["nx"] * G["step"]], 1)
    size = meta["ext"][0]
    scene = rt.load_scene(str(out / "scene" / f"{info['key']}.xml"))
    scene.tx_array = rt.PlanarArray(num_rows=1, num_cols=1, pattern="iso", polarization="V")
    scene.rx_array = rt.PlanarArray(num_rows=1, num_cols=1, pattern="iso", polarization="V")
    flags = dict(los=True, specular_reflection=True, diffuse_reflection=False, refraction=False, diffraction=True)
    t0 = time.time()
    for name, pos in meta["sites"].items():
        scene.add(rt.Transmitter("tx", pos, power_dbm=44))
        # coverage at 1.5 m, three bands, RGB = bands
        rgb, cover = [], {}
        for f in BANDS_GHZ:
            scene.frequency = f * 1e9
            rm = rt.RadioMapSolver()(scene, center=[0, 0, RX_HEIGHT], orientation=[0, 0, 0], size=[size, size],
                                     cell_size=[CELL, CELL], samples_per_tx=a.samples, max_depth=a.depth, **flags)
            pg = np.array(rm.path_gain)[0]
            cc = np.array(rm.cell_centers)
            if cc[1, 0, 1] < cc[0, 0, 1]:            # first image row = smallest y, as the website reads it
                pg = pg[::-1]
            with np.errstate(divide="ignore"):
                g = 10 * np.log10(pg)
            g[pg <= 0] = np.nan
            cover[f] = g
            rgb.append(db_byte(g))
            print(f"  {name} {f} GHz coverage  {time.time() - t0:.0f} s")
        Image.fromarray(np.stack(rgb, -1), "RGB").save(out / "data" / f"cover-{name}.png")

        def cover_at(f, x, y):
            g = cover[f]
            i = np.clip(((x + size / 2) / CELL).astype(int), 0, g.shape[1] - 1)
            j = np.clip(((y + size / 2) / CELL).astype(int), 0, g.shape[0] - 1)
            return g[j, i]

        # paths at 28 GHz to every street point
        scene.frequency = 28e9
        recs = []
        for s in range(0, len(ids), a.chunk):
            n = min(a.chunk, len(ids) - s)
            for k in range(n):
                scene.add(rt.Receiver(f"rx{k}", [float(rx_xy[s + k, 0]), float(rx_xy[s + k, 1]), RX_HEIGHT]))
            p = rt.PathSolver()(scene, max_depth=a.depth, samples_per_src=a.samples, max_num_paths_per_src=a.samples,
                                synthetic_array=True, seed=1, **flags)
            amp, tau = p.cir(normalize_delays=False, out_type="numpy")
            amp = amp[..., 0].reshape(n, -1)
            npaths = amp.shape[-1]
            tau = np.asarray(tau).reshape(n, npaths)
            valid = np.array(p.valid).reshape(n, npaths)
            kind = np.array(p.interactions)
            depth = kind.shape[0]
            kind = kind.reshape(depth, n, npaths)
            vert = np.array(p.vertices).reshape(depth, n, npaths, 3)
            x, y = rx_xy[s:s + n, 0], rx_xy[s:s + n, 1]
            other = [cover_at(f, x, y) for f in BANDS_GHZ[:2]]
            for k in range(n):
                recs.append(record(amp[k], tau[k], valid[k], kind[:, k], vert[:, k], [o[k] for o in other]))
            for k in range(n):
                scene.remove(f"rx{k}")
            print(f"  {name} paths {s + n}/{len(ids)}  {time.time() - t0:.0f} s")
        scene.remove("tx")
        data, off = bytearray(b"\0"), []
        for r in recs:
            if r is None:
                off.append(0)
            else:
                off.append(len(data))
                data += r
        (out / "data" / f"rays-{name}.json").write_text(json.dumps({
            "data": base64.b64encode(bytes(data)).decode(),
            "off": base64.b64encode(np.asarray(off, "<u4").tobytes()).decode()}, separators=(",", ":")))
        check(out, name, ids)
    info.update(sionna_rt=version("sionna-rt"), max_depth=a.depth, samples=a.samples, flags=flags,
                rx_height_m=RX_HEIGHT, coverage_cell_m=CELL, radio_seconds=round(time.time() - t0))
    (out / "build.json").write_text(json.dumps(info, indent=1))
    print(f"Done in {time.time() - t0:.0f} s. Send the folder {out}/data, {out}/scene and {out}/build.json.")


def record(amp, tau, valid, kind, vert, other_db):
    """One street point, in the byte layout the website decodes (see rec() in app.js)."""
    pw = np.abs(amp) ** 2
    ok = np.flatnonzero(valid & (pw > 0))
    if not len(ok):
        return None
    tot = pw[ok].sum()
    order = ok[np.argsort(-pw[ok])]
    top_db = 10 * np.log10(pw[order[0]])
    n40 = int(np.sum(10 * np.log10(pw[ok]) > top_db - 40))
    t = tau[ok]
    m1 = np.sum(pw[ok] * t) / tot
    ds = math.sqrt(max(0.0, np.sum(pw[ok] * t * t) / tot - m1 * m1)) * 1e9
    none = rt_none()
    los = any(np.all(kind[:, q] == none) for q in ok)
    keep = order[:7]
    out = bytearray([min(7, len(keep)) | (0x80 if los else 0), *db_byte(other_db), db_byte(10 * np.log10(tot)),
                     min(255, n40), *struct.pack("<H", min(65535, int(round(ds * 10))))])
    for q in keep:
        used = [d for d in range(kind.shape[0]) if kind[d, q] != none]
        typ = 0 if not used else 2 if any(is_diffraction(kind[d, q]) for d in used) else 1
        g = db_byte(10 * np.log10(pw[q]))
        out += bytes([(min(15, len(used)) << 4) | typ, g, g, g]) + struct.pack("<H", min(65535, int(round(tau[q] * 1e10))))
        for d in used[:15]:
            v = np.clip(np.round(vert[d, q] * SCALE), -32768, 32767).astype("<i2")
            out += v.tobytes()
    return bytes(out)


def rt_none():
    import sionna.rt as rt
    return int(rt.InteractionType.NONE)


def is_diffraction(code):
    import sionna.rt as rt
    return int(code) == int(rt.InteractionType.DIFFRACTION)


def check(out, name, ids):
    """Decode the file as the website does and print a summary."""
    j = json.loads((out / "data" / f"rays-{name}.json").read_text())
    d, off = base64.b64decode(j["data"]), np.frombuffer(base64.b64decode(j["off"]), "<u4")
    assert len(off) == len(ids)
    reached = los = 0
    for o in off:
        h = d[o]
        if h & 127:
            reached += 1
            los += h >> 7
            i, n = o + 7, h & 127
            for _ in range(n):
                nv = d[i] >> 4
                i += 6 + 6 * nv
    print(f"  {name}: {reached}/{len(ids)} street points reached, {los} in line of sight")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest="step", required=True)
    g = sp.add_parser("geometry", help="download buildings, write the scene, city.json, meta.json and preview.png")
    g.add_argument("--key", default="paris_local")
    g.add_argument("--name", default="Paris")
    g.add_argument("--lat", type=float, default=48.874)
    g.add_argument("--lon", type=float, default=2.295)
    g.add_argument("--size", type=float, default=1200, help="square side in metres, at most 1300")
    g.add_argument("--site", action="append", help="name=x,y,z in metres from the centre, e.g. roof=10,-40,35")
    g.add_argument("--out", required=True)
    r = sp.add_parser("radio", help="coverage maps and paths with Sionna RT")
    r.add_argument("--out", required=True)
    r.add_argument("--depth", type=int, default=4)
    r.add_argument("--samples", type=int, default=10_000_000)
    r.add_argument("--chunk", type=int, default=1000, help="street points per path solver call")
    a = ap.parse_args()
    geometry(a) if a.step == "geometry" else radio(a)
