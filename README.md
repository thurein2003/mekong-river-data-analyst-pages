# Mekong River Water Quality and Fish Health

[Open the public GitHub Pages dashboard](https://thurein2003.github.io/mekong-river-data-analyst-pages/)

The dashboard displays public measurements and fish-observation records for the Mekong–Lancang basin. The downloadable public edition is **v1.2.0**. It includes 12,435 environmental records, 14 fish-event index entries, and 100 mentions from 65 distinct articles. Myanmar has no public station chemistry in this edition. Its indexed fish-event report remains unresolved.

## Preview locally

Run `python3 -m http.server 8000 --directory docs`, then open `http://127.0.0.1:8000/`. The dashboard runs in the browser and ships with a pinned Plotly bundle. The separate research project retains the staff Streamlit application and complete research collection.

## Publish a future dataset release

1. In the staff project, build a new reviewed redistribution edition using its release pipeline. Review source reuse terms and the public record scope. Retain the generated `manifest.json` next to the archive.
2. From this website checkout run `python3 tools/export_public.py /path/to/redistribution/mekong-data-VERSION.zip --allowlist /path/to/approved_sources.csv`. Use Python 3.9 or newer. The exporter verifies the redistribution archive and table checksums and writes the public tables and `release.json` into `docs/data/`.
3. Preview the site, check the counts and plotted selections, and review the exported files before staging. Commit the public CSV projections and manifest. Keep source archives, staff notes, private data and credentials outside this repository.
4. Push `main` to this public repository. GitHub Pages publishes the `docs/` directory with `.nojekyll`. Check the Pages deployment for the new commit and open the live dashboard to verify the release label, filters, and downloads.

The release manifest records the counts and SHA-256 for each public CSV. The [Data Sources page](https://thurein2003.github.io/mekong-river-data-analyst-pages/sources.html) provides publisher links, coverage, access status, and reuse terms. Fish-event and media indexes preserve IDs and citations. A public event can have more than one linked article or mention.

## Attribution

- [Office 1 compilation](https://doi.org/10.5281/zenodo.23330747), Jetnipit Sinwisitsophon and the original Thai Pollution Control Department Office 1 monitoring reports. CC BY 4.0.
- [Bijiang River workbook](https://doi.org/10.17632/mm6mm82wnt.1), Li et al. CC BY 4.0.
- [Lao catchment measurements](https://doi.org/10.23708/1YZQHH), Ribolzi et al. CC BY 4.0 with credit to M-TROPICS CZO, IRD, INSU and OMP. Related publication [Boithias et al.](https://doi.org/10.5194/essd-14-2883-2022).
- [Nong Khai photograph](https://commons.wikimedia.org/wiki/File:Mekong_in_Nong_Khai_4.jpg), Christophe95. CC BY-SA 4.0. The browser presents a CSS crop of the unmodified source image.
- Plotly.js Basic 3.4.0. [MIT license](docs/assets/plotly-LICENSE.txt).

## Fish documentary

[Understanding the Mekong Zombie Fish](https://thurein2003.github.io/mekong-river-data-analyst-pages/fish-documentary.html) presents specimen identification, individual cases, and environmental context. Its arsenic and fish-event charts read the public release tables at runtime. The fish chart selects events indexed as visible abnormalities. For future releases, keep the existing schema and evidence labels or update the selection logic in `docs/assets/documentary.js`.

The [documentary catalog](https://thurein2003.github.io/mekong-river-data-analyst-pages/sources.html?collection=documentary) reads `docs/data/documentary-sources.csv`. Its references and the historical voucher records in `docs/data/documentary-localities.csv` sit alongside the versioned environmental and event tables. Update the references and their evidence or access descriptions as sources change.

- [Vietnamese Mekong tributary survey, figure 2, photograph 35](https://doi.org/10.32508/stdjns.v6i2.1121), Hoang Duc Huy, Hung Manh Pham and Ngan Trong Tran (2022). CC BY 4.0. The WebP extract isolates the pictured <em>Bagarius vegrandis</em> and removes part of the adjacent panel.
- [Natural Earth basemap](https://www.naturalearthdata.com/about/terms-of-use/). Public domain. Specimen locations are transcribed from [Ng & Kottelat’s taxonomic treatment](https://treatment.plazi.org/id/0E51927E-FFF0-7000-95B9-FD23B2DAF8F9).
- Submitted photo provenance and publication rights are unresolved. The original and its interactive review are retained in the local research workspace. Public case photographs are linked to the publishers.
