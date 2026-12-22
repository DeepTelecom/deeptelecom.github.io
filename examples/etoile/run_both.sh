#!/usr/bin/env bash
# Run from the unzipped folder. Reuse one pinned environment for both independent cases.
set -euo pipefail
cd -- "$(dirname -- "$0")"
ROOT=$PWD
"${DEEPTELECOM_PYTHON:-python3}" -B stage.py
mode=${1:-all}
if [[ "$mode" == motion ]]; then
    for folder in A-bezier B-linear; do
        echo "Checking $folder"
        bash "$folder/run.sh" motion
    done
    exit 0
fi
if [[ "$mode" != all && "$mode" != smoke ]]; then
    echo "Usage: bash run_both.sh [motion|smoke|all]" >&2
    exit 2
fi
if ! command -v nvidia-smi >/dev/null || ! nvidia-smi -L | grep -q GPU; then
    echo "No NVIDIA GPU detected. For a local check use bash run_both.sh motion." >&2
    exit 1
fi
if [[ -z "${DEEPTELECOM_PYTHON:-}" ]]; then
    if [[ ! -x "$ROOT/A-bezier/generator/.conda-env/bin/python" ]]; then
        if [[ -z "${DEEPTELECOM_CONDA:-}" && -n "${CONDA_EXE:-}" ]]; then
            export DEEPTELECOM_CONDA="$CONDA_EXE"
        fi
        bash A-bezier/generator/scripts/setup_env.sh
    fi
    export DEEPTELECOM_PYTHON="$ROOT/A-bezier/generator/.conda-env/bin/python"
fi
if [[ "$DEEPTELECOM_PYTHON" != /* || ! -x "$DEEPTELECOM_PYTHON" ]]; then
    echo "DEEPTELECOM_PYTHON must be an absolute path to the prepared Python 3.11 executable." >&2
    exit 1
fi
export MPLBACKEND=Agg
exec "$DEEPTELECOM_PYTHON" -B run_pair.py "$mode"
