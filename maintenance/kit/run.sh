#!/usr/bin/env bash
# Launch one independent scenario. No cloud service or HF download is required.
set -euo pipefail
cd -- "$(dirname -- "$0")"
mode=${1:-smoke}
case "$mode" in
  motion) exec "${DEEPTELECOM_PYTHON:-python3}" check_motion.py ;;
  smoke|full) ;;
  *) echo 'Usage: bash run.sh [motion|smoke|full]' >&2; exit 2 ;;
esac
if ! command -v nvidia-smi >/dev/null; then
  echo "This generator needs a Linux NVIDIA host. Use bash run.sh motion for the CPU check." >&2
  exit 1
fi
export DEEPTELECOM_GPU_ID="${DEEPTELECOM_GPU_ID:-0}"
export CUDA_VISIBLE_DEVICES="$DEEPTELECOM_GPU_ID" TF_FORCE_GPU_ALLOW_GROWTH=true
py="${DEEPTELECOM_PYTHON:-$PWD/generator/.conda-env/bin/python}"
if [[ ! -x "$py" && -z "${DEEPTELECOM_PYTHON:-}" ]]; then
  if [[ -n "${CONDA_EXE:-}" && -z "${DEEPTELECOM_CONDA:-}" ]]; then
    export DEEPTELECOM_CONDA="$CONDA_EXE"
  fi
  bash generator/scripts/setup_env.sh
fi
if [[ ! -x "$py" ]]; then echo "Set DEEPTELECOM_PYTHON to a Python 3.11 executable." >&2; exit 1; fi
export DEEPTELECOM_PYTHON="$py"
"$py" generator/scripts/preflight.py --config scenario.yaml
"$py" run_case.py "$mode"
