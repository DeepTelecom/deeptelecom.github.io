"""Recreate the two browser downloads from the bundled generator, without executing JavaScript."""
import hashlib
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parent
SITE=ROOT.parents[1]/"site"
pin=json.loads((ROOT/"expected_inputs.json").read_text())
raw=(SITE/"uav"/"bundle.js").read_text(encoding="utf-8")
data=json.loads(raw.split("window.DT_UAV = ",1)[1].strip().removesuffix(";"))


def stage(folder, name, payload, expected):
    p=folder/name
    p.resolve().relative_to(folder.resolve())
    if hashlib.sha256(payload).hexdigest()!=expected:
        raise SystemExit(f"Version mismatch for {name}. Refresh the website and the test inputs together.")
    if p.exists():
        if p.read_bytes()!=payload:
            raise SystemExit(f"Preserved local edits to {p}. Use a clean folder to reproduce the test.")
        return
    p.parent.mkdir(parents=True,exist_ok=True)
    with p.open("xb") as f:
        f.write(payload)


for case in ("A-bezier","B-linear"):
    src=ROOT/"inputs"/case
    out=ROOT/case
    for name,sha in pin[case].items():
        stage(out,name,(src/name).read_bytes(),sha)
    job=json.loads((out/"run.json").read_text())
    if data["revision"]!=job["revision"] or data["hashes"]!=job["source_sha256"]:
        raise SystemExit("The generator version differs from the test case.")
    for name,sha in job["source_sha256"].items():
        stage(out,name,data["files"][name].encode("utf-8"),sha)
    print(case,"| inputs and bundled generator verified")
