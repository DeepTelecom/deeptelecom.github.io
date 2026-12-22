"""Recompute sample zero with the upstream motion function. Requires only NumPy."""
import json
import sys
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "generator/src"))
import build_rt_uav_stft_dataset as dt


def body_path(cfg, class_id):
    """Match the random draws before build_body_path in the pinned generate_case."""
    offset = 100000 * list(dt.RT_CLASS_SPECS).index(class_id)
    rng = np.random.default_rng(int(cfg["random_seed"]) + offset)
    for key in ("rotor_frequency_jitter_fraction", "blade_radius_jitter_fraction"):
        j = float(cfg.get(key, 0))
        rng.uniform(1 - j, 1 + j)
    rng.uniform(float(cfg["noise_snr_min_db"]), float(cfg["noise_snr_max_db"]))
    start = np.array([cfg["body_position_" + k] for k in "xyz"], dtype=float)
    j = float(cfg.get("position_jitter_m", 0))
    if j:
        start += rng.uniform(-j, j, 3)
    spec = dt.RT_CLASS_SPECS[class_id]
    return dt.build_body_path(cfg=cfg, spec=spec, rng=rng,
        num_snapshots=int(cfg["num_snapshots"]), sampling_rate_hz=float(cfg["sampling_rate_hz"]),
        linear_position0=start, linear_velocity0=np.array([spec.body_speed_m_s, 0., 0.]))


def main():
    args = json.loads((ROOT / "run.json").read_text(encoding="utf8"))
    cfg = dt.read_simple_yaml(ROOT / "scenario.yaml")
    pos = body_path(cfg, args["class_id"])["positions"]
    ref = np.loadtxt(ROOT / "positions.csv", skiprows=1, delimiter=",")
    np.testing.assert_allclose(ref[:, 1], np.arange(len(pos)) / cfg["sampling_rate_hz"], atol=1e-10)
    np.testing.assert_allclose(pos, ref[:, 2:], rtol=0, atol=0.0001)
    print(f"Motion check passed for {len(pos)} snapshots. RF simulation was skipped.")


if __name__ == "__main__":
    main()
