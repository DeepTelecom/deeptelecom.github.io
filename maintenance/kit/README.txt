DeepTelecom | One synthetic UAV sample
======================================
Developed by the Digital Future Institute (DFI), Khalifa University.

The scenario is in scenario.yaml. The class, sample index and pinned upstream
revision are in run.json. The generator/ directory contains the upstream Python
source, setup, preflight, reference YAML and verifier. It does not include
Sionna, external scene assets or the Hugging Face dataset.

On macOS or Linux with Python and NumPy, check the 2,048 positions locally.

    python3 check_motion.py

On Linux with a working NVIDIA driver and Conda or Miniforge on PATH, run
the following in the folder containing run.sh.

    bash run.sh smoke
    bash run.sh full

The first GPU launch installs dependencies into generator/.conda-env if needed.
Set DEEPTELECOM_PYTHON to the absolute path of a preconfigured Python 3.11
executable to reuse an environment. Use DEEPTELECOM_GPU_ID to select a GPU.

Smoke is an installation check with eight snapshots and stride two. It changes
the time window. Only full uses 2,048 snapshots and stride one. Each invocation
creates a new folder under outputs/. Open preview.html inside that folder to see
your spectrogram and links to NPZ, metadata, YAML and provenance.json. The
provenance file includes the simulator version, built-in scene, material values
at the selected frequency and file digests. positions.csv always describes the
full run. The smoke check does not compare its eight positions against this CSV.

The position tolerance in full mode is 0.1 mm per coordinate. The wrapper also
checks the channel and signal dimensions, finite values and a nonzero return.
These checks cannot establish RF accuracy or byte equality with released data.
For a numerical RF comparison, obtain a reference and tolerances from the team.
Keep experimental runs separate from DTUAV-V1. The blade-only control contains
one tip. Other presets model one UAV with a body and four two-blade rotors.
The generator uses the built-in scene materials. If you changed materials on the
website, materials.json holds their values and scenario.yaml points to it.
Single-antenna isotropic vertical polarization is fixed in this version.

Source and documentation are provided with LICENSE and third-party notices.
The license for the public data must be confirmed separately with the publishers.

If you have any issue, contact the developer of the website, Brahim Mefgouda:
mefgoudabrahim@gmail.com
