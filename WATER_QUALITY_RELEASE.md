# Water Quality supplement v1.0.0

Source review date **December 12, 2026**. The [public Water Quality page](https://thurein2003.github.io/mekong-river-data-analyst-pages/water-quality.html) loads this edition alongside monitoring v1.2.0 and Environmental Atlas v1.1.0. Source records and methods are available in the [source catalog](https://thurein2003.github.io/mekong-river-data-analyst-pages/sources.html?collection=gis). The [release manifest](docs/data/water-release.json) records country counts, versions and SHA-256 digests.

## Release inventory

| Artifact | Rows | Grain |
| --- | ---: | --- |
| [Locations CSV](docs/data/water-features.csv) and [GeoJSON](docs/data/water-features.geojson) | 63 | One monitoring location, facility or reporting area, or one reviewed regional evidence record |
| [Water measurements CSV](docs/data/water-measurements.csv) | 3,043 | One publisher parameter result per station sample or campaign result |
| [Hydrology CSV](docs/data/water-hydrology.csv) | 6,754 | One published day of rainfall in the Houay Pano catchment |

- **Thailand.** The November Office 9 image contains 12 arsenic results of `<0.01` mg/L, including three stations in Nong Khai. Visually checked the station identifiers and values in the last column. Each row retains the 9–12 November 2026 window and the 2 December publication date. Exact collection days are blank. Verified registry coordinates are available for NK05, NK06 and NK08. The older NK07 longitude conflicts with its mapped location. NK07 and the eight sub-stations remain unpinned pending coordinates. The public CSV transcribes reported facts and links the agency image. [Office 9 notice](https://epo09.pcd.go.th/th/news/detail/194560) · [Report image](https://epo09.pcd.go.th/upload/161nw/real/pic-202602121796177223596-202602121796177298948.png)
- **Laos.** The S4 outlet table supplies 3,031 measurements at source coordinates 19.852618° N, 102.169119° E, with field records from 2011–2021. The daily rainfall table has 6,754 entries from March 2001 to November 2019. Both use CC BY 4.0 with credit to M-TROPICS CZO, IRD, INSU and OMP. The releases provide 2,553 same-day water and rainfall pair rows before a parameter or date filter. A daily catchment rainfall value can be reused across multiple samples. Daily rainfall is shown separately from reservoir elevation. [S4 measurements](https://doi.org/10.23708/EWOYNK) · [Rainfall](https://doi.org/10.23708/4GTSHN) · [Methods](https://doi.org/10.5194/essd-14-2883-2022)
- **Cambodia.** Added 29 special economic zones and 18 historical provincial aquaculture reporting areas. The zone inventory uses published points and outlines. Source map IDs join English and Khmer records. Published zone outlines take precedence when both geometries qualify. Zone data carry the source CC BY-SA terms. Aquaculture figures are full-province 2011 totals from a CC BY 4.0 layer, with simplified historical outlines and a basin screen on the province representative point. The database also indexes the Phnom Penh confluence plastic survey and Rokar Korng sand-mining study. Both study entries lack independently checked observation coordinates in this release. [Zone inventory](https://data.opendevelopmentmekong.net/en/dataset/specialeconomiczoneincambodia20062014) · [Aquaculture production](https://data.opendevelopmentmekong.net/dataset/map-fish-production) · [Plastics study](https://doi.org/10.1088/1748-9326/ac2198) · [Sand study](https://doi.org/10.5194/esurf-9-1323-2021)
- **Myanmar.** Added a regional evidence entry for the Shan Human Rights Foundation’s Mong Yawn report. The atlas still provides the Stimson mine inventory in Eastern Shan. A screening area and a documented causal relationship require different evidence. No qualifying in-basin public chemistry series was located. [SHRF study-area reporting](https://shanhumanrights.org/?p=4148) · [Myanmar hydrology archive](https://data.themimu.info/en/dataset/hydrology)
- **China and Vietnam.** The extension adds no new measurement rows in these countries. The existing atlas includes the Chinese Bijiang series, dams and associated sources. The wider basin retains the published environmental atlas. [Public atlas data dictionary](ATLAS_RELEASE.md)

## Data dictionary

**Geographic records.** `id` is the stable location key. `country`, `province`, `district`, `commune`, `village`, `city`, `local_name` and `local_admin_name` describe the location at publisher precision. `category` and `subtype` identify the location kind. `operational_status` preserves source wording and can describe a historical state. `reported_date` can be a sampling window, reporting year, or approval date. `date_role` identifies approval dates. `source_last_updated` records the publisher date when listed. `last_updated` is the project review date. `production_as_reported` and `production_unit` apply to province-level aquaculture rows. `sample_matrices` lists available media by station. The GeoJSON `sediment_station_ids` joins to the baseline atlas station IDs. `coordinate_accuracy` and `geometry_type` describe the available geographic precision. Point coordinates are WGS84 longitude and latitude. Polygon rows expose their outlines in GeoJSON. An empty geometry has no verified map position.

**Measurements.** `release_record_id` joins a stable public result. `site_id` points to the reporting location. `sample_id` groups the parameters from one sample or source row. `date_as_reported` preserves the published sampling timestamp where available. `sample_date`, `sampling_start_date`, `sampling_end_date`, `date_precision` and `publication_date` keep measurements separate from reporting dates. `matrix` identifies the sample material. `analyte_as_reported`, `result_as_reported` and `unit_as_reported` retain source notation alongside normalized fields. `qualifier`, `value_numeric` and `reporting_limit` distinguish quantified and censored results. `source_url`, `source_locator`, `reuse_license` and `reuse_attribution` identify source and reuse basis. S4 retains nine measured analytes. Confidence interval companion columns and exact duplicate parameter values at the same published timestamp are outside this projection.

**Rainfall.** The hydrology CSV uses the measurement layout. `paired_site_id` links the rainfall reporting catchment to the chemistry outlet for same-day comparison. `site_id` identifies the rainfall series. It carries no precise rain-gauge point. The rainfall unit is `mm` per reported calendar day.

## Chart and map methods

- The dedicated atlas starts with monitoring, fish observations, dams and incidents. Its layer menu adds other records. Source-provided points and outlines are distinct from unpositioned reports. Selecting a location opens its evidence panel. A search result or the evidence list can open records without precise positions.
- Atlas directional paths provide the source-supported upstream and downstream scope. The comparison includes connected station results by analyte, material and unit. Facility proximity, operational inventory presence and verified chemistry results have separate roles. A covered network path alone supplies no pollution attribution.
- Time-series triangles mark numeric reporting limits and source rows retain the original qualifier. Lines join successive verified Office 1 sampling rounds where both results are quantified. Box plots summarize quantified values. Paired water variables match source, sample, site and material. Rainfall matches the same calendar day at the documented catchment. The before-and-after view requires a dated event, a source-supported station relationship and measurements on both sides. Coverage counts released rows by sampling-start year and source station. A zero in the heatmap describes public-data coverage.
- Thai surface-water arsenic references apply to qualifying Thai records with mg/L units. Other Office 1 threshold rules retain their original jurisdiction, material and basis checks. Reservoir levels preserve their vertical datum. The aquaculture chart presents whole-province tonnes with no basin-wide reallocation.

## Access and coverage gaps

- Checked MRC Data Portal, Stimson Dam Monitor and mining dashboard, Thai PCD, Myanmar DMH and MIMU, Lancang-Mekong Water Resources Cooperation, China's environment ministry, Open Development Mekong, SHRF, Global Energy Monitor, HydroSHEDS, NASA Earth observation, Copernicus/ESA, OpenStreetMap, published studies, local news and publicly indexed Burmese media. Search terms included `မဲခေါင်မြစ် ရွှေတူးဖော်မှု ရေညစ်ညမ်းမှု`, `แม่น้ำโขง สารหนู หนองคาย`, `澜沧江 水质 监测 断面 砷`, and Mekong sand mining, wastewater, aquaculture, rainfall and discharge terms.
- Public posts and news are evidence leads or attributed reports. No new Facebook image or video was cleared for publication. The primary Office 9 specialist map photos and article artwork stay with the publisher. Existing licensed location images retain the atlas credits.
- The MRC data-use licence requires authorization to distribute covered source and derived time series. The Houay Pano flood-event file 4949 is restricted by DataSuds. Open paired discharge and chemistry records remain unavailable. No verified mercury series or linked event comparison with qualifying pre/post windows was established. The Lancang-Mekong portal and the national sources remain retrieval references. [MRC reuse terms](https://archive.iwlearn.org/mrcmekong.org/download/spatial/nonCommmercialDataUseLicense.pdf) · [Restricted flood-event deposit](https://doi.org/10.23708/K95OKX)
- Site-level livestock and aquaculture facilities, extracted sand pit coordinates, independently verified forest-loss footprints, shipping movement series and additional receiving waters need source geometries and reuse review. The Phnom Penh and Rokar Korng sources remain searchable as unpositioned research records. Whole-province aquaculture totals represent reporting areas.
- Next requests are PCD Office 9’s station registry and exact November sample dates, Myanmar ECD or DMH’s eastern Shan sampling data, China’s Jinghong and Lancang station metadata and usage terms, and MRC’s written permission for paired river discharge series. For industrial sites seek verified receiving channels and dates from the responsible agency before extending river links.

## Rebuild and validate

Use Python 3.11+ and Shapely 2. Download the source files to a working cache outside the public checkout.

| Cache file | Retrieval |
| --- | --- |
| `office9-nov.png` | Official report image above. The importer checks the reviewed SHA-256. |
| `s4.tsv` | [IRD DataSuds file 9230](https://dataverse.ird.fr/api/access/datafile/9230) |
| `rain.tsv` | [IRD DataSuds file 44079](https://dataverse.ird.fr/api/access/datafile/44079) |
| `sez-points.json`, `sez-areas.json`, `sez-kh.json` | ODC WFS layers `sez_en__290720`, `sez_en_polygon_131020` and `sez_kh_290720` using `outputFormat=application/json` |
| `kh-aquaculture.json` | ODC WFS layer `Map_fish_production` using `srsName=EPSG:4326` and `outputFormat=application/json` |

The ODC base service is `https://data.opendevelopmentcambodia.net/geoserver/ODCambodia/ows`. Use WFS 1.0.0 and prefix layer names with `ODCambodia:`. Review current source terms, obtain the exact snapshots, and update the visual-review records in `tools/water-review.json` before changing the version.

```sh
python tools/build_water_quality_release.py /path/to/reviewed-cache
python tools/validate_water_quality_release.py
python tools/validate_environmental_atlas.py
python tools/validate_loricariid_release.py
python3 -m http.server 8000 --directory docs
```

Open `water-quality.html` and `map.html` and verify the cross-page links, charts, maps, downloads and source records. GitHub Pages publishes the repository’s `main:/docs` directory.

## Changelog

- **1.0.0 · 2026-12-12** Adds the map-led Water Quality page, source-linked analytical views, Office 9 and S4 measurements, the Houay Pano rainfall series, and screened Cambodian and Myanmar evidence records.
