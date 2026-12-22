"""Review full Étoile runs without a GPU. Requires NumPy, no Sionna installation."""
import argparse
import hashlib
import io
import json
from pathlib import Path
from zipfile import ZipFile, BadZipFile

import numpy as np

CASES = {"A-bezier":"etoile_bezier","B-linear":"linear"}
PINNED = json.loads(Path(__file__).with_name("expected_inputs.json").read_text())
BASE = "pitch30_v10/pitch30_v10_0000"
TENSOR, PNG = "tensors/" + BASE + ".npz", "images/" + BASE + ".png"


def need(test, message):
    if not test:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def inspect_case(z, key, model):
    def read(name):
        return z.read(key + "/" + name)
    rec = json.loads(read("provenance.json"))
    need(rec["mode"] == "full", key+" requires a full run")
    hashes = rec["sha256"]
    for f, value in PINNED[key].items():
        need(digest(read(f)) == value, f"{key} input differs from the selected flight ({f})")
    need({TENSOR,PNG,"database/metadata.csv",*PINNED[key]}.issubset(hashes),key+" incomplete checksums")
    for name,value in hashes.items():
        need(digest(read(name)) == value, f"{key} checksum mismatch ({name})")
    need(rec["experiment"] == json.loads(read("run.json")), key+" run record differs")
    need(rec["versions"]["sionna-rt"] == "2.0.1", key+" wrong simulator")
    scene = rec["scene"]
    need(scene["source"] == "sionna.rt.scene.etoile",key+" wrong scene")
    need(len(scene.get("scene_xml_sha256") or "") == 64, key+" missing scene fingerprint")
    need(bool(scene["materials"]),key+" missing material values")
    for material in scene["materials"].values():
        need(np.isfinite([material["relative_permittivity"], material["conductivity_s_per_m"]]).all(),
             key+" invalid material data")
    need(read(PNG).startswith(b"\x89PNG\r\n\x1a\n"), key+" wrong PNG signature")
    reference = np.loadtxt(io.BytesIO(read("positions.csv")),delimiter=",",skiprows=1)[:,2:]
    with np.load(io.BytesIO(read(TENSOR)),allow_pickle=False) as data:
        meta = json.loads(str(data["metadata_json"]))
        need(meta == rec["sample"], key+" tensor metadata differs from provenance")
        for k,v in dict(class_id="pitch30_v10",scene_name="etoile",num_snapshots=2048,
                        body_trajectory_model=model,carrier_frequency_hz=28e9,sampling_rate_hz=20000,
                        num_scatterers=25,degree=30,body_speed_m_s=10,rt_snapshot_stride=1,
                        rt_snapshots_solved=2048).items():
            need(meta[k]==v, f"{key} unexpected {k}")
        for name,shape in {"uav_positions_m":(2048,1,3),"csi_one_way":(2048,25),"signal_clean":(2048,),
                           "signal_noisy":(2048,), "path_counts":(2048,25)}.items():
            a=data[name]
            need(a.shape == shape and np.isfinite(a).all(),key+" invalid "+name)
        need(np.any(data["path_counts"]>0),key+" has no propagation paths")
        delta = float(np.max(np.abs(data["uav_positions_m"][:,0]-reference)))
        need(delta <= 0.0001, f"{key} position error exceeds 0.1 mm")
        clean = data["signal_clean"].astype(np.complex128)
        power = np.mean(np.abs(clean)**2)
        need(np.isfinite(power) and power > 0,key+" empty or invalid signal")
        stft = data["S_complex"].astype(np.complex128)
        f,t=data["f_axis"],data["t_axis"]
        need(stft.shape==(len(f),len(t)) and len(f)==512 and len(t)>0 and np.isfinite(stft).all(),
             key+" invalid STFT")
        need(np.isfinite(f).all() and np.isfinite(t).all(), key+" invalid axes")
        profile = np.mean(np.abs(stft)**2,axis=1)
        need(np.isfinite(profile.sum()) and profile.sum()>0, key+" empty spectrum")
        print(f"{key} | file and motion checks passed | max coordinate error {delta*1000:.5f} mm"
              f" | clean mean-square {power:.8g} | spectral peak {f[profile.argmax()]:.3f} Hz")
        return dict(power=power,profile=profile/profile.sum(),scene=scene,f=f,t=t,versions=rec["versions"])


def inspect_results(path):
    print(f"\nReading {Path(path).name}")
    with ZipFile(path) as z:
        need(len(z.namelist()) == len(set(z.namelist())), "Duplicate file names")
        env=json.loads(z.read("environment.json"))
        need(bool(env["gpu_inventory"]), "Missing GPU details")
        result={k:inspect_case(z,k,v) for k,v in CASES.items()}
        need(result["A-bezier"]["scene"]==result["B-linear"]["scene"],"Different scene or materials between flights")
        return result


def compare(ref, rerun, max_db=None, max_l1=None):
    accepted=True
    for key in CASES:
        x,y=ref[key],rerun[key]
        need(x["scene"]==y["scene"],key+" scene or material mismatch")
        need(np.array_equal(x["f"],y["f"]) and np.array_equal(x["t"],y["t"]),key+" STFT axes differ")
        if x["versions"]!=y["versions"]:
            print(key+" | dependency versions differ, review both provenance files")
        db=abs(10*(np.log10(y["power"])-np.log10(x["power"])))
        l1=float(np.abs(y["profile"]-x["profile"]).sum())
        print(f"{key} against its repeat | absolute power difference {db:.7g} dB | spectrum L1 {l1:.7g}")
        if max_db is not None:
            accepted &= bool(db<=max_db and l1<=max_l1)
    if max_db is None:
        print("No RF thresholds supplied. The differences are descriptive only.")
    else:
        need(accepted,"A repeat exceeds the supplied RF tolerances")
        print("Both repeats meet the supplied tolerances for these two metrics.")


if __name__ == "__main__":
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("archive",type=Path)
    ap.add_argument("--repeat",type=Path)
    ap.add_argument("--max-db",type=float)
    ap.add_argument("--max-l1",type=float)
    a=ap.parse_args()
    if a.max_db is not None or a.max_l1 is not None:
        if (a.repeat is None or a.max_db is None or a.max_l1 is None or
                not np.isfinite([a.max_db,a.max_l1]).all() or a.max_db<0 or not 0<=a.max_l1<=2):
            ap.error("Use --repeat with both non-negative thresholds. Maximum spectrum L1 is 2.")
    try:
        first=inspect_results(a.archive)
        if a.repeat:
            need(digest(a.archive.read_bytes())!=digest(a.repeat.read_bytes()),"Supply an independent run, not the same archive")
            compare(first,inspect_results(a.repeat),a.max_db,a.max_l1)
        else:
            print("Integrity and motion only. Independent numerical RF comparison is pending.")
    except (KeyError,ValueError,OSError,BadZipFile,TypeError,IndexError,EOFError) as e:
        raise SystemExit(f"Verification stopped: {e}")
