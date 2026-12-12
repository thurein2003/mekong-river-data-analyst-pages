# Mekong Environmental and Biodiversity Atlas

## v1.1.0 · December 12, 2026

The [atlas](https://thurein2003.github.io/mekong-river-data-analyst-pages/map.html) and [Water Quality dashboard](https://thurein2003.github.io/mekong-river-data-analyst-pages/water-quality.html) share station, species and facility identities. The integration builds on atlas v1.0.0, monitoring v1.2.0, water supplement v1.0.0, species v1.0.0 and Loricariidae v1.0.0. The [v1.1.0 manifest](docs/data/atlas-integration-release.json) records the component versions, counts and new file checksums.

| Addition | Grain and coverage |
| --- | --- |
| [Populated places](docs/data/atlas-places.geojson) | One GeoNames point per location inside the generalized basin. 966 points include Thailand 397, Cambodia 276, Vietnam 120, Laos 96, China 71 and Myanmar 6. |
| [Pressure examples](docs/data/pressure-examples.json) | One topic with a documented example, potential pathway and sources. Thirteen topics have English, Burmese and Thai text. |
| [Pressure photographs](docs/data/pressure-photos.json) | One licensed or public-domain reference per topic. Captions identify the location and credit. `image_role` marks a documented site photograph or a contextual image of a comparable process. Eleven images are resized WebP derivatives. |
| [Integration source catalog](docs/data/atlas-integration-sources.csv) | One public publisher or photograph reference per URL added to the GIS catalog. Twenty-six entries supplement the existing sources. |

### Identifiers and precision

- Stations retain `site_id` or the authoritative feature `id`. Extended geography shares those keys with the existing atlas. Map links use `map.html?feature=ID` and chart links use `water-quality.html?feature=ID#water-analytics`. `view`, `matrix` and `measure` can select chart type, sample material and parameter with unit.
- GeoNames fields `id`, `name`, `local_name` and `aliases` support direct links and multilingual search. `country`, `admin1_code`, `admin2_code` and publisher feature code `subtype` retain the gazetteer context. `province` and `district` join published administrative names by code. `source_last_updated` is the GeoNames record date, and `source_locator` carries the source ID. Coordinates are published WGS84 place points. GeoNames place coverage is incomplete, particularly for villages. The place layer includes all retained countries and is independent of water or fish coverage.
- A fish locality link encodes species ID, locality country, published waterbody, source URL and source locator. A same-taxon voucher with matching provenance and coordinates within 0.00001° on each axis resolves to its existing voucher ID. A modeled region link joins the species and named ecoregion IDs. Modeled ranges and publisher locality points carry distinct labels. The 115 locality records include 13 with coordinates.
- Introduced suckermouth catfish are loaded from the existing occurrence GeoJSON. The layer contains 153 recorded points in the six focus countries, including 22 in the Mekong basin and 131 in other basin context. The country and scope filters preserve the distinction. A published invasion status needs separate matched evidence. Local sightings and record frequency give no abundance estimate.
- The details panel lists the closest four published points per evidence group within 25 km. These are straight-line distances. Directed upstream and downstream links use the published SWORD network where a verified linkage exists.
- Records without verified coordinates remain accessible by source table, search or species link. Existing source limitations include gaps in fish mortality, farm and fishing boundaries, industrial discharges, nutrient, organic pollution and fish-tissue series, forest disturbance footprints and downloadable paired discharge. Water Results retain original values and qualifiers. The dedicated charts apply thresholds only when the reference matches the record jurisdiction, material, basis and unit.

### Refresh and validate

Download the public [GeoNames cities500 archive](https://download.geonames.org/export/dump/cities500.zip) and its [level 1](https://download.geonames.org/export/dump/admin1CodesASCII.txt) and [level 2](https://download.geonames.org/export/dump/admin2Codes.txt) administrative names into the local source cache. GeoNames updates these files. The exported GeoJSON records the snapshot hashes and retrieval date.

```sh
python tools/export_atlas_places.py /path/to/cache/cities500.zip --admin1 /path/to/cache/admin1CodesASCII.txt --admin2 /path/to/cache/admin2Codes.txt --retrieved YYYY-MM-DD
python tools/build_atlas_integration_release.py --date YYYY-MM-DD
python tools/build_atlas_integration_release.py --date YYYY-MM-DD --check
python tools/validate_environmental_atlas.py
python tools/validate_water_quality_release.py
python tools/validate_loricariid_release.py
```

Keep the publisher archives outside the website checkout. Review new image credits and license terms in `pressure-photos.json`. When previewing, verify source-oriented country results, the four layer groups, station and species link round-trips and published downloads at the repository subpath. [Coverage and methods](https://thurein2003.github.io/mekong-river-data-analyst-pages/atlas-coverage.html) · [GIS source catalog](https://thurein2003.github.io/mekong-river-data-analyst-pages/sources.html?collection=gis)

## Base atlas v1.0.0 · December 11, 2026

## Inventory

| Record type | Rows | Coverage and grain |
| --- | ---: | --- |
| Monitoring stations | 43 | One public station record, including 16 stations without a source-supported point. The atlas carries an example reading and provides historical source rows where available. |
| Fish events | 14 | One public event index entry. Two points represent reported localities. Twelve entries retain unknown exact coordinates. |
| Specimens | 4 | One published species specimen location. |
| Dams and other barriers | 405 | One Global Dam Watch barrier. Twenty-eight include a corroborated May 2024 operating status. |
| Reservoirs | 332 | One simplified Global Dam Watch reservoir polygon matched to its barrier. |
| Mines | 816 | 815 Stimson satellite or source-cited footprints and one USGS mine inventory point. Includes 159 Stimson gold and 96 rare earth sites. |
| Industrial and wastewater facilities | 21 | 19 HydroWASTE inventory points, one USGS refinery and one PCD treatment plant measurement record. |
| Pollution incidents | 2 | One March 2025 Kok water sampling record and one June 2022 Bijiang tailings-water overflow report. Coordinates represent the cited reference locality. |
| Protected areas and habitats | 4 | One published Ramsar area reference point. |
| River infrastructure | 3 | Two bridges and one lock. A Thai–Lao bridge contributes coverage to both countries. |
| Cropland grid cells | 445 | Half-degree country-and-basin polygons with class 40 sample counts from 24 ESA WorldCover 2021 tiles. |

The 2,089 location records include 2,061 with geographic geometry. Separately, the directed network contains 2,184 model reaches. Charts index 2,544 environmental rows at 37 sites and 337 satellite-derived elevations at four reservoirs. Full record counts and SHA-256 hashes appear in the [release manifest](docs/data/atlas-release.json).

## Files and field meanings

- [Atlas CSV](docs/data/atlas-records.csv) contains one row per inventory point, polygon or unpositioned record. [Atlas GeoJSON](docs/data/atlas-features.geojson) has the same feature IDs. Coordinates use WGS84, longitude then latitude in GeoJSON. A reservoir's CSV coordinates refer to its published representative point. Null geometry and blank coordinates preserve unresolved locations.
- `id` is the source-derived persistent key. `name` and `local_name` retain a display name and the original-language name when known. `category` and `subtype` distinguish evidence types. `country` and `country_codes` identify site countries. `province`, `township`, `river`, and `watershed` retain published or reviewed geography. An approximate site name or published sub-basin can be broader than a surveyed position.
- `coordinate_accuracy` explains location precision without implying that decimal places are a surveyed accuracy. `reported_date` preserves the original date, window or year. `date_role`, original construction fields and `status_as_of` identify separate meanings where supplied. `last_updated` is the dataset source-update date or the atlas access date.
- `description`, `operational_status`, `environmental_findings`, and `environmental_risks` carry distinct source-supported facts. A blank field means the fact remains unavailable in this release. `evidence_status`, `source_url`, `source_locator`, `source_id`, and `source_license` identify provenance and reuse. Photo fields contain per-image provenance and permission. Multiple images are retained in the GeoJSON photo gallery.
- [Network GeoJSON](docs/data/atlas-network.geojson) stores one line per retained SWORD reach. `nextIds` preserves the publisher's downstream IDs. `routeNextIds` gives the subset validated for navigation. `stationLinks` and `facilityLinks` retain the centerline offset and fraction along the reach. Related links in the location GeoJSON carry the checked reach path and offsets.
- [Time series](docs/data/atlas-series.json) groups readings by site, measurement, material and unit. Per-series CSV downloads preserve original values, dates, qualifiers, source row locators and version. Circles show published numeric results. Open triangles show reporting limits. Arsenic dots position interval records at the start of the sampling window with the full interval in the source rows. No points are interpolated. Reservoir elevations retain the EGM2008 geoid and the publisher's satellite method.

## Source screening and limitations

- **Global Dam Watch.** Retained barriers within the generalized Mekong boundary whose named main basin was Mekong or unspecified. Matching reservoir outlines were clipped and topology-preserving simplified. A small number of GDW locations outside the boundary and locations named in other basins were excluded. Construction dates do not establish modern operation. MRC, Open Development Mekong and Global Energy Monitor inventories were reviewed for context. A Stimson May 2024 status was attached only for a unique normalized name, the same country and a coordinate match within 1 km. [GDW](https://doi.org/10.6084/m9.figshare.25988293.v1) · [Stimson dam snapshot](https://www.stimson.org/2024/all-dams-map-of-the-mekong-basin/) · [Mekong Dam Monitor](https://www.stimson.org/project/mekong-dam-monitor/) · [GEM tracker](https://globalenergymonitor.org/projects/global-hydropower-tracker/)
- **Mining and industry.** Stimson permits data use with attribution. Of 927 worksheet rows labelled Mekong, 815 were inside the atlas boundary. The 112 withheld locations are in Laos and remain a boundary-delineation review item. A USGS Dashuijing coordinate was withheld because it conflicts with the operator's published location. The original Stimson classifications and row numbers remain visible. SHRF mine reports were checked as regional context. HydroWASTE treats plant positions, modeled outfalls and effluent separately. The PCD plant record includes reported treated effluent findings, with the exact outfall coordinate unavailable. [Stimson](https://www.stimson.org/2025/mining-in-mainland-southeast-asia-river-basins-dashboard/) · [SHRF](https://shanhumanrights.org/?p=4148) · [USGS](https://doi.org/10.3133/ofr20261018) · [HydroWASTE](https://doi.org/10.6084/m9.figshare.14847786.v1)
- **River connectivity.** The SWORD v17b Asia hb44 component 1 and Mekong boundary screen retain 2,184 reaches. The component screen excluded 69 candidates belonging to separate networks. All published IDs and neighbor lists were checked against the Zenodo DBF. Route edges require reciprocal source links, endpoint agreement within 250 m, and valid oriented lines. The 2,065 routable edges are cycle-free. Three line directions remain unresolved. Twenty stations and five dams had both a compatible river name and supported proximity to a centerline. The reviewed reach between the Ruak and Kok mouths keeps its source name and corrected mainstem name separately. The 109 ordered site-to-station connections yield 218 navigation entries, one per direction of exploration. No mine is linked to a receiving channel by proximity. Seasonal reversal, local floodplain connections and contaminant transport need independent observations. [SWORD and license](https://zenodo.org/records/15299138) · [CUAHSI mirror](https://arcgis.cuahsi.org/arcgis/rest/services/SWOT/world_SWORD_reaches_mercator_v17b/FeatureServer/0) · [MRC navigation, page 16](https://laws.md.go.th/mrc/backend/images/viewfile/1-1-2023102622650IW.pdf#page=16) · [HydroSHEDS products](https://www.hydrosheds.org/products)
- **Fisheries, hydrology and habitats.** Most event sources lack verified coordinates or repeat observations at the same identified site. The atlas supports these as distinct reports and leaves fish time series empty when evidence is insufficient. MRC and GRDC provide discharge and stage at named stations. Redistribution rights remain unresolved, so the portal links provide retrieval. The reservoir elevation chart covers GRanD-linked Manwan, Dachaoshan, Jinghong and Nuozhadu. Publisher CSV dates run December 2010 to May 2022. The Ramsar points identify fish habitat areas. Wider protected-area polygon lineage and reuse terms remain unresolved. [MRC Data Portal](https://portal.mrcmekong.org/) · [GRDC](https://grdc.bafg.de/data/data_portal/) · [Shen et al.](https://doi.org/10.5281/zenodo.7251283) · [Reservoir methods](https://doi.org/10.5194/essd-14-5671-2022) · [Ramsar](https://rsis.ramsar.org/) · [ODM protected areas](https://data.opendevelopmentmekong.net/en/dataset/greater-mekong-subregion-protected-and-heritage-areas)
- **Land cover and imagery.** The agriculture layer uses ESA WorldCover 2021 v200. At basin scale the Atlas samples the publisher COGs by nearest neighbour on a 0.01° grid. It reports the class-40 count and sample fraction within each 0.5° cell and country segment clipped to the Mekong boundary. Cells need at least 25 classified samples. These fractions describe classified samples. Pixel area changes with latitude. At zoom 9 and above the layer uses live Terrascope tiles. Cropland is pink in the source classification. Original COG identifiers and download links accompany the atlas grid. The satellite basemap uses live 2016 Sentinel-2 mosaic tiles, with no copied basemap tiles in the release. NASA GIBS and Landsat coverage were reviewed as imagery alternatives. The original map's OpenStreetMap tile policy and Natural Earth attributions remain visible. [WorldCover download and attribution](https://esa-worldcover.org/en/data-access) · [EOX terms](https://cloudless.eox.at/documentation/faq) · [NASA GIBS](https://nasa-gibs.github.io/gibs-api-docs/access-basics/) · [OSM terms](https://www.openstreetmap.org/copyright)

## Photograph credits

- Jinghong Dam and reservoir, February 22, 2011. Ulrich Gail, CC0 1.0. [Original photo and license](https://commons.wikimedia.org/wiki/File:Jinghong_dam.jpg)
- Nam Ngum 1 Dam and two Nam Ngum reservoir angles, December 1, 2011. Chaoborus, CC BY-SA 3.0. [Dam](https://commons.wikimedia.org/wiki/File:Nam_Ngum_1_Dam.JPG) · [Reservoir](https://commons.wikimedia.org/wiki/File:Islands_on_Nam_Ngum_Lake.JPG) · [Second view](https://commons.wikimedia.org/wiki/File:Islands_on_Nam_Ngum_Lake-2.JPG)
- Yongchang Lancang River Bridge under construction, September 3, 2026. Glabb, CC BY-SA 3.0. [Original photo and license](https://commons.wikimedia.org/wiki/File:The_Yongchang_Lancang_River_Bridge.jpg)

The atlas uses reduced-size Commons previews. Case and site photos without verified permission remain source links or receive an image-unavailable label.

## Reproduce

Use Python 3.11 or newer with Shapely 2.0.7, pyshp 3.0.3, pyproj and Rasterio 1.4.4. Acquire the linked publisher files in a local cache. Keep original archives out of the public repository.

```sh
python tools/export_atlas_dams.py "$atlas_cache/GDW_v1_0_shp.zip" docs/data/map-boundaries.json "$atlas_cache/dams.json"
python tools/enrich_atlas_dam_status.py "$atlas_cache/dams.json" "$atlas_cache/stimson-dams.csv" "$atlas_cache/dams-enriched.json"
python tools/export_stimson_mines.py "$atlas_cache/stimson-mines.csv" docs/data/map-boundaries.json "$atlas_cache/mines.json" --retrieved 2026-12-11
python tools/export_atlas_incidents.py "$atlas_cache"
python tools/export_atlas_cropland.py docs/data/map-boundaries.json "$atlas_cache/cropland.json" --date 2026-12-11
python tools/export_atlas_network.py --shapefile "$atlas_cache/as_sword_reaches_hb44_v17b.shp" --boundaries docs/data/map-boundaries.json --records docs/data/map-records.json --dams "$atlas_cache/dams-enriched.json" --output docs/data/atlas-network.geojson
python tools/export_atlas_reservoir_levels.py "$atlas_cache/dams-enriched.json" "$atlas_cache/01 res_loc.zip" "$atlas_cache/02 res_wse.zip" "$atlas_cache"
python tools/build_environmental_atlas.py --date 2026-12-11 --wastewater "$atlas_cache/HydroWASTE_v10.zip" --geometry "$atlas_cache/mines.json" "$atlas_cache/dams-enriched.json" "$atlas_cache/china-facilities.json" "$atlas_cache/incidents.json" "$atlas_cache/th-wastewater.json" "$atlas_cache/cropland.json" --series "$atlas_cache/reservoir-series.json"
python tools/validate_environmental_atlas.py
```

The online browser geometry was retrieved from the CUAHSI mirror and cross-checked against the original SWORD shapefile DBF. Supply its GeoJSON as `--shapefile` and the DBF as `--attributes` to reproduce the same inputs. The mirror route can be fetched with `tools/fetch_atlas_network_mirror.py`. Rebuilding directly from the original shapes may produce slightly different generalized line geometries.

- Stimson [mines CSV](https://docs.google.com/spreadsheets/d/1bfGeMKv3piuMtmnJJq_XW3cBwVwtYISSjX1o4jqRLZE/export?format=csv&gid=1355866538) and [status CSV](https://docs.google.com/spreadsheets/d/1am93nGYZ3vkdX9CVWeC8o4XFi142h3rLN2YpxtY8H9g/gviz/tq?tqx=out:csv) are live worksheets. Record retrieval dates and compare each new snapshot. The published mine inputs used SHA-256 `2aa50ecf93bf8081ed3f65ae425a0926c9ca779e95733e2ed02e150bfa4a474b`.
- Recheck position validity, duplicate IDs, route graph cycles and trace endpoints, reused photos and source dates. Validate existing monitoring and species manifests, the atlas manifest and versioned table counts before staging public files. The atlas page depends on GitHub Pages subpath-relative assets.

## Changelog

- **v1.1.0** adds a unified location atlas, separate water analytics, populated places, documented fish distribution and cited pressure examples.
- **v1.0.0** adds source-backed facility, reservoir, mine, protected habitat, incident and infrastructure layers, the directed river network, a classified land-cover overlay, and site readings with downloadable rows. Existing water and fish records retain their project IDs.
