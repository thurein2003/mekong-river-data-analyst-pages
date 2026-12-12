# Armored suckermouth catfish release v1.0.0

Source review date **2026-12-12**. This release supports the [2026 Fish feature](https://thurein2003.github.io/mekong-river-data-analyst-pages/fish.html) and its [source catalog](https://thurein2003.github.io/mekong-river-data-analyst-pages/sources.html?collection=loricariid). The Pla Khae case archive uses the separately released monitoring and fish-event tables.

## Contents and data dictionary

Files are UTF-8 under `docs/data/`. Import IDs, names, ranges and values as text. Empty cells indicate unavailable or inapplicable metadata. Read `notes` and `missing_data_reason` before comparing records. The [release manifest](docs/data/loricariid-release.json) contains the exact counts and SHA-256 digests.

| File | Rows | One row represents |
| --- | ---: | --- |
| [Occurrences CSV](docs/data/loricariid-occurrences.csv) | 383 | One publisher specimen or genetic voucher, physical survey summary, field record, or country-level eDNA summary |
| [Occurrences GeoJSON](docs/data/loricariid-occurrences.geojson) | 375 | One occurrence-table row with source coordinates, as longitude and latitude |
| [Taxa](docs/data/loricariid-taxa.csv) | 6 | One taxon or unresolved genus-level identification |
| [Evidence](docs/data/loricariid-evidence.csv) | 17 | One reviewed finding or method-specific observation from a cited source |
| [Media and leads](docs/data/loricariid-media.csv) | 11 | One media report or recorded access attempt |
| [Catalog evidence](docs/data/loricariid-catalog-evidence.csv) | 14 | One sourced catalog filter assertion for a taxon and country |
| [Sources](docs/data/loricariid-sources.csv) | 42 | One publication, database, or archive and its access and reuse metadata |

### Occurrences

- `id` is stable within the component. GBIF records retain their numeric publisher ID after `gbif-`. Local IDs identify reviewed summaries by source and coverage. `taxon_id` joins to the taxa file. `scientific_name` is the retained normalized rank and `source_identification` is the reported assignment. A question mark in a source is preserved.
- `country`, `locality` and `basin` describe the occurrence. `basin_scope` is `mekong`, `context` for other Asian waters or imprecise locations, or `native_range`. Publisher geography is recorded separately in the source catalog. `origin` applies to the source locality.
- `observed_from`, `observed_to`, `date_precision` and `date_as_reported` preserve timing at source precision. `published_date` is separate. A year or month remains at that precision. Specimen publication dates are blank when unavailable. `lat` and `lon` carry source coordinates. `coordinate_precision` and `coordinate_uncertainty_m` record limits as supplied.
- `evidence_type` distinguishes museum specimens, mitochondrial vouchers, field or survey summaries, and eDNA summaries. `evidence_status` provides a readable label. `sampling_method` records what the source describes. eDNA detections require separate interpretation from physically observed fish.
- `individual_count` records the count as published. `survey_total` is reserved for a documented denominator covering the same survey grain. The 758 fish in the Trần–Hồ study are the length–weight sample. The 13 from Guangdong refers to sampled river sections and sits in the evidence table rather than the fish-count field.
- `source_id` joins the suffix of `release_source_id`. `source_locator`, `source_credit`, `source_url`, `original_record_url`, `license`, `license_url`, `dataset_key` and `specimen_id` support row-level review and reuse. The GBIF page identifies the collection, dataset and terms for its linked record. `release_version` identifies the export.

### Taxa, studies, catalog and media

- The taxa table distinguishes `rank`, accepted name, common name, recorded synonyms, native range, and `max_total_length_cm`. `catalog_eligible=yes` adds the named taxon to the website overlay. The three focal common-name search aliases are deliberately broad. Assign a specimen using diagnostic characters and provenance.
- Study `group` and `category` are editorial topic codes. `value` and `unit` retain published quantities or ordinal categories. The Ô Môn–Xà No `++` entries preserve the reported 30–60% class inside and outside the irrigation system. The chart uses category positions. It assigns no midpoint or exact percent. Fish sample sizes, occurrences, and impact entries use different charts.
- Catalog `field` and `value` express one reviewed assertion with provenance. Where a country is selected, the assertion applies only to that selection. Unknown classes remain searchable. The size convention uses maximum reported total length (TL) across available sexes. Small is below 20 cm, medium is 20–50 cm, and large is above 50 cm. Fork and standard length remain in the original profile tables. Consumption classifications describe documented use.
- Media `original_summary` is a short original Burmese paraphrase with English and Thai translations. `title_original` records a verified headline where available. `reported_location` and `event_country` are separate from `publisher_country`. `evidence_status`, `access_status`, `access_date` and `media_reuse` document the basis for use. Green Way and Yae Chan Sin share a group ID for the same 21 December 2017 BANCA visit account. The source posting and reported visit dates are separate. The original BANCA post is unavailable. Four supplied Facebook leads retain their URLs and access limits. Publishers, dates and quotations are blank where unavailable.
- The source catalog records publisher, jurisdiction, source language, geography, time coverage, verification and reuse. For study and media sources the repository carries brief analytical summaries and citations. For CC BY or CC0 GBIF data, follow row-level attribution and license links.

## Country coverage

Dates below refer to observations, which can differ from publication dates. Summary rows can cover several sampling sites. The four Thai coordinates are inside the project basin outline. The cited accessions lack detailed river names and sampling dates.

| Occurrence geography | Rows | Observation years | Evidence and limits |
| --- | ---: | --- | --- |
| Myanmar | 1 | 2017 | Ayeyarwady field survey, genus-level. No accessible records found in Myanmar’s Mekong reach. |
| Thailand | 4 | Dates unavailable | Four INSDC mitochondrial vouchers at one published coordinate. Regional checklist and controlled feeding experiment are additional references. |
| China | 1 | 2018 | Guangdong multi-site survey summary. No accessible focal records found for the Lancang. |
| Laos | 0 | — | Regional checklist entries available. No separate accessible focal field or specimen rows found. |
| Cambodia | 1 | Exact dates unavailable | Regional eDNA summary published in 2026. No exact sample site or voucher in this release. |
| Vietnam | 154 | 2013–2024 | 149 georeferenced vouchers and five survey or molecular summaries. Includes 23 Mekong-scope rows. |
| Indonesia | 5 | 2013–2014 | Published vouchers in comparative Asian waters. |
| Philippines | 61 | 1992–2013 | Museum and molecular vouchers, including Laguna de Bay. |
| Bolivia, Brazil, French Guiana, Guyana, Peru, Suriname | 156 | 1862–2024 | Representative native-range museum localities. Geographic coverage reflects contributing collections. |

### Collection log and gaps

- Queried GBIF by scientific name and country for the three focal species. Used accepted identities, valid coordinates, reviewed native basins, open reuse terms, stable specimen or voucher IDs, and source context for mitochondrial assignments. Screened 526 rows. Excluded 101 for reuse scope, 47 for geography, and 3 for missing voucher context. Native localities show representative records within the reported range. The South American points do not define a continuous range boundary.
- Myanmar searches included မဲခေါင်, မဲခေါင်မြစ်, စုပ်ခွက်ငါး, မြွေပွေးငါးခူ, မှန်ကပ်ငါး, သန့်ရှင်းရေးငါး, ချီးစားငါး, လေယာဉ်ပျံငါး, ငါးလုပ်ငန်းဦးစီးဌာန, လားရှိုး အီနိုင်းချောင်း စုပ်ခွက်ငါး, စုပ်ခွက်ငါး ဂေဟစနစ်, “invasive suckermouth catfish Myanmar”, and “Pterygoplichthys Myanmar”. Checked Ministry of Information, Department of Fisheries, BANCA-indexed results, SOBA, DVB, Myanmar Digital News and Green Way. The public Facebook links did not return usable posts. Watershed, identification and observation metadata for the Lashio lead remain unverified.
- Regional queries included “Hypostomus plecostomus Mekong”, ปลาซัคเกอร์ แม่น้ำโขง, ปลาซัคเกอร์ ชนิดพันธุ์ต่างถิ่น, 澜沧江 清道夫鱼 and 湄公河 外来入侵鱼类. Checked Thai DOF, NSTDA, MRC, NACA/SEAFDEC, Chinese Lancang survey literature, Can Tho University, USGS NAS, FishBase, IUCN GISD and Eschmeyer’s Catalog of Fishes. The Asian Fisheries Science salinity study is cited at abstract level. Original sites and dates are pending. Exact An Giang catch composition values require the original monitoring table.
- Priority requests are site and voucher metadata for the Myanmar field record and any eastern Shan records from Myanmar DOF or Survey of the Ayeyarwady Basin authors, exact capture locality and dates for the four Thai vouchers from submitters, station-by-date catches and effort from MRC and Can Tho University, and a Lancang focal species inventory from Yunnan fisheries researchers.

### Original article and photo

The newly commissioned Burmese article and new photo were unavailable in the supplied workspace. The complete translation and an annotation of the author’s claims require that original text. The project uses licensed reference photographs as the featured visual. A submitted image requires a traceable credit and publication permission.

Fact-check markers for the forthcoming article include the Guianan, Amazon and Madeira native ranges, the distinction between family, genus and species counts, diagnostic fin and belly characters, the evidence for puncture injury and any separate venom claim, local fecundity ranges, and the source and age method for any lifespan estimate. The Thai feeding experiment supports egg and fry predation under controlled conditions. Verify field predation separately. Any claims about food, feed or fertilizer need the applicable local rules, material-specific tests for relevant metals and other contaminants, and microbial controls. The release includes a controlled trial and media references. These do not validate a fish amino-acid preparation. [Thai experiment](https://li01.tci-thaijo.org/index.php/anres/article/view/243100) · [Codex standards](https://www.fao.org/fao-who-codexalimentarius/codex-texts/all-standards/en/)

## Rebuild, validate and publish

Use Python 3.10+ with Shapely 2. Download current GBIF responses to an analyst-only working directory. Because GBIF is live, rerunning the fetch can change counts. Retain the dated query response set in your research storage when reproducing a specific release.

```sh
python3 tools/fetch_loricariid_gbif.py /path/to/gbif-cache
python3 tools/build_loricariid_release.py /path/to/gbif-cache --date YYYY-MM-DD
python3 tools/validate_loricariid_release.py
python3 -m http.server 8000 --directory docs
```

Review changes in the raw sources and `tools/loricariid-review.json` before updating the version constant. The build projects UTF-8 rows and validates identifiers, dates, attribution and source joins. The World Bank outline is generalized. A coordinate within its boundary provides a provisional basin classification when a channel name is unavailable. The validator checks row counts, checksums, coordinates, units, evidence grains and original monitoring table integrity. The web checks exercise every chart against its CSV, keyboard and pointer navigation, filtered downloads, multilingual text, and record links. GitHub Pages deploys `main:/docs`.

[Sharma et al. (2025), Figure 1a–c](https://doi.org/10.1371/journal.pone.0333933.g001) supplies the photographs of the reference specimen under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Cropped panels retain their scale bars and are saved as WebP. The original comparative scientific illustration uses their credited anatomical reference and a reviewed sailfin fin outline. The drawing source is `tools/draw_loricariid_plate.mjs`. Call `drawLoricariidPlate(canvas)` in a browser and export the 1560 × 650 canvas as WebP. The map uses OpenStreetMap tiles and the existing credited World Bank basin outline.

## Changelog

- **1.0.0 · 2026-12-12** First source-indexed focus release. Added the multilingual Fish feature, seven interactive views, two-region occurrence map, Myanmar register, species filters and Pla Khae archive navigation.
