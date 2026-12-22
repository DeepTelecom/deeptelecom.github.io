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

if __name__=="__main__":
    with tempfile.TemporaryDirectory() as folder:
        for script in ["export.cjs","city.cjs"]:
            subprocess.run(["node",str(HERE/script),folder],check=True)
        check_uav(Path(folder))
        check_city(Path(folder))
        inputs=ROOT/"examples"/"etoile"/"inputs"
        for label,case in (("pilotA","A-bezier"),("pilotB","B-linear")):
            with ZipFile(Path(folder)/(label+".zip")) as z:
                for f in ("run.json","scenario.yaml","positions.csv"):
                    assert z.read(f)==(inputs/case/f).read_bytes(), case+" differs from the website"
        print("Both website presets match the repository test inputs.")
