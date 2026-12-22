"""Run the two exported Étoile packages unchanged and collect fresh full runs."""
from datetime import datetime, timezone
import json
from pathlib import Path
import os
import subprocess
import sys
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile

from verify_results import CASES, inspect_results

ROOT = Path(__file__).resolve().parent


def run(folder, mode):
    base = ROOT / folder
    before = set((base / "outputs").glob(mode + "-*"))
    print(f"\n{folder} / {mode}", flush=True)
    subprocess.run(["bash", "run.sh", mode], cwd=base, check=True)
    if mode == "motion":
        return
    fresh = set((base / "outputs").glob(mode + "-*")) - before
    if len(fresh) != 1:
        raise RuntimeError(f"Expected a single new {mode} folder for {folder}. Keep runs sequential.")
    result = fresh.pop()
    record = json.loads((result / "provenance.json").read_text())
    if record["mode"] != mode:
        raise RuntimeError("Unexpected run mode")
    return result


def gpu_info():
    info = subprocess.check_output(["nvidia-smi", "--query-gpu=index,name,driver_version",
                                    "--format=csv,noheader"], text=True).strip()
    return {"gpu_inventory": info.splitlines(),
            "selected_gpu": os.environ.get("DEEPTELECOM_GPU_ID", "0"),
            "completed_utc": datetime.now(timezone.utc).isoformat()}


def collect(results, device_info):
    # Only freshly generated run files are included. Never package the Conda environment.
    with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
        scratch = Path(tmp) / "checked.zip"
        with ZipFile(scratch, "w", compression=ZIP_DEFLATED) as pack:
            pack.writestr("environment.json", json.dumps(device_info, indent=2))
            for case, out in results.items():
                for p in sorted(out.rglob("*")):
                    if p.is_file() and not p.is_symlink():
                        pack.write(p, case + "/" + p.relative_to(out).as_posix())
        inspect_results(scratch)
        name = ROOT / "DeepTelecom-results.zip"
        if name.exists():
            name = ROOT / ("DeepTelecom-results-" + datetime.now().strftime("%Y%m%d-%H%M%S-%f") + ".zip")
        scratch.rename(name)
    print(f"\nBoth full runs passed the file and motion checks. Send {name.name} to the reviewer.")
    return name


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) == 2 else ""
    if mode not in ("smoke","all"):
        raise SystemExit("Use bash run_both.sh from the unzipped kit.")
    for case in CASES:
        run(case,"motion")
        run(case,"smoke")
    if mode == "all":
        collect({case:run(case,"full") for case in CASES}, gpu_info())
    else:
        print("Both reduced smoke runs completed. Full RF results are still needed.")
