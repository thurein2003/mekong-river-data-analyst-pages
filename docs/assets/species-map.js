import {fetchFile} from './common.js';

let regionalData;

export function readRegions() {
  regionalData ??= fetchFile('data/species-regions.geojson').then(response => response.json());
  return regionalData;
}
