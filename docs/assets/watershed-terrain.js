import {element} from './common.js';
import {t} from './language.js';

const earth = () => L.CRS.EPSG3857;
const cameraHome = () => ({eye: {x: .53, y: -.95, z: .75}, center: {x: 0, y: 0, z: 0}, up: {x: 0, y: 0, z: 1}});
let plotlyRequest;

function loadPlotly() {
  plotlyRequest ??= new Promise((resolve, reject) => {
    const script = element('script');
    script.src = 'assets/plotly-gl3d-3.4.0.min.js';
    script.onload = () => resolve(window.Plotly);
    script.onerror = () => {
      script.remove();
      plotlyRequest = undefined;
      reject(new Error('Could not load the 3D renderer'));
    };
    document.head.append(script);
  });
  return plotlyRequest;
}

function coverageMask(geometries, cols, rows, startX, startY, step) {
  if (!geometries.length) return null;
  const canvas = element('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const context = canvas.getContext('2d', {willReadFrequently: true});
  context.beginPath();
  for (const {type, coordinates} of geometries) {
    const polygons = type === 'Polygon' ? [coordinates] : coordinates;
    for (const polygon of polygons) {
      for (const ring of polygon) {
        for (let index = 0; index < ring.length; index += 1) {
          const [lng, lat] = ring[index];
          const {x, y} = earth().project({lat, lng});
          const column = (x - startX) / step + .5, row = (startY - y) / step + .5;
          if (index === 0) context.moveTo(column, row);
          else context.lineTo(column, row);
        }
        context.closePath();
      }
    }
  }
  context.fill('evenodd');
  return context.getImageData(0, 0, cols, rows).data;
}

function terrainMesh(elevation, bounds, geometries) {
  const {data, values} = elevation;
  const [west, , , north] = data.bounds, cell = data.cell_size;
  const low = earth().project(bounds.getSouthWest()), high = earth().project(bounds.getNorthEast());
  const firstCol = Math.max(0, Math.floor((low.x - west) / cell));
  const lastCol = Math.min(data.width - 1, Math.floor((high.x - west) / cell));
  const firstRow = Math.max(0, Math.floor((north - high.y) / cell));
  const lastRow = Math.min(data.height - 1, Math.floor((north - low.y) / cell));
  const stride = Math.max(1, Math.ceil(Math.max(lastCol - firstCol, lastRow - firstRow) / 300));
  const cols = 1 + Math.floor((lastCol - firstCol) / stride), rows = 1 + Math.floor((lastRow - firstRow) / stride);
  if (cols < 2 || rows < 2) return null;

  const step = cell * stride;
  const startX = west + (firstCol + .5) * cell, startY = north - (firstRow + .5) * cell;
  const mask = coverageMask(geometries, cols, rows, startX, startY, step);
  const width = (cols - 1) * step / 1000, height = (rows - 1) * step / 1000;
  const plottedX = x => (x - startX) / 1000 - width / 2;
  const plottedY = y => (y - startY) / 1000 + height / 2;
  const x = [], y = [], z = [], i = [], j = [], k = [];
  const vertex = new Int32Array(cols * rows).fill(-1);
  let minZ = Infinity, maxZ = -Infinity;

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const index = row * cols + col;
      const heightM = values[(firstRow + row * stride) * data.width + firstCol + col * stride];
      if (heightM === data.nodata || (mask && mask[4 * index + 3] < 128)) continue;
      vertex[index] = z.length;
      x.push(plottedX(startX + col * step));
      y.push(plottedY(startY - row * step));
      z.push(heightM);
      minZ = Math.min(minZ, heightM);
      maxZ = Math.max(maxZ, heightM);
    }
  }
  const addFace = (a, b, c) => {
    if (a < 0 || b < 0 || c < 0) return;
    i.push(a);
    j.push(b);
    k.push(c);
  };
  for (let row = 0; row < rows - 1; row += 1) {
    for (let col = 0; col < cols - 1; col += 1) {
      const index = row * cols + col;
      const a = vertex[index], b = vertex[index + 1], c = vertex[index + cols], d = vertex[index + cols + 1];
      addFace(a, c, b);
      addFace(b, c, d);
    }
  }
  if (!i.length) return null;

  function drape(worldX, worldY) {
    const gx = (worldX - startX) / step, gy = (startY - worldY) / step;
    const col = Math.floor(gx), row = Math.floor(gy);
    if (col < 0 || row < 0 || col >= cols - 1 || row >= rows - 1) return null;
    const dx = gx - col, dy = gy - row, index = row * cols + col;
    const a = vertex[index], b = vertex[index + 1], c = vertex[index + cols], d = vertex[index + cols + 1];
    if (dx + dy <= 1) {
      if (a < 0 || b < 0 || c < 0) return null;
      return z[a] * (1 - dx - dy) + z[b] * dx + z[c] * dy;
    }
    if (b < 0 || c < 0 || d < 0) return null;
    return z[b] * (1 - dy) + z[c] * (1 - dx) + z[d] * (dx + dy - 1);
  }

  return {x, y, z, i, j, k, width, height, step, minZ, maxZ, plottedX, plottedY, drape};
}

