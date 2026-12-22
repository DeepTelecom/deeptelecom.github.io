# Étoile UAV example

This example reproduces the inputs downloaded from **Generate → UAV micro-Doppler**. It exercises two configurations of the public [UAV generator at 1baf591](https://github.com/kygoyuan2004/DeepTelecom_Partial/tree/1baf5911f8e235c15593426c2ff06e6f033c634a/generator). The folder includes input fingerprints and trajectories. The reference RF outputs and acceptance thresholds are pending review.

## Run from the repository root

With Python 3.10+ and NumPy, validate the inputs and the exported positions.

```bash
bash examples/etoile/run_both.sh motion
```

For the full simulations, use Linux, Python 3.10+, Conda or Miniforge, and an NVIDIA GPU with a working driver.

```bash
bash examples/etoile/run_both.sh
```

The launcher reconstructs the two site downloads using `site/uav/bundle.js`. It checks every input hash, creates one Python 3.11 environment with Sionna RT 2.0.1, runs two reduced tests and then runs both full flights. Initial setup needs network access. To use an existing compatible environment set `DEEPTELECOM_PYTHON` to the absolute Python path. To select a GPU set `DEEPTELECOM_GPU_ID`.

Flight A uses the Étoile Bézier corridor. Flight B switches to the straight path and the generator's linear starting point. Both use 28 GHz, pitch 30°, 10 m/s, sample index 0 and 25 scatterers. Each produces 2,048 synthetic snapshots over 102.4 ms. The input CSV lists the body positions in metres in Sionna's local coordinate frame. Maximum position error is 0.1 mm per coordinate. This is a motion check only.

## Review returned results

Work from this directory with Python and NumPy. Keep `expected_inputs.json` alongside `verify_results.py`.

```bash
python3 verify_results.py DeepTelecom-results.zip
python3 verify_results.py DeepTelecom-results.zip --repeat independent-run.zip
```

Use the first command on a trusted returned archive. The verifier reads the files without executing the contents. It checks input fingerprints, output checksums, the experiment, the scene, material properties, software version, sampling rate, number of solved snapshots, array dimensions, finite values, nonzero signal, motion and the PNG signature.

Use the second command after another person independently runs the same two configurations. The verifier compares A with A, then B with B. The first metric is the absolute dB difference of the mean squared magnitudes of the clean signals. The second metric averages squared magnitudes of the noisy complex STFT over time, normalizes each frequency profile to unit sum, and reports their L1 distance from 0 to 2. A different trajectory can produce a different echo.

With agreed thresholds, append `--max-db VALUE --max-l1 VALUE` using the team's approved numbers. Without them the report gives measurements only. Run outputs are synthetic and cannot establish accuracy against physical measurements. A passing check does not grant permission to redistribute data.
