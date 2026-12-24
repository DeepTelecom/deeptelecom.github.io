"""Exercise the two export paths with Node and Python, without importing Sionna.

Run only against a trusted, reviewed checkout. This executes the exported scripts.
"""
import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from zipfile import ZipFile
from unittest.mock import patch

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
PIN = json.loads((ROOT/"maintenance/source.json").read_text())
KNOWN = PIN["sha256"]
for name in ("check_motion.py","run_case.py","run.sh","README.txt"):
    KNOWN[name] = hashlib.sha256((ROOT/"maintenance/kit"/name).read_bytes()).hexdigest()

class BeforeRT(Exception):
    pass

def motion(dt, cfg, job, rows):
    original = dt.build_body_path
    def capture_scene(cfg, points, labels):
        assert len(labels) == job["scatterers"]
        assert points.shape == (len(labels),3) and np.isfinite(points).all()
        raise BeforeRT
    def capture_body(*args, **kwargs):
        trajectory = original(*args, **kwargs)
        # The generator stores uav_positions_m as float32.
        np.testing.assert_array_equal(trajectory["positions"].astype(np.float32), rows[:,2:])
        return trajectory
    with patch.object(dt, 'setup_scene', capture_scene), patch.object(dt,'build_body_path',capture_body):
        try:
            dt.generate_case(cfg=cfg,root=Path('unused'),class_id=job["class_id"],sample_index=job["sample_index"])
        except BeforeRT:
            return
        raise AssertionError("Generator did not reach setup_scene")

def check_uav(work):
    cases = sorted(work.glob("DeepTelecom*.zip"))
    assert len(cases) == 42
    dest=work/"sample"
    keys=set()
    for i,p in enumerate(cases):
        with ZipFile(p) as z:
            assert z.testzip() is None
            assert set(z.namelist())==set(KNOWN) | {"positions.csv","run.json","scenario.yaml"}
            job=json.loads(z.read("run.json"))
            assert job["revision"]==PIN["revision"] and job["sample_index"]==0
            assert job["source_sha256"]==KNOWN
            for filename,digest in KNOWN.items():
                assert hashlib.sha256(z.read(filename)).hexdigest()==digest
            if not i:
                z.extractall(dest)
                sys.path.insert(0, str(dest/"generator/src"))
                import build_rt_uav_stft_dataset as dt
            for f in ("positions.csv","scenario.yaml","run.json"):
                (dest/f).write_bytes(z.read(f))
            assert z.read("positions.csv")==p.with_name(p.stem+"-positions.csv").read_bytes()
            assert z.read("scenario.yaml")==p.with_suffix(".yaml").read_bytes()
            cfg=dt.read_simple_yaml(dest/"scenario.yaml")
            assert cfg["scene_name"]=="etoile" and cfg["rt_snapshot_stride"]==1
            assert cfg["carrier_frequency_hz"]==job["carrier_frequency_hz"]
            assert cfg["body_trajectory_model"]==job["trajectory"]
            rows=np.loadtxt(io.BytesIO(z.read("positions.csv")),delimiter=",",skiprows=1)
            assert rows.shape==(2048,5) and np.isfinite(rows).all()
            np.testing.assert_array_equal(rows[:,0],np.arange(2048))
            np.testing.assert_allclose(rows[:,1],np.arange(2048)/20000,rtol=0,atol=1e-10)
            motion(dt,cfg,job,rows)
            keys.add(tuple(job[k] for k in ("class_id","trajectory","carrier_frequency_hz","scatterers")))
    assert len(keys)==42
    print("Matched all 86,016 exported positions to the pinned generator before scene setup.",flush=True)
    subprocess.run([sys.executable,"check_motion.py"],cwd=dest,check=True)
    subprocess.run(["bash","-n","run.sh"],cwd=dest,check=True)

def check_city(work):
    cases=sorted(work.glob("city-*.zip"))
    assert len(cases)==25
    for p in cases:
        _,name,mode,person,bs,*tag=p.stem.split("-")
        with ZipFile(p) as z:
            assert z.testzip() is None
            assert set(z.namelist())=={"requirements.txt","config.json","deeptelecom_generate.py","README.txt"}
            assert z.read("deeptelecom_generate.py")== (ROOT/"site/tools/deeptelecom_generate.txt").read_bytes()
            assert z.read("requirements.txt").strip()==b"sionna-rt==2.2.1"
            cfg=json.loads(z.read("config.json"))
            assert len(cfg["base_stations"])==int(bs)
            assert cfg["receiver"]["mode"]==mode and cfg["scene"]["name"]==name
            assert cfg["receiver"]["type"]==("uav" if person=="uav" else "pedestrian")
            dest=work/"city"
            z.extractall(dest)
        cmd=[sys.executable,"deeptelecom_generate.py","config.json","--check"]
        msg=subprocess.check_output(cmd,cwd=dest,text=True)
        n=(2000 if tag else 2) if mode=="points" else (9 if person=="uav" else 6)
        assert f"{n} receiver positions" in msg and f"{bs} base stations" in msg, msg
    cfg["receiver"]={"mode":"route","waypoints_m":[[1,2,3]]*2,"speed_m_s":1,"sample_every_s":0.5}
    (dest/"config.json").write_text(json.dumps(cfg))
    failed=subprocess.run(cmd,cwd=dest,capture_output=True,text=True)
    assert failed.returncode and "duplicate waypoints" in failed.stderr
    print("All city geometry checks passed. No RF simulation was run.")

