"""Write the manually reviewed incident and facility records, with source locators."""
import json
import sys
from pathlib import Path

BASE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.cwd()
REV = "2026-12-11"
USGS = "https://pubs.usgs.gov/of/2026/1018/ofr20261018_pamphlet.pdf"
PCD = "https://epo01.pcd.go.th/th/news/detail/181868/"
RESEARCHSQUARE = "https://doi.org/10.21203/rs.3.rs-1958574/v1"
FACTS = "Factual summary with attribution; source media excluded"
USGS_TERMS = "USGS-authored factual entries, U.S. public domain"
EMPTY = dict(local_name="", township="", river="", watershed="Mekong",
             operational_status="", description="", environmental_findings="", photo_url="",
             photographer="", photo_license="", photo_license_url="", last_updated=REV)


def feature(lon, lat, **properties):
    return {
        "type": "Feature", "id": properties["id"],
        "geometry": {"type": "Point", "coordinates": [lon, lat]},
        "properties": EMPTY | properties,
    }


def save(filename, rows):
    (BASE / filename).write_text(json.dumps(
        {"type": "FeatureCollection", "features": rows},
        ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def incidents():
    # March grab sites are linked at locality level to a later station registry.
    kok = feature(
        99.3527649, 20.091395,
        id="incident-kok-kaeng-tum-20250319",
        name="Kok River lead and arsenic investigation",
        local_name="การตรวจสารปนเปื้อนในแม่น้ำกก บ้านแก่งตุ๋ม",
        category="incident", subtype="Measured river contamination",
        country="TH", province="Chiang Mai", township="Tha Ton, Mae Ai",
        coordinate_accuracy="Later PCD KK01 station registry point; original March grab coordinate unavailable",
        river="Kok", reported_date="2025-03-19",
        description="Environmental and Pollution Control Office 1 sampled three Kok River locations on 19 March 2025. This record describes the border site near Kaeng Tum.",
        environmental_findings="At the border sampling location, PCD reported arsenic 0.026 mg/L and lead 0.076 mg/L in surface water. The office compared these results to 0.010 mg/L and 0.050 mg/L respectively. The release provides no facility-specific source attribution.",
        source_url=PCD, source_locator="Official investigation announcement, point 1; sampling 19 March 2025. Coordinate reference: project station th-epo01-kk01, PCD round 25 PDF p. 39.",
        evidence_status="Government measurement and published alert",
        source_license=FACTS, source_id="pcd-kok-march-2025",
    )
    # This is the published Jinding town reference, not an outfall coordinate.
    bijiang = feature(
        99 + 24 / 60, 26 + 25 / 60,
        id="incident-bijiang-jinding-20220619",
        name="Jinding emergency-pool spill into the Bijiang",
        local_name="兰坪金顶选矿厂应急池尾矿水外溢",
        category="incident", subtype="Tailings-water spill",
        country="CN", province="Yunnan", township="Jinding, Lanping",
        coordinate_accuracy="Published town reference; exact discharge location unavailable",
        river="Bijiang", reported_date="2022-06-19",
        description="A Lanping County briefing reported on 22 June 2022 that tailings water from a Jinding mineral-processing emergency pool entered the Bijiang on 19 June. County staff reported stopping the flow after about two hours.",
        environmental_findings="The county briefing said the monitored sections met Class III water-quality criteria and reported no exceedance for monitored heavy-metal parameters. The article does not publish concentrations or individual sample coordinates.",
        source_url="https://eco.gov.cn/news_info/56348.html",
        source_locator=f"Lanping County briefing reproduced by Eco China / The Paper. Jinding town reference: Xu et al. (2022), study-area description, {RESEARCHSQUARE}.",
        evidence_status="County incident briefing reported in Chinese media",
        source_license=FACTS, source_id="bijiang-jinding-spill-2022",
    )
    return [kok, bijiang]


def facilities():
    jinding = feature(
        99.43, 26.40,
        id="usgs-mine-cn-lanping-jinding", name="Lanping Jinding Mine",
        local_name="兰坪金顶铅锌矿", category="mine", subtype="Lead and zinc",
        country="CN", province="Yunnan", township="Jinding, Lanping",
        coordinate_accuracy="USGS facility point published to 0.01°; positional accuracy unspecified",
        river="Bijiang", reported_date="2026-06-12",
        description="USGS lists Yunnan Jinding Zinc Industry as the operator of the Lanping Jinding Mine. The facility table describes industry conditions as of 2023.",
        source_url=f"{USGS}#page=22", source_locator="Open-File Report 2026–1018, Table 5, printed p. 14, Zinc mine row. Bijiang connection documented in https://pmc.ncbi.nlm.nih.gov/articles/PMC6926504/.",
        evidence_status="Government geospatial publication",
        source_license=USGS_TERMS, source_id="usgs-china-mineral-facilities-2026",
    )
    lincang = feature(
        100.10, 23.92,
        id="usgs-industry-cn-lincang-germanium", name="Lincang Germanium Refinery",
        local_name="云南临沧鑫圆锗业股份有限公司", category="industry", subtype="Germanium refinery",
        country="CN", province="Yunnan",
        coordinate_accuracy="USGS facility point published to 0.01°; positional accuracy unspecified",
        reported_date="2026-06-12",
        description="USGS lists a germanium refinery in Lincang, operated in its industry inventory by Yunnan Lincang Xinyuan Germanium Industrial. Its published point falls inside the generalized Mekong basin. No discharge record was linked to this facility.",
        source_url="https://pubs.usgs.gov/publication/ofr20261018/full#ofr20261018-t05",
        source_locator="Open-File Report 2026–1018, Table 5, Germanium refinery row. Operator name cross-checked in Shenzhen Stock Exchange company filing published 23 April 2026.",
        evidence_status="Government geospatial publication",
        source_license=USGS_TERMS, source_id="usgs-china-mineral-facilities-2026",
    )
    return [jinding, lincang]


def wastewater():
    observed = (
        "https://epo01.pcd.go.th/th/view/?file="
        "oJM3MRkjoF5aZUD5nGS4Z3NjoGq3AxjkoGyaAaD3nGq4ZKN0oGO3Z0jloGMaZaDjnGW4YKN3oGS3ZxjjoGWaAaD2nGS4BKN2oGq3A0jkoGEaZUDmnGW4AaNloGO3ZxjgoJIaoUEcnJM4Y3OyoJk3nHkzoF9aqKEcnGy4AUNkoF93MRkuoJ9aoUEjnKI4YjWewEb3QWewEb3Q"
        "&n=%E0%B8%AA%E0%B8%84%E0%B8%9E1_%E0%B8%A3%E0%B8%B2%E0%B8%A2%E0%B8%87%E0%B8%B2%E0%B8%99%E0%B8%AA%E0%B8%96%E0%B8%B2%E0%B8%99%E0%B8%81%E0%B8%B2%E0%B8%A3%E0%B8%93%E0%B9%8C%E0%B8%84%E0%B8%B8%E0%B8%93%E0%B8%A0%E0%B8%B2%E0%B8%9E%E0%B8%AA%E0%B8%B4%E0%B9%88%E0%B8%87%E0%B9%81%E0%B8%A7%E0%B8%94%E0%B8%A5%E0%B9%89%E0%B8%AD%E0%B8%A1%E0%B8%A0%E0%B8%B2%E0%B8%84%E0%B9%80%E0%B8%AB%E0%B8%99%E0%B8%B7%E0%B8%AD_2568"
        "&t=GTMgq2qxqS9cMUug#page=46"
    )
    coords = (
        "https://epo01.pcd.go.th/attachment/iu/download.php?WP="
        "qUIcnKt5pQEgZKqCGWOghJstqTgcWat3pQygA3p0GQWgG2rDqYyc4Uux#page=54"
    )
    return [feature(
        99.8528, 19.9123,
        id="pcd-industry-th-chiang-rai-wastewater",
        name="Chiang Rai Municipal Wastewater Treatment Plant",
        local_name="ระบบบำบัดน้ำเสียเทศบาลนครเชียงราย",
        category="industry", subtype="Municipal wastewater treatment",
        country="TH", province="Chiang Rai", township="Mueang Chiang Rai",
        coordinate_accuracy="Published plant coordinate; exact outfall coordinate unavailable",
        river="Kok", reported_date="2025-05-16", operational_status="Operating at May 2025 inspection",
        description="Municipal wastewater treatment plant. The agency process diagram and Thailand Environment Institute describe treated effluent released to the Kok River. The 2025 report gives a design capacity of 27,200 cubic metres per day.",
        environmental_findings="PCD tested treated effluent on 16 May 2025. Reported pH 7.59, BOD 5.66 mg/L, suspended solids 18 mg/L, fats/oils/grease 4.95 mg/L, total phosphorus 0.062 mg P/L and TKN 11.68 mg N/L. Reported parameters with listed standards were within the corresponding limits.",
        source_url=observed,
        source_locator=f"PCD Office 1 FY 2568 regional environmental report, PDF p. 46, Table 8. Coordinate: FY 2563 wastewater report, PDF p. 54 ({coords}). Kok receiving river: https://tei.or.th/thaicityclimate/aboutacccrn_chiangrai.html",
        evidence_status="Government facility record and measured outfall effluent",
        source_license=FACTS, source_id="pcd-chiang-rai-wastewater-2025",
    )]


if __name__ == "__main__":
    save("incidents.json", incidents())
    save("china-facilities.json", facilities())
    save("th-wastewater.json", wastewater())
