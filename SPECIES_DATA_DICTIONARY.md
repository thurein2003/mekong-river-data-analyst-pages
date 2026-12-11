# Mekong–Lancang species catalog

The species component starts at **v1.0.0**. Monitoring tables have their own v1.2.0 release and original record IDs. The species download contains UTF-8 CSVs, GeoJSON, this dictionary, and a manifest with row counts and SHA-256 checksums.

## Evidence scope

The Cowx et al. workbook contains 1,393 names as it was published. Some entries use open nomenclature or historical identifications. The status column preserves these distinctions. A basin-listed name supports search and a source-linked checklist profile. Country filters use the separately reviewed localities with an explicit country. Modeled ecoregions come from Sun et al. and describe where the study estimated potential sub-basin distribution. The interactive map shades an entire ecoregion when it contains qualifying sub-basins. Museum and survey coordinates are distinct points with their own sources and precision.

The reviewed profiles include source-supported traits and locality descriptions. Fields awaiting documentation are listed in each profile. A blank local name or assessment date describes a data gap. Conservation categories from the checklist refer to the publisher's compilation. Profile assessments record a year where the referenced assessment provides one.

## Tables

| File | One row | Important fields |
| --- | --- | --- |
| `species.csv` | One catalog taxon ID | Scientific and common names, common-name source, family, order, authority, country codes, and profile depth |
| `species-inventory.csv` | One named row in the Cowx workbook | Taxonomy as published, authority, guild code, conservation category, underlying reference, source row, and verification status |
| `species-distribution.csv` | One reviewed taxon locality or country-specific basin statement | Country, waterbody, native or introduced status as reported, latitude and longitude in WGS84 when sourced, location precision, URL, and locator |
| `species-ranges.csv` | One taxon and modeled ecoregion | Ecoregion ID, number of source HydroBASINS level 8 sub-basins, modeled evidence label, source URL and workbook |
| `species-regions.geojson` | One of seven generalized ecoregion polygons | Ecoregion ID and name, WGS84 geometry, source URL and license |
| `species-local-names.csv` | One name in a source language and country context | Species ID, country code, language, name as documented, source URL, provider and reference ID |
| `species-fishbase.csv` | One exact scientific-name match to FishBase v24.07 | English display name, habitat flags, species-wide length in cm with length type, weight in g, longevity in years, depth in m, source reference numbers |
| `species-fishbase-names.csv` | One FishBase name assigned to the relevant country and language | FishBase record and literature reference IDs, original script where available, reuse license |
| `species-historical-names.csv` | One historical usage or synonym cited for a taxon | Source name, explanatory scope, taxonomic reference |
| `species-traits.csv` | One reviewed trait description | Trait key, evidence summary, URLs of the profile bibliography |
| `species-conservation.csv` | One linked assessment or one historical checklist category | Status, assessment year where known, source URL, note |
| `species-image-metadata.csv` | One displayed reference specimen image | Species ID, website asset, creator, source URL, specific license, license URL, processing or provenance note |
| `species-health-links.csv` | One explicit case-context cross-reference | Species ID, fish-event ID, relationship, evidence status, case source |
| `species-references.csv` | One cited source for one species profile | Reference title, URL and note on the fact or group of facts supported |
| `species-sources.csv` | One catalog-level source or credit record | Publisher, coverage, access status, link and reuse terms when stated |

## Identifiers and provenance

`species_id` is a lowercase hyphenated scientific-name key. The two input study tables join on exact normalized spellings. Taxonomic reinterpretations, spelling conflicts and alternate names require review. `country_code` uses ISO alpha-2 and `country_codes` uses a pipe separator. Reported local names can be used for search while preserving their script and source. `source_locator` identifies the worksheet row, voucher or published locator where available. `profile_bibliography` joins the citations discussed in the profile and supports review of the trait summary.

The names in `species-health-links.csv` are candidate species within the reported genus context. The confirmed species of the affected fish remains unresolved. Surface-water record IDs and fish-event IDs retain their classifications and citations in the monitoring release.

## Source terms

- Cowx et al., *Mekong Fish Species List*, publisher supplement, CC BY 4.0. [Article](https://doi.org/10.1080/23308249.2024.2401018) · [Workbook deposit](https://doi.org/10.6084/m9.figshare.27034398.v1)
- Sun et al., Mekong connectivity archive, CC BY 4.0. HydroBASINS level 8 IDs were joined to the supplied ecoregions and the geometry simplified. [Article](https://doi.org/10.1038/s43247-025-02467-y) · [Data archive](https://doi.org/10.5281/zenodo.15273072)
- Photograph permissions apply per image. A media license appears in the photo metadata and profile credit. The catalog archive includes image reference metadata.
- Reviewed evidence summaries cite the publications shown in each profile. Linked research publications retain their publisher's reuse terms.

FishBase 24.07 name and trait records use [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) with [FishBase attribution](https://www.fishbase.org/). The catalog joins FishBase by exact documented scientific name and excludes unresolved historical Bagarius matches. FishBase country fields on vernacular names describe the name record and do not imply occurrence in that country’s Mekong drainage. The combined archive retains the different licenses for each source.
