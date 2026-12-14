# Mekong River Water Quality and Fish Health

## Guided video walkthrough

https://github.com/user-attachments/assets/ca70ce57-3bf2-48c4-8fb9-9848a1adff74

1 min 37 sec · English narration and on-screen subtitles

[Open the public GitHub Pages dashboard](https://thurein2003.github.io/mekong-river-data-analyst-pages/)

**Public Research Release 2** is documented in the [website release notes](RELEASE_2.md), including coverage, validation and staff publishing instructions.

The dashboard displays public measurements and fish-observation records for the Mekong–Lancang basin. The downloadable public edition is **v1.2.0**. It includes 12,435 environmental records, 14 fish-event index entries, and 100 mentions from 65 distinct articles. Myanmar has no public station chemistry in this edition. Its indexed fish-event report remains unresolved.

## Website v2.0.0

- Open **View in 3D** from an atlas monitoring station with published coordinates or from a selected watershed point. The station view retains the published measurement summary, sampling date or date range, evidence status, source locator, and coordinate reference. Documented fish observations with only a reported area open an area view. Their reference locations carry no observation pin.
- In **Watershed & elevation → Elevation profile**, choose A and B on the map. To place either endpoint with the keyboard, pan the map and choose **Use map center**. The chart and CSV report the cell value over each interval where the projected line intersects the 1 km DEM grid. The distance axis sums ground distances between interval endpoints. Empty intervals and blank CSV elevations indicate NoData. Elevations describe the surface above EGM2008.
- In **3D buildings**, **Copy view link** saves the map center, zoom, tilt, bearing, basemap, height scale, and any linked atlas record. If clipboard access is blocked, copy the displayed URL.

The website version tracks the public interface. The [dataset editions and methods](ATLAS_RELEASE.md) document the underlying records.

## Preview locally

Run `python3 -m http.server 8000 --directory docs`, then open `http://127.0.0.1:8000/`. The dashboard runs in the browser and ships with a pinned Plotly bundle. The separate research project retains the staff Streamlit application and complete research collection.

## Publish a future dataset release

1. In the staff project, build a new reviewed redistribution edition using its release pipeline. Review source reuse terms and the public record scope. Retain the generated `manifest.json` next to the archive.
2. From this website checkout run `python3 tools/export_public.py /path/to/redistribution/mekong-data-VERSION.zip --allowlist /path/to/approved_sources.csv`. Use Python 3.9 or newer. The exporter verifies the redistribution archive and table checksums and writes the public tables and `release.json` into `docs/data/`.
3. Run `python3 tools/export_pathology_water.py` to refresh the chart extract for station NK02 and `python3 tools/build_resource_catalog.py` to refresh Resources. Preview the site, check the counts and plotted selections, and review the exported files before staging. Commit the public CSV projections and manifests. Keep source archives, staff notes, private data and credentials outside this repository.
4. Push `main` to this public repository. GitHub Pages publishes the `docs/` directory with `.nojekyll`. Check the Pages deployment for the new commit and open the live dashboard to verify the release label, filters, and downloads.

The release manifest records the counts and SHA-256 for each public CSV. The [Data Sources page](https://thurein2003.github.io/mekong-river-data-analyst-pages/sources.html) provides publisher links, coverage, access status, and reuse terms. Fish-event and media indexes preserve IDs and citations. A public event can have more than one linked article or mention.

## Work on the public website together

`ZinLin74` can start from `collab/zinlin74` or create a working branch from the latest `origin/main`. Push only changes that are ready for the public site. Pushes by `ZinLin74` to a working branch containing the integration workflow open or update a pull request into `main`. GitHub merges that exact revision when it can and queues a Pages build. Force-pushes and deletion are blocked on `main`.

Fetch and merge `origin/main` into your working branch before pushing. If GitHub reports a conflict, resolve it on the working branch and push the fix. The open pull request and its [workflow run](https://github.com/thurein2003/mekong-river-data-analyst-pages/actions/workflows/collaborator-integration.yml) show the outcome. The repository owner can also run the workflow from `main` with a branch name to retry integration, or leave it blank to request a Pages build.

## Attribution

- [Office 1 compilation](https://doi.org/10.5281/zenodo.23330747), Jetnipit Sinwisitsophon and the original Thai Pollution Control Department Office 1 monitoring reports. CC BY 4.0.
- [Bijiang River workbook](https://doi.org/10.17632/mm6mm82wnt.1), Li et al. CC BY 4.0.
- [Lao catchment measurements](https://doi.org/10.23708/1YZQHH), Ribolzi et al. CC BY 4.0 with credit to M-TROPICS CZO, IRD, INSU and OMP. Related publication [Boithias et al.](https://doi.org/10.5194/essd-14-2883-2022).
- [Nong Khai photograph](https://commons.wikimedia.org/wiki/File:Mekong_in_Nong_Khai_4.jpg), Christophe95. CC BY-SA 4.0. The browser presents a CSS crop of the unmodified source image.
- Plotly.js Cartesian 3.4.0. [MIT license](docs/assets/plotly-LICENSE.txt).

## Fish documentary archive

[Understanding the Mekong Zombie Fish](https://thurein2003.github.io/mekong-river-data-analyst-pages/fish-documentary.html) presents specimen identification, individual cases, and environmental context. Its fish-event chart selects events indexed as visible abnormalities. The Water Quality view provides the arsenic charts. For future releases, keep the existing schema and evidence labels or update the selection logic in `docs/assets/documentary.js`.

The [documentary catalog](https://thurein2003.github.io/mekong-river-data-analyst-pages/sources.html?collection=documentary) reads `docs/data/documentary-sources.csv`. Its references and the historical voucher records in `docs/data/documentary-localities.csv` sit alongside the versioned environmental and event tables. Update the references and their evidence or access descriptions as sources change.

- [Vietnamese Mekong tributary survey, figure 2, photograph 35](https://doi.org/10.32508/stdjns.v6i2.1121), Hoang Duc Huy, Hung Manh Pham and Ngan Trong Tran (2022). CC BY 4.0. The WebP extract isolates the pictured <em>Bagarius vegrandis</em> and removes part of the adjacent panel.
- [Natural Earth basemap](https://www.naturalearthdata.com/about/terms-of-use/). Public domain. Specimen locations are transcribed from [Ng & Kottelat’s taxonomic treatment](https://treatment.plazi.org/id/0E51927E-FFF0-7000-95B9-FD23B2DAF8F9).
- Submitted photo provenance and publication rights are unresolved. The original and its interactive review are retained in the local research workspace. Public case photographs are linked to the publishers.


## Water Quality dashboard

The [Water Quality page](https://thurein2003.github.io/mekong-river-data-analyst-pages/water-quality.html) explores 15,478 published measurements from monitoring v1.2.0 and water supplement v1.0.0. Choose a chart, location, material and parameter. Use the chart records menu to inspect and download filtered results. Thirteen source-backed environmental pressure topics show documented examples and licensed photographs.

The [Water Quality release notes](WATER_QUALITY_RELEASE.md) describe source coverage, censored values, applicable thresholds, reuse terms and the refresh commands. Use the local preview command above and check `water-quality.html` after any monitoring refresh.

## Environmental and Biodiversity Atlas

The [atlas v1.1.0](https://thurein2003.github.io/mekong-river-data-analyst-pages/map.html) combines water, fish, human activities and geographic layers. Use the same search field for local names, station codes, facilities, fish localities and rivers. A selected feature is saved in the page URL. For example, [NK08 on the map](https://thurein2003.github.io/mekong-river-data-analyst-pages/map.html?feature=th-epo09-nk08) and [NK08 arsenic results](https://thurein2003.github.io/mekong-river-data-analyst-pages/water-quality.html?feature=th-epo09-nk08&measure=arsenic%7Cmg%2FL#water-analytics) share a site ID. The fish profiles link directly to source localities and modeled regions.

The [Atlas release notes](ATLAS_RELEASE.md) document its source catalog, file grain, identifiers, photo licenses, validation commands and data limitations. From this checkout, update public datasets, rerun their native validators, then generate and check the integration manifest:

```sh
python tools/build_atlas_integration_release.py --date YYYY-MM-DD
python tools/build_atlas_integration_release.py --date YYYY-MM-DD --check
```

Review changes in `docs/` and use the [collaboration workflow](#work-on-the-public-website-together) or push `main`. Verify the [Pages deployment](https://github.com/thurein2003/mekong-river-data-analyst-pages/deployments) against its commit. [Country coverage](https://thurein2003.github.io/mekong-river-data-analyst-pages/atlas-coverage.html) · [GIS sources](https://thurein2003.github.io/mekong-river-data-analyst-pages/sources.html?collection=gis)

The [Global Nature Watch view](https://thurein2003.github.io/mekong-river-data-analyst-pages/map.html?view=nature) loads WRI-hosted forest tiles on demand. The blue line traces the generalized Natural Earth Mekong–Lancang main channel. The default river corridor extends about 500 miles (805 km) in straight-line distance from the mapped channel. A drainage-basin option clips the map to the World Bank boundary. Use the reach menu to zoom to a river section, select a loss period within 2001–2025, or switch to the 2000 canopy baseline. Both layers use a 30% canopy-density threshold and have an opacity control. [WRI Tile Cache](https://tiles.globalforestwatch.org/) · [Dataset and license](https://developers.google.com/earth-engine/datasets/catalog/UMD_hansen_global_forest_change_2025_v1_13) · [Publisher terms](https://globalnaturewatch.org/terms/)

Run `python3 tools/export_forest_corridor.py` with Shapely 2 and pyproj after refreshing the map boundaries. The script unions WGS84 geodesic circles around the public river line, sampling at intervals up to 20 km, then simplifies the result for display. The [corridor GeoJSON](https://thurein2003.github.io/mekong-river-data-analyst-pages/data/forest-corridor.geojson) includes the source and buffer distance.

**Compare loss periods** displays two selectable year ranges over the same map. Adjust the divider with the slider or arrow keys. **Monitoring stations** loads published coordinates from `docs/data/map-records.json` and links each marker to the project's measurements and the original source. **Copy view link** preserves the map center, zoom, extent, forest settings and station layer.

### Watershed and digital elevation model

The [Watershed & elevation view](https://thurein2003.github.io/mekong-river-data-analyst-pages/map.html?view=watershed) shows the Mekong main drainage at two BasinATLAS levels. The overview has 90 level-6 units (`MAIN_BAS=4060017020`) and the detailed view has 1,101 level-8 units (`MAIN_BAS=4080017020`). Select a point or enter a published `HYBAS_ID` to inspect it. The profile shows the Pfafstetter code, published local and upstream areas, and long-term catchment values for mean EarthEnv elevation, terrain slope, and WorldClim v1.4 precipitation. The slope display divides `slp_dg_sav` by 10 to convert the original value to degrees. BasinATLAS groups some coastal delta areas under separate drainage IDs. [BasinATLAS dataset](https://doi.org/10.6084/m9.figshare.9890531) · [Linke et al. (2019), methods](https://doi.org/10.1038/s41597-019-0300-6) · [Attribute definitions](https://data.hydrosheds.org/file/technical-documentation/BasinATLAS_Catalog_v10.pdf)

The downstream and upstream tools follow the published `NEXT_DOWN` graph and stop at inland sinks identified by `ENDO=2`. The highlighted units contribute to the selected sub-basin's outlet. The clicked point identifies the unit and samples the DEM cell. The level-8 GeoJSON retains the original fields and links each unit to its level-6 parent using the six-digit Pfafstetter prefix. [Level-8 GeoJSON](https://thurein2003.github.io/mekong-river-data-analyst-pages/data/mekong-watersheds-level8.geojson)

Open **Export shapefile** below the map. Download the current watershed level, a selected sub-basin, or the selected sub-basin plus highlighted upstream units. Unzip the .shp, .shx, .dbf, .prj and .cpg files into one folder and open the .shp in QGIS or ArcGIS. Exports use WGS 84 (EPSG:4326) and keep basin IDs as text. Each archive includes field notes, attribution, and the BasinATLAS license link. The browser uses a local bundle of the `@mapbox/shp-write` 0.4.3 polygon writer, `dbf` 0.2.0 and the `fflate` 0.8.4 ZIP writer. [Third-party notices](docs/assets/vendor/watershed-shapefile-LICENSE.txt)

Open [3D buildings](https://thurein2003.github.io/mekong-river-data-analyst-pages/map.html?view=watershed&terrain=buildings) to explore a selected map point or jump to a city or village. Switch between **Satellite · 2016** and **Streets**, choose **Straight down** for a vertical overhead camera, or adjust **Terrain height** from 1× to 3×. The close-up view loads MapLibre GL JS 5.24.0 on demand and requires WebGL and an internet connection.

Buildings use Overture Maps footprints and building parts from release 2026-11-18.0. The browser reads only the needed ranges of its published PMTiles archive. Where height is missing, the view uses 3 m per reported floor or a 4.5 m default. Image-derived footprints and building coverage vary by location. The satellite mosaic shows the landscape as recorded in 2016. Terrain scaling changes the display of the live terrain tiles. Watershed sampling and downloads use the project’s Copernicus DEM. [Overture Maps attribution](https://docs.overturemaps.org/attribution/#buildings) · [OpenFreeMap](https://openfreemap.org/quick_start/) · [Mapterhorn attributions](https://mapterhorn.com/attribution/) · [EOxCloudless imagery](https://cloudless.eox.at/documentation/faq) · [MapLibre license](docs/assets/vendor/maplibre-5.24.0/LICENSE.txt) · [PMTiles license](docs/assets/vendor/pmtiles-4.5.0/LICENSE.txt)

Place presets center the camera near the waterfront. [Nong Khai](https://www.geonames.org/1608232/) · [Vientiane](https://www.geonames.org/1651944/) · [Jinghong](https://www.geonames.org/1785710/) · [Sop Ruak, MRC station inventory](https://archive.iwlearn.org/mrcmekong.org/download/fmmp-reports/2A_HydrologicalHazards_LMB_21Dec2009.pdf#page=72)

The site's DEM is a 1 km Web Mercator grid (EPSG:3857) made from Copernicus GLO-90 tiles, clipped to the selected BasinATLAS group. It represents surface height above EGM2008, including vegetation and structures. A map reading returns the value of the cell containing the selected point. The downloadable GeoTIFF and browser layer use the same whole-metre values and NoData mask. The metadata lists source tiles, grid bounds, the vertical datum, attribution and SHA-256 checksums. [DEM GeoTIFF](https://thurein2003.github.io/mekong-river-data-analyst-pages/data/mekong-dem.tif) · [DEM metadata](https://thurein2003.github.io/mekong-river-data-analyst-pages/data/mekong-dem.json) · [Copernicus GLO-90 source](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM)

To refresh, extract the level-6 and level-8 `.shp`, `.dbf` and `.shx` members of the [original BasinATLAS shapefile archive](https://ndownloader.figshare.com/files/20087237) outside the public site. Use Python with pyshp, Shapely 2, NumPy and rasterio. The DEM exporter reads from the [public GLO-90 tile bucket](https://registry.opendata.aws/copernicus-dem/) and keeps resampled tile arrays in the supplied cache.

```sh
python3 tools/export_mekong_watersheds.py /path/to/BasinATLAS_v10_lev06.shp
python3 tools/export_mekong_watersheds.py /path/to/BasinATLAS_v10_lev08.shp --level 8
python3 tools/export_mekong_dem.py --tile-cache /path/to/copernicus-cache
python3 tools/build_resource_catalog.py --check
```

## Resources catalog

[Resources](https://thurein2003.github.io/mekong-river-data-analyst-pages/sources.html) groups publications, datasets, figures, news, and technical references by topic. Collection filters preserve the original catalogs and their source IDs, access status and reuse fields. Additional citations from the public site and release notes retain their citation locations. The consolidated CSV adds `resource_topic`, `catalog_collection` and `cited_in`.

The [environmental pressure reading list](https://thurein2003.github.io/mekong-river-data-analyst-pages/pressure-references.html) links the cited documents by title for each Water Quality topic. Update `docs/data/pressure-reference-details.json` alongside changes to those citations.

After refreshing a dataset or a cited reference, run `python3 tools/build_resource_catalog.py` and `python3 tools/build_resource_catalog.py --check` with Python 3.9 or newer. Commit the updated `docs/data/resource-catalog.csv` with its source material. Existing collection URLs such as `sources.html?collection=gis` work with the new topic filter.

## GIS, scientific charts and language controls

Open the [interactive map](https://thurein2003.github.io/mekong-river-data-analyst-pages/map.html) or [research charts](https://thurein2003.github.io/mekong-river-data-analyst-pages/research.html). The site runs on GitHub Pages without a build or API key. The language selector remembers English, Burmese, Thai or Simplified Chinese locally. Translations cover navigation, dashboard controls, the 2026 Fish feature and the archived pathology interface. Publisher data, source citations and the English documentary body retain their original wording.

- The map search covers the public location index and published geographic layers. Only source-cited station and voucher coordinates are pinned precisely. Red fish markers represent the named Hat Kham and Jinghong localities. The cited reports lack exact fish-event coordinates. The other unpositioned records remain searchable. Station details provide cited example and latest results where available, with links to the dedicated chart and original records.
- Use `python3 tools/export_map_records.py /path/to/reviewed/mekong-data-VERSION.zip` after running the public release exporter. The command takes the reviewed redistribution archive and matches its site metadata to the public environmental and fish rows. It writes `docs/data/map-records.json`.
- Use `python3 tools/export_map_boundaries.py --cache-dir /path/to/geography-cache` to rebuild the regional overlays with pyshp 3.0.3 and Shapely 2.0.7. Published GIS and benchmark metadata are in `docs/data/map-sources.csv`. The offline terrain background is a Web Mercator crop of Natural Earth 1:50m Shaded Relief v3.2.0, covering 67–134°E and 5°S–46°N.
- Water trend lines connect quantified values in consecutive published Office 1 sampling rounds. Triangles locate the original reporting limit. Scatter points use quantified pairs with matching source, station, sample, material and record type. Distribution quartiles exclude censored results. The coverage heatmap uses one reporting year per row based on the sample date or start of a sampling window.
- PCD reference lines apply only to matching Thai source, analyte, material and units. Sediment arsenic also requires a dry-weight basis. The site links to the pertinent PCD reference and leaves jurisdiction-specific interpretation to staff.
- `docs/data/fish-categories.csv` links reviewed sign descriptions and local fish names to four public fish-event IDs. The categories can overlap and are counted by event. The reported Pla Khae name has unresolved species identification. Review those joins and citations when refreshing a release.

### Map and interface attribution

- Standard basemap © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), served under the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
- Made with [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/). The basin outline uses [World Bank Major River Basins of the World](https://datacatalog.worldbank.org/infrastructure-data/search/dataset/0041426/major-river-basins-of-the-world). The regional river network uses [ADB Environment Operations Center and FAO data via Open Development Mekong](https://data.opendevelopmentmekong.net/en/dataset/greater-mekong-subregion-rivers). The World Bank and river network layers use CC BY 4.0. Geographic layers have been simplified and cropped for this site.
- The approximate named localities use [GeoNames](https://www.geonames.org/about.html), CC BY 4.0.
- Leaflet 1.9.4, Leaflet.markercluster 1.5.3 and Inter 5.2.6 are bundled with [their license notices](docs/assets/vendor). Noto Sans Myanmar and Noto Sans Thai are bundled from the Fontsource 5.3.1 packages under the SIL Open Font License. [Myanmar license](docs/assets/vendor/noto-sans-myanmar-OFL.txt) · [Thai license](docs/assets/vendor/noto-sans-thai-OFL.txt)

## Fish pathology presentation

The [interactive anatomy plate](https://thurein2003.github.io/mekong-river-data-analyst-pages/fish-pathology.html#pathology) uses an original lateral illustration traced from figure 2, panel 35 of Huy, Pham and Tran (2022). Its contour, fin positions and barbels follow the reference specimen. The illustration and photograph are credited under CC BY 4.0. The cases retain the reported Pla Khae name and unresolved species. The drawing source is `tools/pathology-plate.mjs`; call `drawPlate(canvas)` in a browser and export the 1920 × 625 canvas as WebP to regenerate the asset. [Original figure](https://arns.vnuhcmjournal.com.vn/index.php/arns/article/view/1121) · [License](https://creativecommons.org/licenses/by/4.0/)

Thai PBS C-Site credits Channarong Wongla (ชาญณรงค์ วงษ์ลา) for the Don Khai case photographs. The site links to the original publisher. Permission for standalone republication of those images and the provenance and permission for the submitted photo remain unverified. [Case photographs](https://csite.thaipbs.or.th/newsdetail/54495) · [C-Site terms](https://csite.thaipbs.or.th/learning)

The Water Quality section links `docs/data/pathology-water.csv`, an exact-row NK02 extract from the public environmental release. Release v1.2.0 has 21 published arsenic rounds at this station, including eight below the reporting limit. The table preserves the full sampling window, qualifier, published result, unit and original table locator. The station data provide environmental context for the specimen reports. [Office 1 data](https://zenodo.org/records/23330747)

## 2026 Fish feature and catalog

[Challenging of the Year](https://thurein2003.github.io/mekong-river-data-analyst-pages/fish.html) features armored suckermouth catfishes. The page combines a scientific anatomy plate, licensed photographs, a distribution map, fish-specific charts and the Myanmar media register. The [Loricariidae v1.0.0 release](LORICARIID_RELEASE.md) describes coverage, the data dictionary, methods and refresh commands. [Search the source catalog](https://thurein2003.github.io/mekong-river-data-analyst-pages/sources.html?collection=loricariid).

Catalog filters combine geographic coverage, origin, invasion, ecological and livelihood evidence, consumption and adult total length. The search supports common, scientific, original-language and historical names. Provenance and archive links are available on the individual species profiles.

The [species component v1.0.0](https://thurein2003.github.io/mekong-river-data-analyst-pages/data/mekong-species-v1.0.0.zip) is linked to monitoring v1.2.0. [Data dictionary](SPECIES_DATA_DICTIONARY.md) · [Species source catalog](https://thurein2003.github.io/mekong-river-data-analyst-pages/sources.html?collection=species)

To regenerate the checklist and coarse spatial layers, obtain the original archives at the cited DOIs and extract the publisher files. Run this from the repository root with openpyxl, pyshp and Shapely 2 installed.

```sh
python3 tools/import_species_inventory.py brfs_a_2401018_sm2785.xlsx updated_fish_distribution.xlsx path/to/Basins
python3 tools/import_fishbase_traits.py species.parquet comnames.parquet
python3 tools/build_species_release.py --version 1.0.0 --date 2026-12-11
```

The FishBase exporter uses DuckDB with the [v24.07 parquet snapshot](https://source.coop/cboettig/fishbase), limited to exact catalog names. The last command validates joins and media metadata, exports the profile tables, and packages the release. The downloadable manifest records row counts and SHA-256 values. Review the species-photo credits, current assessment sources, and locality precision before changing the curated inputs in `docs/data/species-profiles.json` or `docs/data/species-images.json`.
