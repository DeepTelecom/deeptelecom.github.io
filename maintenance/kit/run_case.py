"""Run the pinned upstream CLI, verify the generated sample and capture provenance."""
import hashlib
import html
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
from importlib.metadata import version
from pathlib import Path

import numpy as np
from check_motion import ROOT, dt

SCENES = {"etoile", "munich", "florence"}   # Sionna RT built-in scenes the website offers


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def record_materials(cfg):
    # Re-open the built-in scene at the run frequency with the same generator.
    import sionna.rt as rt
    scene, ref = dt.load_rt_scene(cfg)
    xml = Path(getattr(rt.scene, cfg["scene_name"]))
    props = {}
    for name, material in scene.radio_materials.items():
        props[str(name)] = {label: float(np.asarray(getattr(material, key)).reshape(-1)[0])
                            for key, label in (("relative_permittivity", "relative_permittivity"),
                                               ("conductivity", "conductivity_s_per_m"))}
    return {"source": ref, "scene_xml_sha256": sha(xml) if xml.is_file() else None,
            "material_source": ("Sionna RT built-in scene with the values in materials.json"
                                if cfg.get("calibrated_materials_json") else "Sionna RT built-in scene, no calibration override"),
            "materials": props}


def check_result(out, cid, cfg, mode):
    identifier = cid + "_0000"
    tensor = out / "tensors" / cid / (identifier + ".npz")
    image = out / "images" / cid / (identifier + ".png")
    count = 8 if mode == "smoke" else 2048
    with np.load(tensor, allow_pickle=False) as z:
        meta = json.loads(str(z["metadata_json"]))
        if (meta["class_id"] != cid or meta["num_snapshots"] != count or
            meta["scene_name"] != cfg["scene_name"] or meta["body_trajectory_model"] != cfg["body_trajectory_model"] or
            meta["carrier_frequency_hz"] != float(cfg["carrier_frequency_hz"]) or
            meta["rt_snapshot_stride"] != (2 if mode == "smoke" else 1)):
            raise ValueError("Output metadata disagrees with the selected run")
        n = 1 if cid == "single_blade_v0" else 1 + 8 * cfg["points_per_blade"]
        if z["csi_one_way"].shape != (count, n) or z["signal_clean"].shape != (count,):
            raise ValueError("Unexpected channel or signal shape")
        for key in ("csi_one_way", "S_complex", "signal_clean", "signal_noisy"):
            if not np.isfinite(z[key]).all():
                raise ValueError(f"Non-finite values in {key}")
        if not np.any(z["path_counts"] > 0) or not np.any(z["signal_clean"]):
            raise ValueError("No usable return. Check base station position and propagation settings.")
        if mode == "full":
            ref = np.loadtxt(ROOT / "positions.csv", skiprows=1, delimiter=",")
            np.testing.assert_allclose(z["uav_positions_m"][:, 0], ref[:, 2:], rtol=0, atol=0.0001)
    if image.read_bytes()[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("Missing or invalid PNG")
    return tensor, image, meta


def main(mode):
    if mode not in {"smoke", "full"}:
        raise SystemExit("Choose smoke or full")
    job = json.loads((ROOT / "run.json").read_text(encoding="utf8"))
    cid = job["class_id"]
    cfg = dt.read_simple_yaml(ROOT / "scenario.yaml")
    if cid not in dt.RT_CLASS_SPECS or cfg["scene_name"] not in SCENES or cfg["scene_xml_path"] or cfg["calibrated_materials_json"] not in ("", "materials.json"):
        raise SystemExit("This launcher supports the built-in Étoile, Munich and Florence scenes only")
    if cfg["calibrated_materials_json"] and not (ROOT / "materials.json").is_file():
        raise SystemExit("scenario.yaml asks for materials.json, which is missing")
    cfg = dt.resolve_config_paths(cfg, ROOT / "scenario.yaml")   # materials.json next to scenario.yaml
    for file, digest in job["source_sha256"].items():
        if sha(ROOT / file) != digest:
            raise SystemExit(f"Bundled source changed: {file}")
    versions = {k: version(k) for k in ("sionna", "sionna-rt", "mitsuba", "drjit", "tensorflow", "numpy", "scipy", "matplotlib", "Pillow")}
    if versions["sionna-rt"] != job["sionna_rt"]:
        raise SystemExit(f'Expected Sionna RT {job["sionna_rt"]}. Use an isolated environment.')
    versions["python"] = platform.python_version()
    base = ROOT / "outputs"
    base.mkdir(exist_ok=True)
    out = Path(tempfile.mkdtemp(prefix=mode + "-", dir=base))
    print(f"Output folder {out}", flush=True)
    for name in ("run.json", "scenario.yaml", "positions.csv", "materials.json"):
        if (ROOT / name).is_file():
            shutil.copyfile(ROOT / name, out / name)
    cmd = [sys.executable, str(ROOT / "generator/src/build_rt_uav_stft_dataset.py"),
           "--config", str(out / "scenario.yaml"), "--root", str(out), "--classes", cid,
           "--start-index", "0", "--end-index", "0", "--max-new-samples", "1"]
    if mode == "smoke":
        cmd += ["--snapshot-override", "8", "--rt-snapshot-stride", "2"]
    subprocess.run(cmd, check=True)
    subprocess.run([sys.executable, str(ROOT / "generator/src/verify_uav_kinematics.py"),
                    "--root", str(out), "--verify-only"], check=True)
    tensor, image, meta = check_result(out, cid, cfg, mode)
    report = {"experiment": job, "mode": mode, "versions": versions,
              "gpu_id": os.environ.get("DEEPTELECOM_GPU_ID", "0"),
              "scene": record_materials(cfg), "sample": meta,
              "checks": "finite arrays, nonzero return, dimensions, metadata and UAV motion",
              "sha256": {str(f.relative_to(out)): sha(f) for f in out.rglob("*") if f.is_file()}}
    (out / "provenance.json").write_text(json.dumps(report, indent=2, allow_nan=False), encoding="utf8")
    label = "Installation check · reduced sampling" if mode=="smoke" else "Full synthetic sample"
    title = html.escape(f'{cid} · {cfg["body_trajectory_model"]} · {cfg["carrier_frequency_hz"]/1e9:g} GHz')
    (out / "preview.html").write_text(f"""<!doctype html><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>DeepTelecom UAV result</title>
<style>body{{max-width:760px;margin:5vh auto;padding:20px;background:#152036;color:#fff;font:17px/1.6 system-ui}}a{{color:#ffd9a0;margin-right:20px}}img{{width:100%;max-width:512px}}</style>
<p>DeepTelecom / {label}</p><h1>{title}</h1>
<p>{meta['num_snapshots']} snapshots · {meta['num_scatterers']} scatterers · {meta['rt_snapshots_solved']} ray-traced snapshots</p>
<img src="{image.relative_to(out).as_posix()}" alt="Generated micro-Doppler spectrogram">
<p>Time increases to the right. Doppler frequency increases upward.</p>
<a href="{tensor.relative_to(out).as_posix()}">NPZ</a><a href="database/metadata.csv">Metadata</a>
<a href="scenario.yaml">YAML</a><a href="provenance.json">Run record</a>
<p>These checks cover inputs and output integrity. RF agreement with measurements remains untested.</p>""", encoding="utf8")
    print(f"Open {out / 'preview.html'}")


if __name__ == "__main__":
    main(sys.argv[1])
