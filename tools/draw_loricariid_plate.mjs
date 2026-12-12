// Original comparative drawing. External anatomy reference: Sharma et al. (2025), Fig. 1,
// https://doi.org/10.1371/journal.pone.0333933.g001 (CC BY 4.0); fin rays: USGS NAS.
export function drawLoricariidPlate(canvas) {
  canvas.width = 1560;
  canvas.height = 650;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  let seed = 6120149;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function gradient(y1, y2, stops) {
    const fill = ctx.createLinearGradient(0, y1, 0, y2);
    for (const [fraction, color] of stops) fill.addColorStop(fraction, color);
    return fill;
  }
  function stroke(path, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(new Path2D(path));
  }
  function fin(outline, root, tips, gradientBounds) {
    const path = new Path2D(outline);
    ctx.fillStyle = gradient(...gradientBounds, [[0, '#c4b398'], [.44, '#7b6e5b'], [1, '#a89578']]);
    ctx.fill(path);
    ctx.save();
    ctx.clip(path);
    for (const [index, tip] of tips.entries()) {
      const [a, b] = root[index] || root[0];
      const c = (a + tip[0]) / 2;
      const d = (b + tip[1]) / 2 - 4;
      stroke(`M${a} ${b} Q${c} ${d} ${tip.join(' ')}`, '#403a32', index ? 1.05 : 2.9);
      ctx.lineWidth = .55;
      ctx.strokeStyle = '#e8d6ae99';
      ctx.stroke(new Path2D(`M${a + 1.5} ${b} Q${c + 1.5} ${d} ${tip[0] + 2} ${tip[1]}`));
    }
    for (let i = 0; i < 15500; i++) {
      const x = 50 + random() * 705, y = 22 + random() * 245;
      const cloudy = Math.sin((x * .73 + y) / 11) * Math.cos(x / 15 - y / 18);
      if (cloudy > -.15) {
        ctx.fillStyle = cloudy > .4 ? '#4b352b74' : '#f1deaf75';
        ctx.fillRect(x, y, .35 + random() * 1.5, .36 + random() * 1.3);
      }
    }
    ctx.restore();
    stroke(outline, '#43382f', 1.05);
  }

  const sail = 'M249 122 C285 98 308 60 335 32 C383 32 430 45 457 55 C489 68 523 93 548 131 C463 131 339 120 249 122 Z';
  const roots = Array.from({length: 12}, (_, i) => [253 + 24 * i, 120 + .67 * i]);
  fin(sail, roots, [[335, 32], [354, 33], [373, 36], [393, 40], [412, 44], [430, 48], [449, 52], [466, 60], [484, 71], [504, 86], [521, 101], [538, 117]], [29, 136]);
  fin('M629 169 C663 163 688 130 732 112 C730 143 711 169 694 188 C711 208 725 234 724 261 C691 236 660 213 630 210 Z',
    [[642, 191]], [[731, 113], [729, 127], [723, 142], [714, 157], [705, 170], [694, 187], [705, 203], [714, 220], [720, 237], [724, 260], [702, 244]], [112, 264]);
  fin('M518 204 C537 204 550 213 560 236 C537 234 524 226 510 213 Z',
    [[520, 207]], [[536, 214], [549, 223], [558, 235], [542, 232]], [205, 237]);
  fin('M392 206 C416 199 449 212 483 238 C455 256 421 251 395 224 Z',
    [[404, 213]], [[431, 210], [450, 218], [466, 229], [481, 238], [464, 245], [443, 246], [419, 237]], [203, 251]);
  fin('M558 139 C570 111 581 104 595 105 L608 141 Z', [[559, 139]], [[594, 106], [601, 125]], [104, 142]);

  const contour = 'M48 168 C57 153 83 139 108 130 C134 120 162 109 190 107 C213 103 219 108 245 108 C282 106 322 111 356 117 C404 125 450 129 495 137 C535 146 580 149 621 164 C635 171 647 173 652 178 L651 204 C620 207 604 217 574 218 C542 218 508 218 478 220 C434 221 393 217 351 218 C315 218 291 224 251 221 C211 218 188 222 161 220 C118 216 86 213 59 196 C48 190 43 181 48 168 Z';
  const body = new Path2D(contour);
  ctx.fillStyle = gradient(105, 223, [[0, '#595145'], [.35, '#857362'], [.66, '#a28d70'], [1, '#c3b298']]);
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 19; col++) {
      const x = 182 + col * 27 + (row % 2) * 8;
      const taper = 1 - Math.max(0, x - 340) / 550;
      const y = 113 + 17 * row * taper + (x - 182) / 8.5;
      const w = 26 - (x > 480 ? (x - 480) / 26 : 0);
      const h = 17 * taper;
      const plate = `M${x} ${y} l${w} ${h * .17} l-2 ${h * .66} l-${w - 4} ${h * .24} l-2 -${h}Z`;
      ctx.fillStyle = row % 2 ? '#a48e7340' : '#baa58a44';
      ctx.fill(new Path2D(plate));
      stroke(plate, '#473a3178', .65);
      stroke(`M${x + 2} ${y + h / 2} Q${x + w * .6} ${y + h * .58} ${x + w - 2} ${y + h * .29}`, '#decca190', .8);
    }
  }
  for (let i = 0; i < 14500; i++) {
    const x = 44 + random() * 613, y = 105 + random() * 122;
    const spot = Math.sin(x / 5.7 + Math.sin(y / 8)) * Math.cos(y / 6.6 + Math.sin(x / 8.4));
    ctx.fillStyle = spot > .27 ? '#382f25aa' : '#e8d1a880';
    const size = .24 + random() * (spot > .27 ? 1.65 : .79);
    ctx.fillRect(x, y, size, size * .65);
  }
  stroke('M79 156 Q136 162 173 137 Q192 130 209 124', '#5f5044', 1.45);
  stroke('M65 190 Q111 194 154 182 Q173 166 165 147', '#493a2f', 1.8);
  stroke('M155 203 Q191 190 212 171 Q222 153 217 137', '#5f4c3a', 1.4);
  ctx.restore();
  stroke(contour, '#483a31', 1.5);

  fin('M228 180 C246 178 264 183 282 185 C304 196 349 215 380 232 C350 242 313 240 288 229 C264 216 242 199 228 180 Z',
    [[232, 182]], [[379, 232], [359, 234], [341, 235], [324, 236], [301, 231], [286, 225], [270, 216]], [179, 242]);
  stroke('M59 196 C80 197 102 201 120 203 C118 210 91 213 68 206', '#6b5844', 2.6);
  ctx.fillStyle = '#372b22';
  ctx.beginPath();
  ctx.ellipse(170, 133, 9, 7, -.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d3b081';
  ctx.lineWidth = 2.1;
  ctx.stroke();
  ctx.fillStyle = '#f5ead5';
  ctx.fillRect(166.7, 129.5, 2.4, 1.9);

  // Isolated ventral oral disc rather than a lateral hole in the head.
  const oral = new Path2D('M71 263 C69 241 90 221 113 219 C130 219 147 226 163 240 C179 259 165 285 144 296 C125 305 96 298 82 285 C74 278 69 269 71 263 Z');
  ctx.fillStyle = gradient(218, 304, [[0, '#b28c77'], [.49, '#d9b8a3'], [1, '#ab8777']]);
  ctx.fill(oral);
  ctx.strokeStyle = '#6e5249';
  ctx.lineWidth = 1.6;
  ctx.stroke(oral);
  ctx.save();
  ctx.clip(oral);
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = i % 2 ? '#8b634666' : '#f1d8beaa';
    ctx.beginPath();
    ctx.ellipse(74 + random() * 98, 220 + random() * 84, .2 + random() * 1.1, .5, random() * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  stroke('M86 254 Q116 236 152 250 Q123 268 94 259 Z', '#6e4d3f', 2.9);
  stroke('M80 268 Q118 273 163 259 M87 280 Q120 295 156 277', '#e8c5aa', 1.5);
  ctx.restore();
  ctx.strokeStyle = '#b9a89a';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(70, 205);
  ctx.lineTo(85, 229);
  ctx.stroke();
}
