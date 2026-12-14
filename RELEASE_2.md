# Public Research Release 2

The [public site](https://thurein2003.github.io/mekong-river-data-analyst-pages/) uses website version **v2.1.0**. The earlier `web-v2.0.0` tag identifies the watershed map tools release.

## What's new

- **Overview** puts the Water Quality and Fish Health timelines before country coverage and news. The fish timeline opens on documented observations. Each chart exposes the rows behind its counts.
- **Fish Health** opens with the Pla Khae case archive and observation evidence. Suckermouth Catfish and the species catalog have their own links. The atlas retains the reported areas for the two documented fish observations.
- **Water Quality** leads with the measurement workbench and one set of chart filters. Results retain original values, units and qualifiers. The Thai comparison line links to the applicable published reference.
- **Interactive Map** explains how to inspect records and reach 3D buildings, elevation profiles and shapefile export.
- **Resources** shows the coverage gaps and edition numbers. The catalog supports topic, title, country and source status filters.
- **Research & Analysis** presents methods for each exploratory chart and displays reviewed staff notes when published.

## Public data and coverage

| Edition | Records | Main source |
| --- | --- | --- |
| Monitoring v1.2.0 | 12,435 environmental measurements, 14 fish events, 100 mentions in 65 articles | [Monitoring manifest](docs/data/release.json) |
| Water Quality v1.0.0 | 3,043 supplemental measurement rows and 6,754 hydrology rows | [Water Quality manifest](docs/data/water-release.json) |
| Atlas v1.1.0 | Location, species, infrastructure and contextual GIS layers | [Atlas manifest](docs/data/atlas-integration-release.json) |

The monitoring edition includes station measurements from Thailand, China and Laos. The fish-event index spans Myanmar, Thailand, China, Laos, Cambodia and Vietnam. Counts of media coverage by event country can overlap. See [country coverage](https://thurein2003.github.io/mekong-river-data-analyst-pages/atlas-coverage.html) and the [source catalog](https://thurein2003.github.io/mekong-river-data-analyst-pages/sources.html#source-library) for collection scope and access status.

Myanmar has no accessible station chemistry in the public collection, and its indexed fish event is unresolved. The Hat Kham and Jinghong fish records carry area references. Fish-tissue, nutrient and organic-pollution time series are unavailable in the public monitoring dashboard. Published field descriptions and laboratory reports remain separate from causal conclusions.

## Verify and publish

Run the catalog and release checks from the repository root. The Water Quality and Atlas validators use Shapely.

```sh
python3 tools/build_resource_catalog.py --check
python3 tools/validate_water_quality_release.py
python3 tools/validate_environmental_atlas.py
python3 tools/validate_loricariid_release.py
python3 -m http.server 8000 --directory docs
```

Open the public and local pages on desktop and mobile. Check the English, Burmese, Thai, and Simplified Chinese controls, sample chart counts against downloaded rows, and verify source links and dataset versions. Verify map layer toggles, a station's 3D view, an area-only fish view, the elevation profile CSV, and shapefile export. Publish reviewed changes through the [collaboration workflow](README.md#work-on-the-public-website-together) or the `main` branch. Verify the deployed commit and link the release notes from Resources.

The release check reproduced the monitoring manifest counts and checksums and passed the Water Quality, Atlas, and Loricariidae validators. Browser checks matched the default fish timeline to two documented events and the news controls to 65 distinct articles and 100 mentions in the source rows. An undated article is retained in the rows and omitted from the timeline. The NK08 reading and reported threshold were checked against the [Office 9 report](https://epo09.pcd.go.th/th/news/detail/194560). The elevation test matched 198 exported intervals against the DEM, including six NoData intervals.

The direct download of the [PCD campaign reference PDF](https://www.pcd.go.th/wp-content/uploads/2025/08/pcdnew-2025-08-16_12-13-56_956339.pdf#page=14) timed out during the link check. The indexed report text was accessible. The Office 9 report and image were accessible directly.

## Publish staff analysis

Add each approved public note to the array in [staff-notes.json](docs/data/staff-notes.json). Supply `title`, `author`, `published_date` in YYYY-MM-DD format, `method`, `interpretation`, `source_dataset` with its release, and a public `source_url`. The optional `chart` links to one of the existing chart IDs `relationships`, `distributions`, `monitoring-coverage`, `fish-categories` or `fish-observation-archive`. Keep drafts and unpublished records in the staff workspace. The page renders note fields as plain text and links the reviewed source.
