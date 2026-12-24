# DeepTelecom website

The website of DeepTelecom, a framework for wireless digital twins.
Developed by the Digital Future Institute (DFI), Khalifa University, with Zhejiang University and Great Bay University.

Explore Paris, Munich and Florence in 3D or plan a route on a 2D map of any of these cities. Choose base stations, receivers and materials, then download a scenario to run locally. It also hosts the UAV micro-Doppler generator used for the public DTUAV-V1 dataset.

- Website source: `site/` (static files, no build step)
- UAV examples and result checks: `examples/etoile/`
- Maintenance scripts: `maintenance/`
- New city map from OpenStreetMap and Sionna RT 2.2.1: `maintenance/build_city.py` (see the top of the file)
- Export checks: `verification/`

## Local preview

Extract the entire ZIP and keep the `site/` folder next to the two HTML files.

- Open `Open-DeepTelecom.html` for the full website. The 3D views require WebGL 2. The site opens the 2D planner if the browser lacks WebGL 2.
- Open `DeepTelecom-stations.html` for the standalone station comparison. It starts in Paris. Use **City** to switch to Munich or Florence.

The 2D planner works offline. Select **Expand** for a larger map, **Full area** to see its boundaries, or **Fit route** to return to the route and stations. Drag to pan and scroll or pinch to zoom. Press Esc to exit the expanded view. After editing `site/`, run `python3 maintenance/preview.py` from the project root to rebuild both HTML files.

### Comparing base stations

In **Generate → City channels**, choose **A route** and add at least two receiver points. Add or move a station to see its own curve. Pause or drag the slider to compare all stations at the same time. Select a station in the legend to isolate it. The **2D example** opens a separate editable route and also works without WebGL 2.

- In Paris, Munich and Florence, **Auto** uses stored street maps at 1.5 m for built-in sites at 3.5, 10 or 28 GHz. The Paris rooftop also has a 28 GHz UAV reference along the 70 m corridor. Solid preview curves use the stored scene settings. The preview interpolates dB values between pixel centres on the street map and between adjacent positions on the UAV corridor. The speed stays below the plot. Imported results and exported samples retain their original values. Gaps indicate missing data.
- Dashed curves estimate one-way, isotropic free-space gain from 3D distance and frequency. They omit buildings and antenna patterns. Select **Free space** to compare all sites under this same model. Transmit power affects received power in dBm, while path gain is expressed in dB.
- For a simulation with the actual configuration, download and run the city ZIP. Open **Load Sionna RT results** and select the matching `metadata.json` and `summary.csv` together. The browser checks the configuration and CSV checksum locally. Changing settings returns the chart to the preview.

### UAV flight path and echo

In **Generate → UAV micro-Doppler**, choose **+ Add a base station**. Click a roof or street, or enter X, Y and height in metres and choose **Add at coordinates**. Press Esc to cancel. Select a station to edit its coordinates, move it on the map or remove it. The map shares up to 16 station positions with City channels. City transmit powers, array settings and antenna angles apply only to City channels. The standalone UAV page also accepts station coordinates without WebGL.

Use **Echo from** or a numbered map label to compare stations at the same point in the flight. Each station transmits and receives its own echo. The model keeps the same flight, seed and scattering points for all stations. Custom and multi-station samples use a symmetric ±3.2 kHz Doppler axis. The original one-station Étoile preset keeps the published range.

**Save YAML** exports the selected station. **Download all stations** exports one ZIP with a station manifest and a runnable folder for each station. From the extracted root, run `python3 check_motion.py` to check all motion traces. Use `bash run.sh smoke` or `bash run.sh full` on a supported GPU to process the stations in order. Results go to `BS-01/outputs/`, `BS-02/outputs/` and so on. A single station keeps the original ZIP layout.

Click the map outside station placement mode to draw the flight, point by point. **Full route** plays the whole flight: the drone on the map, the trajectory plot and the route echo share one playhead. Drag the slider to seek. With reduced motion turned on in your system, press **Play** to start.

The echo is a free-space, line-of-sight preview computed in the browser (48-snapshot Hann windows at 20 kHz, 512-point FFT). It does not include the city. **Sample 0** shows the 102.4 ms sample that the run package exports; **Sample here** moves it along the route.

**Points per blade** is 3 by default, as in the published dataset. Only you change it (1 to 20). It is written to `points_per_blade` in `scenario.yaml`. **Reference settings** restores 30° pitch, 28 GHz and 3 points.

To test the site with the same paths as the deployed version, run `python3 -m http.server 8000 --bind 127.0.0.1 --directory site` and visit [localhost](http://127.0.0.1:8000/).

## Publish

Every push to `main` that changes `site/` deploys the site to https://deeptelecom.github.io/ with GitHub Pages (`.github/workflows/pages.yml`).
In the repository settings, open **Pages** and set **Source** to **GitHub Actions** once.

## Run the checks

```bash
python3 verification/check.py
bash examples/etoile/run_both.sh motion
```

They need Python 3.10+, NumPy and Node.js. No GPU is needed.

## Data and code

- Dataset: [DTUAV-V1 on Hugging Face](https://huggingface.co/datasets/KYGOYUAN/DeepTelecom_Partial)
- Generator and dataset tools: [DeepTelecom_Partial](https://github.com/kygoyuan2004/DeepTelecom_Partial)
- Paper: [arXiv 2610.14545](https://arxiv.org/abs/2610.14545)

All generated data is synthetic.

## Licence and citation

The code in this repository is under the Apache License 2.0 (`LICENSE`). The bundled UAV generator keeps its own upstream licence.
To cite DeepTelecom, use `CITATION.cff` (GitHub shows it as "Cite this repository").

If you have any issue, contact the developer of the website, Brahim Mefgouda:
mefgoudabrahim@gmail.com
