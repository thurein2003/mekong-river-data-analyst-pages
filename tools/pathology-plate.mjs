// Lateral contour and fin insertions traced by hand from Huy et al. (2022),
// figure 2 (35), https://doi.org/10.32508/stdjns.v6i2.1121 (CC BY 4.0).
// This reference plate depicts anatomy. It does not reconstruct any case fish.
export function drawPlate(canvas) {
  canvas.width = 1920;
  canvas.height = 625;
  const ctx = canvas.getContext('2d');
  ctx.scale(1.6, 1.6);
  ctx.translate(30, 32);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  let seed = 977;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function line(d, color, width = 1) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(new Path2D(d));
  }

  function shade(top, bottom, colors) {
    const gradient = ctx.createLinearGradient(0, top, 0, bottom);
    for (const [stop, color] of colors) gradient.addColorStop(stop, color);
    return gradient;
  }

  function strokePoints(x, y, ends, hue) {
    for (const [endX, endY] of ends) {
      const cX = x + (endX - x) * .48;
      const cY = y + (endY - y) * .33;
      line(`M${x} ${y} Q${cX} ${cY} ${endX} ${endY}`, hue, .7 + random() * .85);
    }
  }

  const body = new Path2D('M34 201 C55 176 101 155 137 146 C198 128 262 105 321 92 C366 83 414 92 452 105 C507 118 568 125 625 139 C654 144 685 151 715 162 C753 169 786 184 808 184 C831 181 851 174 872 163 L888 187 C870 196 840 213 810 215 C775 210 745 224 713 229 C656 237 593 229 541 233 C499 236 467 232 424 233 C376 234 335 236 302 236 C258 235 200 240 154 238 C108 242 65 228 45 217 C34 213 29 207 34 201 Z');
  const fins = [
    {path: 'M333 95 C366 70 425 30 472 12 C456 33 465 50 471 65 C482 80 482 102 494 118 C439 109 383 109 333 95 Z', y: [12, 122], root: [349, 99], rays: [[471, 15], [461, 30], [461, 42], [465, 55], [474, 68], [480, 83], [484, 99], [492, 114]]},
    {path: 'M619 140 C645 133 666 125 686 130 C699 134 708 151 718 163 C684 163 651 154 619 140 Z', y: [129, 166]},
    {path: 'M805 186 C851 181 898 144 938 119 C976 94 1025 74 1080 80 C1048 83 1014 96 997 115 C977 139 979 159 959 184 C939 199 940 218 959 237 C985 257 994 290 1035 296 C989 309 936 284 889 255 C857 236 833 224 805 214 Z', y: [73, 305], root: [821, 199], rays: [[1066, 81], [1033, 88], [1008, 102], [992, 119], [982, 138], [973, 158], [959, 182], [947, 195], [947, 217], [960, 237], [975, 253], [988, 270], [1001, 284], [1029, 296], [998, 296], [967, 289], [939, 278], [907, 263]]},
    {path: 'M416 230 C454 224 495 225 515 239 C526 249 524 261 532 269 C487 274 438 259 416 230 Z', y: [225, 277], root: [430, 231], rays: [[511, 236], [520, 246], [525, 257], [529, 267], [507, 268], [480, 263], [459, 254], [442, 244]]},
    {path: 'M562 230 C608 221 664 215 734 219 C724 230 723 247 721 260 C711 280 702 286 684 285 C641 281 593 251 562 230 Z', y: [215, 289], root: [603, 231], rays: [[726, 222], [722, 235], [720, 248], [715, 264], [705, 278], [690, 284], [671, 280], [648, 272], [627, 260]]},
  ];

  function renderFin({path, y, root, rays}) {
    const region = new Path2D(path);
    ctx.fillStyle = shade(...y, [[0, '#e5ce8f'], [.46, '#a77b3d'], [.74, '#c9a664'], [1, '#eadbb0']]);
    ctx.fill(region);
    ctx.save();
    ctx.clip(region);
    if (rays) {
      strokePoints(...root, rays, '#60492d87');
      strokePoints(root[0] + 1.5, root[1] - 1.5, rays, '#fcf1ca80');
    }
    for (let i = 0; i < 12500; i++) {
      const x = 25 + random() * 1070;
      const a = y[0] + random() * (y[1] - y[0]);
      const blotch = Math.cos((x - a * .26) / 14) * Math.sin((x + a) / 21);
      ctx.fillStyle = blotch > .23 ? '#60412558' : '#f8e7aa75';
      ctx.fillRect(x, a, .55 + random() * 2.2, .35 + random() * 1.12);
    }
    ctx.restore();
    line(path, '#5d4d36a0', 1.1);
  }

  for (const fin of fins) renderFin(fin);
  ctx.fillStyle = shade(85, 241, [[0, '#61583f'], [.27, '#86734b'], [.55, '#aa8c59'], [.8, '#cdbb95'], [1, '#e7dcc3']]);
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  const saddles = [
    'M-6 165 Q103 137 201 128 Q241 145 192 207 Q121 248 43 226 Z',
    'M226 106 Q364 67 472 91 Q501 133 452 182 Q423 204 391 165 Q343 126 287 159 Z',
    'M613 108 Q662 136 725 141 Q745 169 711 193 Q684 215 645 189 Z',
    'M750 167 Q789 177 827 176 Q853 177 871 163 L879 201 Q836 235 787 216 Z',
  ];
  ctx.fillStyle = '#4239255c';
  for (const d of saddles) ctx.fill(new Path2D(d));
  for (let i = 0; i < 37000; i++) {
    const x = 23 + random() * 879;
    const y = 80 + random() * 166;
    const pigment = Math.cos(x / 14 + Math.sin(y / 11)) * Math.sin(y / 7) + Math.cos((x - y) / 31) * .55;
    const alpha = Math.max(.07, .34 - (y - 120) / 650 + pigment * .16);
    ctx.fillStyle = pigment > -.1 ? `rgba(56,41,23,${alpha})` : '#fff0c168';
    ctx.beginPath();
    ctx.ellipse(x, y, .22 + random() * 1.42, .22 + random() * .7, -.23, 0, Math.PI * 2);
    ctx.fill();
  }
  line('M196 178 C287 163 351 173 436 177 C532 179 636 193 802 198', '#d2b3828f', .9);
  line('M178 156 C187 166 198 172 203 189 C207 208 198 222 187 227', '#4e3e2c9c', 1.6);
  line('M181 158 C191 176 189 196 182 212', '#d5c1987a', 1.1);
  line('M53 214 C79 220 103 219 123 216', '#4c3e2e', 1.9);
  line('M67 225 C96 235 136 234 163 225', '#f3e4cbd4', 2.5);
  ctx.restore();
  ctx.strokeStyle = '#483d2e';
  ctx.lineWidth = 1.18;
  ctx.stroke(body);
  renderFin({path: 'M214 201 C242 190 276 194 302 201 C320 205 327 212 332 224 C292 225 236 223 214 210 Z', y: [192, 228], root: [219, 204], rays: [[263, 195], [283, 198], [301, 201], [315, 207], [325, 214], [330, 222], [302, 221], [276, 220], [249, 216]]});
  line('M71 222 C93 248 108 246 144 258 C180 267 199 272 222 269', '#5d4b31', 2.3);
  line('M72 223 C89 245 111 249 144 259 C176 267 203 272 222 269', '#c3a26a', .8);
  line('M58 220 C72 237 88 237 104 243', '#8e724c', 1.2);
  line('M49 211 C55 218 60 221 68 224', '#54442e', 1.3);
  const eye = ctx.createRadialGradient(139, 155, .5, 141, 157, 7.4);
  eye.addColorStop(0, '#100b06');
  eye.addColorStop(.49, '#302318');
  eye.addColorStop(.65, '#b09a64');
  eye.addColorStop(.95, '#e3cca0');
  eye.addColorStop(1, '#615038');
  ctx.fillStyle = eye;
  ctx.beginPath();
  ctx.ellipse(141, 157, 8, 6.1, -.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff6d7';
  ctx.fillRect(137.6, 153.4, 1.9, 1.4);
}