function riverTrace(features, mesh) {
  const x = [], y = [], z = [];
  const lift = Math.max(1, (mesh.maxZ - mesh.minZ) * .006);
  function add(point) {
    const height = mesh.drape(point.x, point.y);
    x.push(height === null ? null : mesh.plottedX(point.x));
    y.push(height === null ? null : mesh.plottedY(point.y));
    z.push(height === null ? null : height + lift);
  }
  for (const {geometry: {type, coordinates}} of features) {
    const lines = type === 'LineString' ? [coordinates] : coordinates;
    for (const line of lines) {
      const points = line.map(([lng, lat]) => earth().project({lat, lng}));
      add(points[0]);
      for (let index = 1; index < points.length; index += 1) {
        const start = points[index - 1], end = points[index];
        const steps = Math.ceil(start.distanceTo(end) / Math.max(450, mesh.step / 2));
        for (let offset = 1; offset <= steps; offset += 1) {
          const fraction = offset / steps;
          add({x: start.x + (end.x - start.x) * fraction, y: start.y + (end.y - start.y) * fraction});
        }
      }
      x.push(null);
      y.push(null);
      z.push(null);
    }
  }
  return {type: 'scatter3d', mode: 'lines', x, y, z, connectgaps: false,
    line: {color: '#1d6ca0', width: 5}, hoverinfo: 'skip', name: t('atlas-terrain-river')};
}

