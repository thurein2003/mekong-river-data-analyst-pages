import {strToU8, writePolygonShapefile, zipSync} from './vendor/watershed-shapefile-tools.js';

const source = 'https://doi.org/10.6084/m9.figshare.9890531';
const attributes = 'https://data.hydrosheds.org/file/technical-documentation/BasinATLAS_Catalog_v10.pdf';
const scopes = {
  level: 'All Mekong sub-basins at the selected BasinATLAS level.',
  selected: 'The selected sub-basin only.',
  upstream: 'The selected sub-basin and the highlighted upstream units. Each unit is a separate feature.',
};

function orientedRing(ring, clockwise) {
  const [originX, originY] = ring[0];
  let signedArea = 0;
  for (let index = 1; index < ring.length; index += 1) {
    const [x1, y1] = ring[index - 1], [x2, y2] = ring[index];
    signedArea += (x1 - originX) * (y2 - originY) - (x2 - originX) * (y1 - originY);
  }
  return (signedArea < 0) === clockwise ? ring : [...ring].reverse();
}

function shapefileRings({type, coordinates}) {
  const polygons = type === 'Polygon' ? [coordinates] : coordinates;
  // ESRI polygon exteriors wind clockwise and holes wind counterclockwise.
  return polygons.flatMap(polygon => polygon.map((ring, index) => orientedRing(ring, index === 0)));
}

function attributesFor(properties, level) {
  return {
    HYBAS_ID: String(properties.HYBAS_ID),
    MAIN_BAS: String(properties.MAIN_BAS),
    NEXT_DOWN: String(properties.NEXT_DOWN),
    PFAF_ID: String(properties.PFAF_ID),
    LEVEL: level,
    SUB_AREA: properties.SUB_AREA,
    UP_AREA: properties.UP_AREA,
    ENDO: properties.ENDO,
    COAST: properties.COAST,
    ele_mt_sav: properties.ele_mt_sav,
    slp_dg_sav: properties.slp_dg_sav,
    pre_mm_syr: properties.pre_mm_syr,
    PARENT_L6: String(properties.parent_level6_id ?? ''),
    SOURCE_URL: properties.source_url,
  };
}

export async function watershedArchive({features, level, scope, selectedId}) {
  const name = scope === 'level' ? `mekong-watersheds-level${level}`
    : scope === 'selected' ? `mekong-subbasin-${selectedId}` : `mekong-subbasin-${selectedId}-upstream`;
  const rows = features.map(feature => attributesFor(feature.properties, level));
  const rings = features.map(feature => shapefileRings(feature.geometry));
  const files = await new Promise((resolve, reject) => {
    writePolygonShapefile(rows, 'POLYGON', rings, (error, written) => error ? reject(error) : resolve(written));
  });
  const readme = [
    'Mekong watershed shapefile',
    '',
    `BasinATLAS v1.0, level ${level}. ${features.length} polygon records.`,
    scopes[scope],
    scope === 'level' ? '' : `Selected HYBAS_ID ${selectedId}.`,
    'WGS 84 geographic coordinates (EPSG:4326). Coordinates are in degrees.',
    'Extract all files into one folder and open the .shp file in a GIS.',
    '',
    'HYBAS_ID, MAIN_BAS, NEXT_DOWN, PFAF_ID and PARENT_L6 are text identifiers to preserve their digits.',
    'SUB_AREA and UP_AREA are published square kilometres.',
    'ele_mt_sav is mean elevation in metres. slp_dg_sav is slope in tenths of a degree.',
    'pre_mm_syr is long-term annual precipitation in millimetres.',
    'PARENT_L6 is the level-6 parent ID for level-8 units. SOURCE_URL identifies the source dataset.',
    `Field definitions: ${attributes}`,
    '',
    'Source: Linke et al. (2019), Scientific Data 6, 283. doi:10.1038/s41597-019-0300-6.',
    `BasinATLAS dataset: ${source}`,
    'License: CC BY 4.0, https://creativecommons.org/licenses/by/4.0/.',
    'The Mekong atlas selects the relevant unit records, rounds geometry coordinates to five decimal places,',
    'and reorients polygon rings for shapefile export.',
    '',
  ].join('\n');
  const zip = zipSync({
    [name + '.shp']: new Uint8Array(files.shp.buffer),
    [name + '.shx']: new Uint8Array(files.shx.buffer),
    [name + '.dbf']: new Uint8Array(files.dbf.buffer),
    [name + '.prj']: strToU8(files.prj),
    [name + '.cpg']: strToU8('UTF-8'),
    'README.txt': strToU8(readme),
  }, {level: 3});
  return {name: name + '.zip', blob: new Blob([zip], {type: 'application/zip'})};
}