def check_stations(work):
    # The original one-station export remains byte-compatible with pilot A.
    with ZipFile(work/"uav-reference.zip") as z, ZipFile(work/"pilotA.zip") as pilot:
        assert set(z.namelist()) == set(pilot.namelist())
        for name in z.namelist():
            assert z.read(name) == pilot.read(name), name

    sys.path.insert(0, str(work/"sample"))
    from check_motion import body_path, dt
    cases = {"two":2, "custom":3, "munich":2, "florence":2, "standalone":2}
    for label, count in cases.items():
        dest=work/("stations-"+label)
        with ZipFile(work/("uav-"+label+".zip")) as z:
            assert z.testzip() is None
            manifest=json.loads(z.read("stations.json"))
            stations=manifest["stations"]
            assert len(stations)==count and manifest["mode"]=="independent_monostatic"
            assert len({tuple(s["position_m"]) for s in stations})==count
            assert manifest["preview_station"]==stations[-1]["id"]
            z.extractall(dest)
        subprocess.run(["bash","-n","run.sh"],cwd=dest,check=True)
        flight=(dest/"BS-01"/"positions.csv").read_bytes()
        for n,site in enumerate(stations,1):
            assert site["id"]==f"BS-{n:02d}"
            path=dest/site["id"]
            assert (path/"positions.csv").read_bytes()==flight
            cfg=dt.read_simple_yaml(dest/site["scenario"])
            run=json.loads((path/"run.json").read_text())
            assert run["station_id"]==site["id"] and run["source_sha256"]==KNOWN
            assert [cfg["bs_position_"+a] for a in "xyz"]==run["bs_position_m"]==site["position_m"]
            assert run["scene"]==manifest["scene"]=="sionna.rt.scene."+cfg["scene_name"]
            assert cfg["doppler_plot_min_hz"]==-3200 and cfg["doppler_plot_max_hz"]==3200
            if label=="custom":
                assert cfg["calibrated_materials_json"]=="materials.json"
                assert json.loads((path/"materials.json").read_text())["materials"]["concrete"]["relative_permittivity"]==7.5
                assert run["flight_path_pieces"]==2 and run["materials_changed"]==["concrete"]
            trace=body_path(cfg,run["class_id"])["positions"]
            rows=np.loadtxt(io.BytesIO(flight),delimiter=",",skiprows=1)
            np.testing.assert_allclose(rows[:,2:],trace,rtol=0,atol=.0001)
        if label=="two":
            subprocess.run(["bash","run.sh","motion"],cwd=dest,check=True)
        if label=="custom":
            subprocess.run([sys.executable,"check_motion.py"],cwd=dest,check=True)
    print("Verified independent station runs, shared flight traces and the original reference export.")

if __name__=="__main__":
    with tempfile.TemporaryDirectory() as folder:
        for script in ["export.cjs","city.cjs","uav-stations.cjs"]:
            subprocess.run(["node",str(HERE/script),folder],check=True)
        check_uav(Path(folder))
        check_stations(Path(folder))
        check_city(Path(folder))
        inputs=ROOT/"examples"/"etoile"/"inputs"
        for label,case in (("pilotA","A-bezier"),("pilotB","B-linear")):
            with ZipFile(Path(folder)/(label+".zip")) as z:
                for f in ("run.json","scenario.yaml","positions.csv"):
                    assert z.read(f)==(inputs/case/f).read_bytes(), case+" differs from the website"
        print("Both website presets match the repository test inputs.")
        # the reference scenario must be remade whenever the generator or its config changes
        import hashlib
        h=lambda f:hashlib.sha256((ROOT/"site"/f).read_bytes()).hexdigest()
        ref=json.loads((ROOT/"site/reference/reference.json").read_text())
        assert ref["generator_sha256"]==h("tools/deeptelecom_generate.txt"), "the generator changed: remake site/reference"
        assert ref["config_sha256"]==h("reference/config.json"), "the reference config changed: remake site/reference"
        print("The reference scenario matches the current generator.")
