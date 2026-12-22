# DeepTelecom website

The website of DeepTelecom, a framework for wireless digital twins.
Developed by the Digital Future Institute (DFI), Khalifa University, with Zhejiang University and Great Bay University.

The site lets you explore Paris, Munich and Florence in 3D, set up a scenario (base stations, receivers, materials), and download everything needed to generate the data on your own machine. It also hosts the UAV micro-Doppler generator used for the public DTUAV-V1 dataset.

- Website source: `site/` (static files, no build step)
- UAV examples and result checks: `examples/etoile/`
- Maintenance scripts: `maintenance/`
- Export checks: `verification/`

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

If you have any issue, contact mefgoudabrahim@gmail.com