export async function renderTerrain(node, {elevation, bounds, geometries, rivers, palette}, isCurrent) {
  const context = element('canvas').getContext('webgl');
  if (!context) throw new Error('WebGL is unavailable');
  context.getExtension('WEBGL_lose_context')?.loseContext();
  const plotly = await loadPlotly();
  if (!isCurrent()) return null;
  const mesh = terrainMesh(elevation, bounds, geometries);
  if (!mesh) return null;
  const min = Math.floor(mesh.minZ / 10) * 10;
  const max = Math.max(min + 10, Math.ceil(mesh.maxZ / 10) * 10);

  const terrain = {
    type: 'mesh3d', x: mesh.x, y: mesh.y, z: mesh.z, i: mesh.i, j: mesh.j, k: mesh.k,
    intensity: mesh.z, intensitymode: 'vertex', cmin: geometries.length ? min : 0, cmax: geometries.length ? max : 6500,
    colorscale: palette.map(([height, rgb]) => [height / 6500, `rgb(${rgb.join(',')})`]),
    colorbar: {title: {text: 'm'}, thickness: 12, len: .72, x: .985},
    showscale: true, name: 'Copernicus GLO-90',
    lighting: {ambient: .72, diffuse: .85, roughness: .9, specular: .05},
    lightposition: {x: -1500, y: -2200, z: 3300},
    hovertemplate: `%{z:,d} m EGM2008<extra></extra>`,
  };
  const horizontal = Math.max(mesh.width, mesh.height);
  const targetScale = .12 * horizontal * 1000 / (max - min);
  const exaggeration = [1, 3, 8, 20, 50, 80].reduce((best, scale) =>
    Math.abs(Math.log(scale / targetScale)) < Math.abs(Math.log(best / targetScale)) ? scale : best);
  const aspect = scale => ({x: mesh.width / horizontal, y: mesh.height / horizontal,
    z: (max - min) / 1000 / horizontal * scale});
  const horizontalAxis = title => ({title: {text: t(title), font: {size: 11}}, showticklabels: false,
    showbackground: false, showgrid: false, zeroline: false, showspikes: false});
  const layout = {
    paper_bgcolor: '#f8fafc', margin: {l: 0, r: 42, t: 0, b: 0}, autosize: true, showlegend: false,
    font: {family: 'Inter, system-ui, sans-serif', color: '#253247', size: 11},
    scene: {aspectmode: 'manual', aspectratio: aspect(exaggeration), camera: cameraHome(), dragmode: 'orbit',
      xaxis: {...horizontalAxis('atlas-terrain-east'), range: [-mesh.width / 2, mesh.width / 2]},
      yaxis: {...horizontalAxis('atlas-terrain-north'), range: [-mesh.height / 2, mesh.height / 2]},
      zaxis: {range: [min, max], visible: false},
    },
  };

  const river = riverTrace(rivers, mesh);
  try {
    await plotly.newPlot(node, [terrain, river], layout,
      {displaylogo: false, displayModeBar: false, responsive: true, scrollZoom: false});
    if (!node.querySelector('canvas')) throw new Error('WebGL could not draw the 3D terrain');
  } catch (error) {
    plotly.purge(node);
    throw error;
  }
  let camera = cameraHome();
  node.on('plotly_relayout', update => {
    if (update['scene.camera']) camera = update['scene.camera'];
  });
  function moveCamera(next) {
    camera = next;
    return plotly.relayout(node, {'scene.camera': next});
  }
  function keydown(event) {
    if (event.target !== node) return;
    const {x, y, z} = camera.eye;
    const radius = Math.hypot(x, y), angle = Math.atan2(y, x);
    const heading = {ArrowLeft: -.14, ArrowRight: .14}[event.key] || 0;
    const tilt = {ArrowUp: .14, ArrowDown: -.14}[event.key] || 0;
    const zoom = {'+': .86, '=': .86, '-': 1.16, '−': 1.16}[event.key] || 1;
    if (!heading && !tilt && zoom === 1) return;
    event.preventDefault();
    const boundedZoom = Math.min(3.4, Math.max(.35, radius * zoom)) / Math.max(.001, radius);
    moveCamera({...camera, eye: {
      x: radius * boundedZoom * Math.cos(angle + heading),
      y: radius * boundedZoom * Math.sin(angle + heading),
      z: Math.min(3.2, Math.max(.1, z * boundedZoom + tilt)),
    }});
  }
  node.addEventListener('keydown', keydown);
  const resize = new ResizeObserver(() => {
    if (node.clientWidth && node.clientHeight) plotly.Plots.resize(node).catch(() => {});
  });
  resize.observe(node);
  return {
    spacingKm: mesh.step / 1000,
    riverVisible: river.z.some(Number.isFinite),
    exaggeration,
    setScale: scale => plotly.relayout(node, {'scene.aspectratio': aspect(scale)}),
    reset: () => moveCamera(cameraHome()),
    setLanguage: () => plotly.relayout(node, {
      'scene.xaxis.title.text': t('atlas-terrain-east'), 'scene.yaxis.title.text': t('atlas-terrain-north'),
    }),
    dispose() {
      resize.disconnect();
      node.removeEventListener('keydown', keydown);
      plotly.purge(node);
    },
  };
}
