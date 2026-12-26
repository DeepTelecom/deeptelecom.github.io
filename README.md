<h1 align="center">DeepTelecom</h1>
<p align="center"><strong>Wireless digital twins for channel simulation and UAV micro-Doppler</strong></p>
<p align="center">
  <a href="https://deeptelecom.github.io/"><strong>Open the website</strong></a> &nbsp; · &nbsp;
  <a href="https://deeptelecom.github.io/#uav">UAV generator</a> &nbsp; · &nbsp;
  <a href="https://deeptelecom.github.io/#docs">Docs</a> &nbsp; · &nbsp;
  <a href="https://huggingface.co/datasets/KYGOYUAN/DeepTelecom_Partial">Dataset</a> &nbsp; · &nbsp;
  <a href="#reproduce-the-paris-reference">Paris reference</a> &nbsp; · &nbsp;
  <a href="https://arxiv.org/abs/2610.14545">Paper</a>
</p>

| [Paris](https://deeptelecom.github.io/#route-etoile) | [Munich](https://deeptelecom.github.io/#route-munich) | [Florence](https://deeptelecom.github.io/#route-florence) |
| :---: | :---: | :---: |
| [![Simulated radio paths near the Arc de Triomphe in Paris](site/img/map-etoile.webp)](https://deeptelecom.github.io/#route-etoile) | [![Simulated radio paths near the Frauenkirche in Munich](site/img/map-munich.webp)](https://deeptelecom.github.io/#route-munich) | [![Simulated radio paths near the Duomo in Florence](site/img/map-florence.webp)](https://deeptelecom.github.io/#route-florence) |

DeepTelecom lets researchers compare wireless channels along a route and simulate radar echoes from UAV rotors. Configure a scenario in the browser, preview the signal, then download the code and settings to run it locally with Sionna RT. All radio data is synthetic.

Developed by the **Digital Future Institute at Khalifa University** in collaboration with **Zhejiang University** and **Great Bay University**.

## City channels

Select a city image to open its 2D planner. In [Paris](https://deeptelecom.github.io/#route-etoile), click **+ Arc de Triomphe** to add a third station. Drag a station or waypoint, then pause playback to compare path gain across stations at the same receiver position.

The [3D editor](https://deeptelecom.github.io/#generate) supports up to **16 base stations** and **2,000 input points**. Choose a pedestrian or UAV receiver, set the antenna arrays and adjust the material properties of buildings.

<details>
<summary><strong>How to read the path gain curves</strong></summary>

| Curve | How to read it |
| --- | --- |
| Solid preview | Interpolated path gain from a stored street map or UAV flight corridor. Gaps indicate missing data. |
| Dashed preview | Free-space estimate based on distance and frequency. It excludes buildings and antenna patterns. |
| Imported result | Path gain from a local Sionna RT run with the matching configuration. |

Select **Free space** to compare stations under the same model. Select a station in the legend to isolate its curve. Interpolation affects only the preview.

</details>

<details>
<summary><strong>Map controls, receiver coordinates and preview frequencies</strong></summary>

- Drag to pan and scroll or pinch to zoom. Use **Expand** to enlarge the map, **Full area** to show its boundaries and **Fit route** to bring the route and stations back into view. Press Esc to leave the expanded view.
- Choose **A route** and place at least two waypoints, or select **Fixed points**. Import or export a CSV with one `x, y, z` position per row, in metres.
- In **Auto**, the three cities have stored street maps for built-in stations at 3.5, 10 and 28 GHz, with the receiver at 1.5 m. The Paris rooftop station also has a 28 GHz reference along the UAV corridor at 70 m altitude.

</details>

## UAV micro-Doppler

In the [UAV generator](https://deeptelecom.github.io/#uav), each base station transmits a signal and records its own echo from the UAV. All stations share the same flight, random seed and scattering points. The browser shows an approximate line-of-sight echo in free space. Run the downloaded package to include the surrounding scene.

| Level hover | 30° pitch | 45° pitch | Isolated blade |
| :---: | :---: | :---: | :---: |
| [![Level hover, DTUAV-V1-000007](site/assets/images/samples/DTUAV-V1-000007.png)](site/assets/images/samples/DTUAV-V1-000007.png) | [![Flight at 30 degrees, DTUAV-V1-011252](site/assets/images/samples/DTUAV-V1-011252.png)](site/assets/images/samples/DTUAV-V1-011252.png) | [![Flight at 45 degrees, DTUAV-V1-022488](site/assets/images/samples/DTUAV-V1-022488.png)](site/assets/images/samples/DTUAV-V1-022488.png) | [![Single blade-tip control, DTUAV-V1-033705](site/assets/images/samples/DTUAV-V1-033705.png)](site/assets/images/samples/DTUAV-V1-033705.png) |

These 28 GHz spectrograms come from [DTUAV-V1](https://huggingface.co/datasets/KYGOYUAN/DeepTelecom_Partial), which contains **44,988 synthetic samples**. Each image spans 102.4 ms. Time runs horizontally and Doppler shift vertically. The isolated blade shows the periodic return from a single rotating tip. [View sample parameters](https://deeptelecom.github.io/en/gallery/).

### Compare echoes from the same flight

1. In **Generate → UAV micro-Doppler**, choose a flight condition. Click the map to draw a custom route.
2. Select **+ Add a base station**. Click a roof or street, or enter coordinates in metres and select **Add at coordinates**. Use **Echo from** to switch stations at the same instant.
3. Select **Full route** to replay the flight, trajectory and echo together. On a curved route, use **Sample here** to select which 102.4 ms window to export.

<p align="center">
  <a href="site/assets/images/scenes/etoile-trajectory-overview.png"><img src="site/assets/images/scenes/etoile-trajectory-overview.webp" width="49%" alt="Paris Étoile scene with the rooftop base station and the full curved UAV flight corridor"></a>
  <a href="site/assets/images/trajectories/representative-trajectories.png"><img src="site/assets/images/trajectories/representative-trajectories.png" width="49%" alt="Top views of UAV motion during four 102.4 ms samples, including two stationary controls"></a>
</p>

The Paris flight corridor spans 88.9 m at a nominal altitude of 70 m. At 10 m/s, the UAV travels about 1.02 m during one 102.4 ms sample. In the hover and isolated-blade examples, the rotor centre stays fixed.

<details>
<summary><strong>Echo preview, blade settings and station placement</strong></summary>

- The preview uses 48-snapshot Hann windows at 20 kHz and a 512-point FFT.
- Custom and multi-station samples use a ±3.2 kHz Doppler axis. The original single-station Étoile preset keeps the published range.
- **Points per blade** sets `points_per_blade` in `scenario.yaml` from 1 to 20 for the quadrotor. **Reference settings** restores 30° pitch, 28 GHz and three points per blade. The isolated-blade control uses one tip.
- The 3D map shares up to 16 station positions with **City channels**. City transmit powers, antenna arrays and pointing angles apply only to channel simulations. Select a station to edit, move or remove it. Press Esc to cancel placement.
- The [standalone UAV editor](https://deeptelecom.github.io/uav/) accepts station coordinates without WebGL. With reduced motion enabled, press **Play** to start playback.

</details>

## Run the simulations locally

The ZIP files include the generator and configuration. City channels and UAV echoes use different Sionna RT versions. Keep their Python environments separate.

### City channel package

In **Generate → City channels**, set the route and select **Download city ZIP**. Extract the ZIP and run these commands from its root in Bash. Use Python 3.10 or later with **Sionna RT 2.2.1**. CPU runs also require LLVM.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python deeptelecom_generate.py config.json
```

To plot the simulation, return to the same route, open **Load Sionna RT results** and select `metadata.json` and `summary.csv` from the same output folder. The browser checks the configuration and CSV checksum locally. Editing the scenario restores the preview.

<details>
<summary><strong>Output files and run metadata</strong></summary>

| File | Contents |
| --- | --- |
| `channels.npz` | Channel coefficients, delays, Doppler shifts, path gains and the strongest station at each position |
| `paths.npz` | Path vertices and interaction types |
| `summary.csv` | Path gain and received power for each receiver–station pair |
| `coverage.npz` | Per-station path gain and grid coordinates when coverage is enabled |
| `metadata.json` | Configuration, software versions, scene details, material properties and file checksums |

The generator writes to `deeptelecom_out/` by default. Repeated runs create numbered folders. Keep each run’s metadata with its outputs.

</details>

### UAV micro-Doppler package

| Action | What you get |
| --- | --- |
| **Download run package** | One runnable ZIP for a single station |
| **Download all 3 stations** (example) | One ZIP with a `stations.json` manifest and a run folder per station. The button shows the station count. |
| **Save YAML** or **Save BS 2 YAML** | Configuration for the selected station only |
| **Save positions CSV** | The UAV positions for the selected sample |

Extract the ZIP. From its root, check the flight positions for every station with Python and NumPy. No GPU is required for this step.

```bash
python3 check_motion.py
```

For echo generation, use Linux, an NVIDIA GPU with a working driver, and Conda or Miniforge. The launcher creates a separate **Sionna RT 2.0.1** environment. The smoke test runs eight snapshots. A full run generates 2,048 snapshots per station.

```bash
bash run.sh smoke
bash run.sh full
```

Open `preview.html` inside the new run directory under `outputs/`. Multi-station runs execute in sequence and write to `BS-01/outputs/`, `BS-02/outputs/` and so on. See the [Étoile examples](examples/etoile/) for two reproducible flight inputs.

## Reproduce the Paris reference

The [fixed reference case](site/reference/) uses **two base stations, 23 receiver positions and a 28 GHz carrier**. The published run contains **12,646 paths**. This case has its own configuration, separate from the editable Paris demo.

Open [Docs](https://deeptelecom.github.io/#docs) and select **Reference scenario → Download the reference scenario**. Extract the ZIP into a fresh folder. With the city environment active, run these commands there.

```bash
python deeptelecom_generate.py config.json
python compare.py deeptelecom_out
```

The script checks the inputs, Sionna RT version, checksums and positions. It compares your output with the [reference values](site/reference/reference.json) within **0.5 dB** for path gain, **1 ns** for the strongest-path delay and **5%** for path count.

**Why path gain and received power differ.** At [receiver 17](site/reference/summary.csv), BS 2 has the higher path gain. BS 1 transmits at 44 dBm and BS 2 at 30 dBm. That 14 dB difference gives BS 1 a 0.57 dB advantage in received power. The `best_station` column identifies the station with the highest path gain.

<details>
<summary><strong>Run the reference directly from a clone</strong></summary>

From the repository root, use a fresh directory to keep the reference inputs separate from your own experiments. These Bash commands use the same files as the website download.

```bash
run_dir="$(mktemp -d)"
cp site/reference/{config.json,reference.json} "$run_dir/"
cp site/tools/deeptelecom_generate.txt "$run_dir/deeptelecom_generate.py"
cp site/reference/compare.txt "$run_dir/compare.py"
cd "$run_dir"
python3 -m venv .venv
source .venv/bin/activate
python -m pip install sionna-rt==2.2.1
python deeptelecom_generate.py config.json
python compare.py deeptelecom_out
```

To check the route with NumPy alone, run `python deeptelecom_generate.py config.json --check`. This skips ray tracing.

</details>

## Run the website locally

```bash
git clone https://github.com/DeepTelecom/deeptelecom.github.io.git
cd deeptelecom.github.io
python3 -m http.server 8000 --bind 127.0.0.1 --directory site
```

Open [http://127.0.0.1:8000/](http://127.0.0.1:8000/). The website uses static files and needs no build step. The 3D view requires WebGL 2. Browsers without it open the 2D planner.

**Offline use.** Extract the [repository ZIP](https://github.com/DeepTelecom/deeptelecom.github.io/archive/refs/heads/main.zip) and keep `site/` beside both HTML files. Open `Open-DeepTelecom.html` for the full site or `DeepTelecom-stations.html` for the standalone comparison. Use **City** to switch maps.

<details>
<summary><strong>Development, export checks and GitHub Pages</strong></summary>

Edit the static files in [site/](site/). From the repository root, rebuild both offline entry points after changing the site.

```bash
python3 maintenance/preview.py
```

Run the export and motion checks with Python 3.10+, NumPy, Node.js and Bash. These checks cover city configurations, UAV trajectories, station exports and the reference inputs. They run without a GPU and skip RF simulation.

```bash
python3 verification/check.py
bash examples/etoile/run_both.sh motion
```

To add a city, follow the instructions in [build_city.py](maintenance/build_city.py). The script builds a scene from OpenStreetMap buildings and computes coverage and propagation paths with Sionna RT 2.2.1.

For deployment, set **Settings → Pages → Source** to **GitHub Actions**. The [Pages workflow](.github/workflows/pages.yml) publishes `site/` when a push to `main` changes the site or the workflow itself. A README-only change leaves the deployed site unchanged.

</details>

## Research and citation

[DeepTelecom-Bench v0.1](https://deeptelecom.github.io/#benchmark) proposes UAV localization, channel prediction and beam selection. Official splits, baselines and evaluation scripts are in preparation.

The city generator uses built-in or user-edited materials. The calibrated material set and reconfigurable intelligent surface (RIS) configurations are outside the scope of these downloads. Our long-term goal is a self-evolving multimodal wireless world model that uses RF measurements to refine scene geometry and material properties.

If you use DeepTelecom, cite [Wang et al., *DeepTelecom: A Differentiable Multimodal Framework for Channel Twinning in Dynamic Heterogeneous Wireless Environments*](https://arxiv.org/abs/2610.14545). GitHub’s **Cite this repository** option uses [CITATION.cff](CITATION.cff).

## License and support

The [Apache License 2.0](LICENSE) covers this repository’s code. The bundled [DTUAV-V1 generator from Zhejiang University](https://github.com/kygoyuan2004/DeepTelecom_Partial) retains its upstream license. Confirm data usage rights separately with the dataset publishers. Building data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

[Report an issue](https://github.com/DeepTelecom/deeptelecom.github.io/issues) or contact [Brahim Mefgouda](mailto:mefgoudabrahim@gmail.com).
