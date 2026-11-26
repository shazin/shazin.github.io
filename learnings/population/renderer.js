'use strict';

// ---------------------------------------------------------------------------
// Model: one stock (population), one inflow (births), one outflow (deaths).
//   births/yr = population × birth rate   → reinforcing loop (R)
//   deaths/yr = population × death rate   → balancing loop (B)
// ---------------------------------------------------------------------------

const START_YEAR = 2026;
const START_POP = 8.2e9;
const MAX_POP = 1e15;          // stop before numbers stop meaning anything
const SAMPLE_YEARS = 0.25;     // chart resolution in simulated years
const MAX_SAMPLES = 1600;      // history is thinned by half beyond this
const SECONDS_PER_YEAR = 31557600;

const PRESETS = {
  today:         { birth: 17.0, death: 7.7 },
  boom:          { birth: 34.0, death: 13.0 },
  preindustrial: { birth: 38.0, death: 36.5 },
  balanced:      { birth: 10.0, death: 10.0 },
  aging:         { birth: 8.5,  death: 12.0 },
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const clamp01 = (v) => clamp(v, 0, 1);
const smooth = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };

const sim = {
  year: START_YEAR,
  pop: START_POP,
  birthRate: PRESETS.today.birth,   // per 1,000 people per year
  deathRate: PRESETS.today.death,
  speed: 2,                         // simulated years per real second
  running: true,
  ended: null,                      // 'extinct' | 'runaway'
  born: 0,
  died: 0,
  history: [],
  sinceSample: 0,
};

const birthsPerYear = () => sim.pop * sim.birthRate / 1000;
const deathsPerYear = () => sim.pop * sim.deathRate / 1000;

function sample() {
  return { year: sim.year, pop: sim.pop, births: birthsPerYear(), deaths: deathsPerYear() };
}

function resetSim() {
  sim.year = START_YEAR;
  sim.pop = START_POP;
  sim.born = 0;
  sim.died = 0;
  sim.ended = null;
  sim.sinceSample = 0;
  sim.history = [sample()];
}

function advance(dtYears) {
  // With constant rates between frames the stock follows an exact exponential.
  const r = (sim.birthRate - sim.deathRate) / 1000;
  const p0 = sim.pop;
  let p1 = p0 * Math.exp(r * dtYears);
  const personYears = Math.abs(r) < 1e-12 ? p0 * dtYears : (p1 - p0) / r;
  sim.born += personYears * sim.birthRate / 1000;
  sim.died += personYears * sim.deathRate / 1000;
  sim.year += dtYears;

  if (p1 < 1) { p1 = 0; sim.ended = 'extinct'; sim.running = false; }
  if (p1 > MAX_POP) { p1 = MAX_POP; sim.ended = 'runaway'; sim.running = false; }
  sim.pop = p1;

  sim.sinceSample += dtYears;
  if (sim.sinceSample >= SAMPLE_YEARS || sim.ended) {
    sim.sinceSample = 0;
    sim.history.push(sample());
    if (sim.history.length > MAX_SAMPLES) sim.history = sim.history.filter((_, i) => i % 2 === 0 || i === sim.history.length - 1);
  }
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

function compact(n, digits = 2) {
  const a = Math.abs(n);
  if (a >= 1e12) return (n / 1e12).toFixed(a >= 1e14 ? 0 : digits) + 'T';
  if (a >= 1e9) return (n / 1e9).toFixed(digits) + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (a >= 1e3) return (n / 1e3).toFixed(1) + 'K';
  return Math.round(n).toString();
}

function inWords(n) {
  const units = [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
  for (const [v, w] of units) if (n >= v) return `${(n / v).toFixed(2)} ${w} people`;
  const k = Math.round(n);
  return k === 1 ? '1 person' : `${k} people`;
}

function perMoment(perYear, noun) {
  const perSec = perYear / SECONDS_PER_YEAR;
  if (perYear <= 0) return `No ${noun} at all`;
  if (perSec >= 0.1) return `≈ ${perSec >= 100 ? compact(perSec) : perSec.toFixed(1)} ${noun} every second`;
  const perDay = perSec * 86400;
  if (perDay >= 1) return `≈ ${perDay.toFixed(perDay >= 10 ? 0 : 1)} ${noun} every day`;
  return `≈ ${perYear.toFixed(perYear >= 10 ? 0 : 1)} ${noun} every year`;
}

// ---------------------------------------------------------------------------
// Procedural Earth textures (equirectangular), built once at startup.
// ---------------------------------------------------------------------------

// Coarse continent outlines as [lon, lat].
const LAND = [
  // North America
  [[-168,66],[-162,70],[-156,71.5],[-140,70],[-128,70],[-115,68.5],[-100,68],[-95,72],[-85,70],[-82,66],[-88,64],[-94,59],[-92,57],[-82,55],[-79,52],[-77,56],[-78,59],[-72,61],[-65,60],[-61,56],[-56,52],[-60,47],[-66,45],[-70,42],[-74,40],[-76,35],[-81,31],[-80,26],[-82,27],[-84,30],[-90,30],[-97,28],[-97,22],[-94,18],[-90,21],[-87,21],[-88,16],[-84,15],[-83,10],[-79,9],[-78,7],[-81,8],[-86,12],[-92,15],[-96,16],[-105,20],[-106,23],[-110,23],[-112,29],[-115,30],[-117,32],[-121,35],[-124,40],[-124,46],[-124,49],[-128,51],[-133,55],[-138,59],[-146,61],[-152,59],[-158,57],[-164,55],[-158,58],[-162,60],[-165,62],[-165,65]],
  // Canadian Arctic islands
  [[-125,72],[-110,76],[-95,74.5],[-80,73],[-65,78],[-62,82],[-90,82],[-115,79]],
  [[-80,63.5],[-65,62],[-62,67],[-72,71],[-80,73],[-86,70]],
  // Greenland
  [[-73,78],[-60,82],[-30,83.5],[-18,80],[-20,72],[-24,69],[-34,66],[-42,60],[-48,61],[-53,66],[-55,71],[-60,76],[-70,77]],
  // Iceland
  [[-24,65.5],[-18,66.5],[-14,65.5],[-15,64],[-20,63.3],[-23,64]],
  // South America
  [[-80,9],[-77,8],[-72,12],[-63,11],[-60,8],[-52,5],[-50,0],[-44,-2],[-35,-5],[-35,-9],[-39,-15],[-41,-22],[-48,-26],[-53,-34],[-58,-35],[-57,-38],[-62,-39],[-65,-42],[-67,-46],[-69,-51],[-68,-55],[-72,-54],[-75,-50],[-74,-44],[-73,-37],[-71,-30],[-70,-18],[-76,-14],[-80,-6],[-81,-3],[-80,1],[-78,4],[-78,7]],
  // Eurasia
  [[-10,36],[-9,43],[-2,43.5],[-1.5,46],[-4.5,48.5],[2,51],[5,53],[8,54],[8,57],[10.5,59],[5,59.5],[5,62],[14,67],[20,70],[28,71],[40,68],[44,68],[55,68],[60,70],[70,73],[80,73],[90,76],[105,78],[115,74],[130,72],[140,72],[160,70],[170,70],[180,68],[180,65],[178,63],[170,60],[163,58],[160,53],[157,51],[156,57],[163,62],[155,60],[142,59],[136,55],[140,48],[135,43],[130,42],[128,39],[129,35],[126,34.5],[125,38],[125,40],[121,39],[122,37],[119,35],[121,31],[122,28],[119,25],[114,22],[110,21],[108,22],[106,19],[108,15],[109,12],[105,9],[103,10],[100,13],[100,8],[104,1.5],[101,3],[98,8],[98,16],[94,17],[92,22],[88,22],[86,20],[80,15],[80,10],[77,8],[73,17],[73,21],[70,22],[67,25],[62,25],[57,26],[56,27],[52,28],[48,30],[50,26],[52,24],[56,24],[57,23],[59,22],[55,17],[52,16],[45,13],[43,13],[39,21],[35,28],[34.5,31],[35,33],[36,36],[30,36],[27,37],[26,40],[29,41],[23,40],[24,38],[22,37],[21,39],[19,42],[14,45],[12,44],[16,41],[16,38],[15,40],[11,42],[9,44],[3,43],[3,42],[0,39],[-1,37],[-5,36],[-6,37],[-9,37]],
  // Great Britain, Ireland
  [[-5.5,50],[1.5,51],[1.7,53],[-2,56],[-3,58.7],[-6,58.5],[-5,55],[-3,54],[-5,52]],
  [[-10,51.6],[-6,52],[-5.8,55],[-9,55]],
  // Africa
  [[-17,21],[-17,15],[-12,8],[-8,4.5],[-2,5],[5,6],[9,4],[9,-1],[13,-6],[12,-13],[14,-22],[16,-29],[18,-34.5],[22,-34],[27,-33],[32,-29],[35,-24],[35,-20],[40,-15],[40,-10],[39,-5],[42,-1],[48,5],[51,11],[44,11],[43,13],[39,18],[37,22],[35,28],[33,31],[30,31],[25,32],[20,31],[20,32.5],[15,32],[11,34],[10,37],[3,37],[-2,35],[-6,36],[-10,31],[-13,28],[-16,24]],
  // Madagascar
  [[44,-25],[47,-25.5],[50,-15],[49,-12],[44,-16]],
  // Australia, Tasmania
  [[114,-22],[114.5,-34],[118,-35],[124,-33],[131,-31.5],[135,-35],[138,-35],[140,-38],[146,-39],[150,-37],[153,-32],[153,-25],[146,-19],[142,-10.5],[141,-13],[136,-12],[136,-16],[131,-11.5],[126,-14],[122,-18]],
  [[145,-40.7],[148.3,-41],[147.5,-43.5],[145.5,-43]],
  // Japan
  [[130,31],[132,34],[135,34],[140,35],[142,40],[141.5,45.5],[145.5,44],[140,42],[139,38],[136,36.5],[132,35.5]],
  // Maritime Southeast Asia
  [[95,5.5],[98,4],[104,-2],[106,-6],[102,-4.5],[96,2]],
  [[109,1.5],[110,-3],[116,-4],[119,1],[117,7],[113,3]],
  [[105,-6],[114,-7],[114.5,-8.5],[106,-7.5]],
  [[119,-2],[121,1.5],[125,1.5],[121,-1],[122,-5],[120,-5.5]],
  [[131,-1],[138,-2],[147,-6],[150,-10.5],[143,-9],[138,-8],[134,-4]],
  [[120,18.5],[122,18.5],[124,12],[126,7],[122,7],[120,12]],
  // New Zealand, Sri Lanka, Sakhalin
  [[172,-34.5],[178,-38],[175,-41.5],[171,-44],[167,-46.5],[170,-46],[174,-41]],
  [[80,6],[81.8,7],[80,9.8]],
  [[142,46],[143.5,49],[143,54],[142,51]],
];

function antarctica() {
  const pts = [[-180, -90]];
  for (let lon = -180; lon <= 180; lon += 6) {
    let lat = -71 + 2.8 * Math.sin(lon / 23) + 1.6 * Math.cos(lon / 9);
    if (lon > -72 && lon < -54) lat = Math.max(lat, -63 - Math.abs(lon + 62) * 0.35); // Antarctic Peninsula
    if (lon > -180 && lon < -150) lat -= 6;  // Ross Sea
    if (lon > -60 && lon < -30) lat -= 5;    // Weddell Sea
    pts.push([lon, lat]);
  }
  pts.push([180, -90]);
  return pts;
}
LAND.push(antarctica());

// Rough centres of the world's deserts: [lon, lat, spreadLon, spreadLat, strength].
const DESERTS = [
  [10, 23, 24, 7, 1], [46, 23, 10, 7, 1], [60, 30, 10, 5, 0.75], [133, -25, 12, 7, 0.95],
  [104, 43, 14, 5, 0.8], [83, 39, 8, 3.5, 0.9], [21, -24, 6, 5, 0.6], [-111, 31, 7, 5, 0.6],
  [-69, -24, 3, 9, 0.65], [-68, -42, 4, 6, 0.45],
];
// Where people cluster, for night lights: [lon, lat, spread, strength].
const HOTSPOTS = [
  [78, 24, 9, 1], [114, 32, 9, 1], [10, 49, 11, 0.85], [-80, 38, 8, 0.65], [-120, 37, 4, 0.4],
  [138, 36, 3, 0.8], [127, 37, 2, 0.6], [7, 8, 5, 0.55], [31, 29, 2.5, 0.5], [-46, -22, 5, 0.55],
  [-99, 20, 5, 0.5], [110, -7, 3, 0.6], [90, 23.5, 3, 0.8], [36, 1, 5, 0.3], [30, 50, 8, 0.4],
  [-74, 5, 5, 0.3], [-58, -34, 3, 0.35], [121, 14, 3, 0.45], [67, 30, 5, 0.4], [51, 34, 5, 0.35],
];

const TEX_W = 1024, TEX_H = 512;
const CL_W = 512, CL_H = 256;
const TEX = new Uint8ClampedArray(TEX_W * TEX_H * 3);
const OCEAN = new Uint8Array(TEX_W * TEX_H);
const CLOUDS = new Float32Array(CL_W * CL_H);
const LIGHTS = new Float32Array(TEX_W * TEX_H);
let lightCandidates = [];
let litCount = -1;

function hash2(x, y, s) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// Value noise that wraps horizontally every `period` cells, so the globe has no seam.
function vnoise(x, y, s, period) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % period) + period) % period, x1 = (x0 + 1) % period;
  const a = hash2(x0, yi, s), b = hash2(x1, yi, s), c = hash2(x0, yi + 1, s), d = hash2(x1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(u, v, seed, period, octaves) {
  let sum = 0, amp = 0.5, norm = 0, f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(u * period * f, v * period * f, seed + i * 17, period * f);
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const BIOME = {
  rain: [28, 84, 42], savanna: [124, 130, 68], desert: [212, 180, 124], temperate: [62, 104, 52],
  boreal: [38, 70, 50], tundra: [120, 118, 100], ice: [234, 240, 247],
};

function desertWeight(lon, lat) {
  let w = 0;
  for (const [x, y, sx, sy, k] of DESERTS) {
    const dx = (lon - x) / sx, dy = (lat - y) / sy;
    w = Math.max(w, k * Math.exp(-(dx * dx + dy * dy)));
  }
  return w;
}

function landColor(lon, lat, n1, n2) {
  const a = Math.abs(lat);
  let c;
  if (a < 10) c = mix3(BIOME.rain, BIOME.savanna, clamp01(n1 * 1.4 - 0.55));
  else if (a < 22) c = mix3(BIOME.rain, BIOME.savanna, smooth((a - 10) / 12));
  else if (a < 38) c = mix3(BIOME.savanna, BIOME.temperate, smooth((a - 22) / 16));
  else if (a < 55) c = mix3(BIOME.temperate, BIOME.boreal, smooth((a - 38) / 17));
  else if (a < 70) c = mix3(BIOME.boreal, BIOME.tundra, smooth((a - 55) / 15));
  else c = mix3(BIOME.tundra, BIOME.ice, smooth((a - 70) / 9));
  c = mix3(c, BIOME.desert, clamp01(desertWeight(lon, lat) * 1.4 * (0.7 + 0.6 * n1)));
  const greenland = lat > 59.5 && lon > -75 && lon < -12 && !(lat < 67.5 && lon > -25.5);
  if (lat < -60 || greenland) c = mix3(BIOME.ice, [200, 212, 228], n2 * 0.5);
  const k = 0.8 + 0.4 * n2;
  return [c[0] * k, c[1] * k, c[2] * k];
}

function buildTextures() {
  const mask = document.createElement('canvas');
  mask.width = TEX_W;
  mask.height = TEX_H;
  const m = mask.getContext('2d');
  m.fillStyle = '#000';
  m.fillRect(0, 0, TEX_W, TEX_H);
  m.fillStyle = '#fff';
  for (const poly of LAND) {
    m.beginPath();
    poly.forEach(([lon, lat], i) => {
      const x = (lon + 180) / 360 * TEX_W, y = (90 - lat) / 180 * TEX_H;
      if (i) m.lineTo(x, y); else m.moveTo(x, y);
    });
    m.closePath();
    m.fill();
  }
  const blurred = (px) => {
    const c = document.createElement('canvas');
    c.width = TEX_W;
    c.height = TEX_H;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.filter = `blur(${px}px)`;
    x.drawImage(mask, 0, 0);
    return x.getImageData(0, 0, TEX_W, TEX_H).data;
  };
  const near = blurred(2);
  const wide = blurred(12);

  const land = [];
  for (let y = 0; y < TEX_H; y++) {
    const v = (y + 0.5) / TEX_H;
    const lat = 90 - v * 180;
    const alat = Math.abs(lat);
    for (let x = 0; x < TEX_W; x++) {
      const u = (x + 0.5) / TEX_W;
      const lon = u * 360 - 180;
      const i = y * TEX_W + x;
      const coast = fbm(u, v, 7, 24, 4);
      const isLand = near[i * 4] / 255 + (coast - 0.5) * 0.55 > 0.5;
      const n2 = fbm(u, v, 11, 48, 4);
      let c;
      if (isLand) {
        c = landColor(lon, lat, fbm(u, v, 3, 6, 4), n2);
        land.push(i);
      } else {
        const sh = wide[i * 4] / 255;
        c = sh < 0.3 ? mix3([4, 20, 54], [9, 46, 96], sh / 0.3) : mix3([9, 46, 96], [24, 100, 142], smooth((sh - 0.3) / 0.45));
        if (alat > 55) c = mix3(c, [26, 54, 80], smooth((alat - 55) / 30) * 0.7);
        const k = 0.9 + 0.2 * coast;
        c = [c[0] * k, c[1] * k, c[2] * k];
        if (alat > 74) c = mix3(c, [214, 226, 238], smooth((alat - 74) / 9) * (0.55 + 0.45 * n2));
        OCEAN[i] = 1;
      }
      TEX[i * 3] = c[0];
      TEX[i * 3 + 1] = c[1];
      TEX[i * 3 + 2] = c[2];
    }
  }

  for (let y = 0; y < CL_H; y++) {
    const v = (y + 0.5) / CL_H;
    const lat = 90 - v * 180;
    const band = 0.4 + 0.6 * Math.max(Math.exp(-((lat / 10) ** 2)), Math.exp(-(((Math.abs(lat) - 55) / 14) ** 2)));
    for (let x = 0; x < CL_W; x++) {
      const u = (x + 0.5) / CL_W;
      const warp = fbm(u, v, 41, 4, 3) - 0.5;
      const n = fbm(u + warp * 0.08, v + warp * 0.05, 21, 6, 6);
      CLOUDS[y * CL_W + x] = smooth((n + 0.1 * band - 0.585) / 0.14) * 0.85;
    }
  }

  // City-light candidates: land pixels, lit first where people cluster.
  let seed = 1;
  const rand = () => hash2(seed++, 7, 99);
  const candidates = [];
  let guard = 0;
  while (candidates.length < 9000 && guard++ < 400000) {
    const i = land[(rand() * land.length) | 0];
    const x = i % TEX_W, y = (i / TEX_W) | 0;
    const lon = (x + 0.5) / TEX_W * 360 - 180, lat = 90 - (y + 0.5) / TEX_H * 180;
    if (lat < -58 || (lat > 60 && lon > -75 && lon < -12)) continue;
    let density = 0;
    for (const [hx, hy, s, k] of HOTSPOTS) {
      const dx = (lon - hx) / s, dy = (lat - hy) / s;
      density += k * Math.exp(-(dx * dx + dy * dy));
    }
    if (rand() > 0.05 + density) continue;
    candidates.push({ i, b: 0.35 + 0.65 * rand(), priority: rand() / (0.12 + density) });
  }
  candidates.sort((a, b) => a.priority - b.priority);
  lightCandidates = candidates;
}

// How much of the night side is lit: none at 100 million, all of it at 100 billion.
const lightFraction = (pop) => pop <= 0 ? 0 : clamp01(Math.log10(pop / 1e8) / 3);

function updateLights() {
  const target = Math.round(lightCandidates.length * lightFraction(sim.pop));
  if (Math.abs(target - litCount) < 15 && !(target === 0 && litCount !== 0)) return;
  litCount = target;
  LIGHTS.fill(0);
  for (let k = 0; k < target; k++) {
    const { i, b } = lightCandidates[k];
    const x = i % TEX_W;
    LIGHTS[i] += b;
    const side = b * 0.28;
    LIGHTS[i - x + ((x + 1) % TEX_W)] += side;
    LIGHTS[i - x + ((x + TEX_W - 1) % TEX_W)] += side;
    if (i >= TEX_W) LIGHTS[i - TEX_W] += side;
    if (i + TEX_W < LIGHTS.length) LIGHTS[i + TEX_W] += side;
  }
  for (let i = 0; i < LIGHTS.length; i++) if (LIGHTS[i] > 1) LIGHTS[i] = 1;
}

// ---------------------------------------------------------------------------
// Globe: an orthographic, per-pixel-lit sphere. Everything that depends only on
// the pixel (latitude, longitude, lighting) is precomputed; each frame only
// shifts longitude to spin the planet.
// ---------------------------------------------------------------------------

const TILT = 23.4 * Math.PI / 180;
const NOD = 16 * Math.PI / 180;   // lean the north pole toward the viewer
const SUN = (() => { const v = [-0.62, 0.34, 0.71]; const l = Math.hypot(...v); return v.map((c) => c / l); })();
const HALF = (() => { const v = [SUN[0], SUN[1], SUN[2] + 1]; const l = Math.hypot(...v); return v.map((c) => c / l); })();

const globe = { canvas: document.createElement('canvas'), ctx: null, img: null, radius: 0, scale: 1, count: 0 };
globe.ctx = globe.canvas.getContext('2d');

function buildGlobe(radiusCss, scale) {
  const rp = radiusCss * scale;
  const size = 2 * Math.ceil(rp) + 4;
  const c = size / 2;
  globe.canvas.width = globe.canvas.height = size;
  globe.img = globe.ctx.createImageData(size, size);
  globe.radius = radiusCss;
  globe.scale = scale;

  const cap = Math.ceil(Math.PI * (rp + 2) * (rp + 2));
  const pix = new Int32Array(cap), row = new Int32Array(cap), crow = new Int32Array(cap);
  const u0 = new Float32Array(cap), diff = new Float32Array(cap), spec = new Float32Array(cap);
  const rim = new Float32Array(cap), alpha = new Uint8Array(cap);
  const cT = Math.cos(TILT), sT = Math.sin(TILT), cN = Math.cos(NOD), sN = Math.sin(NOD);
  let n = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - c, dy = y + 0.5 - c;
      const dist = Math.hypot(dx, dy);
      if (dist > rp + 1) continue;
      let nx = dx / rp, ny = -dy / rp;
      const s = nx * nx + ny * ny;
      if (s > 1) { const k = 1 / Math.sqrt(s); nx *= k; ny *= k; }
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      // View space → Earth-fixed space.
      const x1 = nx * cT - ny * sT;
      const y1 = nx * sT + ny * cT;
      const y2 = y1 * cN + nz * sN;
      const z2 = -y1 * sN + nz * cN;
      const lat = Math.asin(clamp(y2, -1, 1));
      const lon = Math.atan2(x1, z2);
      const v = clamp((Math.PI / 2 - lat) / Math.PI, 0, 0.9999);
      pix[n] = (y * size + x) * 4;
      row[n] = ((v * TEX_H) | 0) * TEX_W;
      crow[n] = ((v * CL_H) | 0) * CL_W;
      u0[n] = lon / (2 * Math.PI) + 0.5;
      diff[n] = nx * SUN[0] + ny * SUN[1] + nz * SUN[2];
      spec[n] = Math.pow(Math.max(0, nx * HALF[0] + ny * HALF[1] + nz * HALF[2]), 40);
      rim[n] = Math.pow(1 - nz, 2.6) * 0.95;
      alpha[n] = clamp(rp - dist + 0.5, 0, 1) * 255;
      n++;
    }
  }
  Object.assign(globe, { pix, row, crow, u0, diff, spec, rim, alpha, count: n });
}

function renderGlobe(spin, cloudSpin) {
  const data = globe.img.data;
  const { pix, row, crow, u0, diff, spec, rim, alpha, count } = globe;
  for (let k = 0; k < count; k++) {
    let u = u0[k] + spin; u -= Math.floor(u);
    let cu = u0[k] + cloudSpin; cu -= Math.floor(cu);
    const ti = row[k] + ((u * TEX_W) | 0);
    const cloud = CLOUDS[crow[k] + ((cu * CL_W) | 0)];
    const d = diff[k];
    const lit = d > 0 ? d : 0;
    let day = (d + 0.12) / 0.34; day = day < 0 ? 0 : day > 1 ? 1 : day * day * (3 - 2 * day);

    const t3 = ti * 3;
    const shade = 0.03 + 1.12 * lit;
    let r = TEX[t3] * shade, g = TEX[t3 + 1] * shade, b = TEX[t3 + 2] * shade;
    if (OCEAN[ti]) { const s = spec[k] * (1 - cloud) * 120; r += s * 0.85; g += s * 0.93; b += s; }

    const cs = 252 * (0.025 + 1.05 * lit);
    r += (cs - r) * cloud; g += (cs - g) * cloud; b += (cs * 1.03 - b) * cloud;

    const city = LIGHTS[ti] * (1 - day) * (1 - 0.8 * cloud);
    if (city > 0) { r += 255 * city; g += 186 * city; b += 100 * city; }

    const at = rim[k] * (0.1 + 0.9 * day);
    r += 70 * at; g += 150 * at; b += 255 * at;

    const p = pix[k];
    data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = alpha[k];
  }
  globe.ctx.putImageData(globe.img, 0, 0);
}

// ---------------------------------------------------------------------------
// Starfield backdrop
// ---------------------------------------------------------------------------

const sky = { canvas: document.getElementById('sky'), ctx: null, base: document.createElement('canvas'), twinkles: [], W: 0, H: 0 };
sky.ctx = sky.canvas.getContext('2d');

function buildSky() {
  const dpr = window.devicePixelRatio || 1;
  const W = window.innerWidth, H = window.innerHeight;
  sky.W = W; sky.H = H;
  for (const c of [sky.canvas, sky.base]) { c.width = W * dpr; c.height = H * dpr; }
  const g = sky.base.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#050a1a');
  bg.addColorStop(1, '#02040a');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const nebula = (x, y, r, color) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
  };
  nebula(W * 0.18, H * 0.2, W * 0.45, 'rgba(120, 70, 200, 0.16)');
  nebula(W * 0.85, H * 0.75, W * 0.5, 'rgba(30, 110, 200, 0.14)');
  nebula(W * 0.5, H * 0.4, W * 0.35, 'rgba(40, 120, 220, 0.10)');
  nebula(W * 0.9, H * 0.12, W * 0.25, 'rgba(230, 100, 140, 0.07)');

  let s = 3;
  const rnd = () => hash2(s++, 3, 5);
  const count = Math.round(W * H / 1800);
  for (let i = 0; i < count; i++) {
    const x = rnd() * W, y = rnd() * H, big = rnd();
    const r = big > 0.985 ? 1.4 : big > 0.9 ? 0.9 : 0.55;
    const hue = rnd();
    g.fillStyle = hue > 0.85 ? 'rgba(255,214,170,' : hue > 0.7 ? 'rgba(170,200,255,' : 'rgba(255,255,255,';
    g.fillStyle += (0.25 + rnd() * 0.6).toFixed(2) + ')';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  sky.twinkles = Array.from({ length: 60 }, () => ({ x: rnd() * W, y: rnd() * H, phase: rnd() * 6.28, speed: 0.6 + rnd() * 1.8, r: 0.8 + rnd() * 0.9 }));
}

function drawSky(t) {
  const dpr = window.devicePixelRatio || 1;
  const g = sky.ctx;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(sky.base, 0, 0);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const s of sky.twinkles) {
    const a = 0.5 + 0.5 * Math.sin(t * s.speed + s.phase);
    g.globalAlpha = a * a * 0.9;
    g.drawImage(sprites.star, s.x - s.r * 4, s.y - s.r * 4, s.r * 8, s.r * 8);
  }
  g.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// Scene: stock (Earth), flows (pipes with valves), feedback loops.
// ---------------------------------------------------------------------------

const WARM = '#ffb45e', WARM2 = '#ff7a8a', COOL = '#b69cff', COOL2 = '#6f8cff', EARTH = '#62c8ff';
const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif';

function makeSprite(inner, outer, size = 32) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.18, inner);
  grad.addColorStop(0.45, outer);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}
const sprites = {
  birth: makeSprite('rgba(255,190,110,1)', 'rgba(255,120,130,0.35)'),
  death: makeSprite('rgba(190,165,255,1)', 'rgba(110,140,255,0.3)'),
  star: makeSprite('rgba(220,235,255,0.9)', 'rgba(150,180,255,0.15)'),
};

const scene = {
  wrap: document.getElementById('scene-wrap'),
  canvas: document.getElementById('scene'),
  ctx: null,
  W: 0, H: 0,
  births: [], deaths: [],
  birthAcc: 0, deathAcc: 0,
  spin: 0.111,          // start with Africa, Europe and Asia facing us
  rPhase: 0, bPhase: 0,
  flash: 0,
};
scene.ctx = scene.canvas.getContext('2d');

function layoutScene() {
  const dpr = window.devicePixelRatio || 1;
  const rect = scene.wrap.getBoundingClientRect();
  const W = Math.max(200, rect.width), H = Math.max(200, rect.height);
  scene.canvas.width = Math.round(W * dpr);
  scene.canvas.height = Math.round(H * dpr);
  scene.W = W; scene.H = H;
  const R = Math.max(60, Math.min(H * 0.3, W * 0.2));
  const cx = W / 2, cy = H * 0.45;
  const srcX = Math.max(34, cx - R - Math.max(170, W * 0.3));
  Object.assign(scene, {
    dpr, R, cx, cy,
    srcX, sinkX: W - srcX,
    inStart: srcX + 30, inEnd: cx - R - 3,
    outStart: cx + R + 3, outEnd: W - srcX - 30,
  });
  scene.bValveX = (scene.inStart + scene.inEnd) / 2 - 6;
  scene.dValveX = (scene.outStart + scene.outEnd) / 2 + 6;
  buildGlobe(R, Math.min(dpr, 2));
}

function spawnParticles(list, rate, dt, key) {
  if (!sim.running) return;
  scene[key] += rate * dt;
  while (scene[key] >= 1) {
    scene[key] -= 1;
    list.push({ t: Math.random() * 0.02, speed: 0.36 + Math.random() * 0.14, off: (Math.random() - 0.5) * 7, wob: Math.random() * 6.28, size: 5 + Math.random() * 5 });
  }
}

function particleRate(flowPerYear) {
  return flowPerYear <= 0 ? 0 : clamp(3 + flowPerYear / 2.6e6, 0, 110);
}

function drawCloud(g, x, y, label) {
  const bumps = [[-13, 3, 10], [0, -4, 13], [13, 2, 10], [4, 7, 9], [-6, 8, 8]];
  g.save();
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(190, 205, 255, 0.4)';
  for (const [dx, dy, r] of bumps) { g.beginPath(); g.arc(x + dx, y + dy, r, 0, Math.PI * 2); g.stroke(); }
  g.fillStyle = '#0d1530';
  for (const [dx, dy, r] of bumps) { g.beginPath(); g.arc(x + dx, y + dy, r, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = 'rgba(190, 205, 255, 0.06)';
  for (const [dx, dy, r] of bumps) { g.beginPath(); g.arc(x + dx, y + dy, r, 0, Math.PI * 2); g.fill(); }
  g.font = `600 9.5px ${FONT}`;
  g.textAlign = 'center';
  g.fillStyle = 'rgba(160, 175, 215, 0.6)';
  g.fillText(label, x, y + 32);
  g.restore();
}

function drawPipe(g, x0, x1, y, c1, c2, strength) {
  g.save();
  const grad = g.createLinearGradient(x0, 0, x1, 0);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  g.lineCap = 'round';
  g.globalAlpha = 0.1 + 0.12 * strength;
  g.strokeStyle = grad;
  g.lineWidth = 18;
  g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
  g.globalAlpha = 0.55;
  g.lineWidth = 1.3;
  for (const off of [-9, 9]) { g.beginPath(); g.moveTo(x0, y + off); g.lineTo(x1, y + off); g.stroke(); }
  g.restore();
}

function drawArrowhead(g, x, y, angle, size, color) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(-size, -size * 0.6);
  g.lineTo(-size * 0.75, 0);
  g.lineTo(-size, size * 0.6);
  g.closePath();
  g.fill();
  g.restore();
}

function drawValve(g, x, y, c1, c2, label, value, strength) {
  g.save();
  const glow = g.createRadialGradient(x, y, 0, x, y, 40);
  glow.addColorStop(0, c1 + '55');
  glow.addColorStop(1, c1 + '00');
  g.globalAlpha = 0.4 + 0.6 * strength;
  g.fillStyle = glow;
  g.fillRect(x - 40, y - 40, 80, 80);
  g.globalAlpha = 1;
  const grad = g.createLinearGradient(x - 12, y - 12, x + 12, y + 12);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  g.fillStyle = grad;
  g.strokeStyle = 'rgba(255,255,255,0.75)';
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(x - 12, y - 12); g.lineTo(x, y); g.lineTo(x - 12, y + 12); g.closePath();
  g.moveTo(x + 12, y - 12); g.lineTo(x, y); g.lineTo(x + 12, y + 12); g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = '#fff';
  g.beginPath(); g.arc(x, y, 3.2, 0, Math.PI * 2); g.fill();

  g.textAlign = 'center';
  g.font = `700 10px ${FONT}`;
  g.fillStyle = c1;
  g.fillText(label.toUpperCase().split('').join(String.fromCharCode(8202)), x, y + 32);
  g.font = `600 13px ${FONT}`;
  g.fillStyle = '#e9eeff';
  g.fillText(value, x, y + 48);
  g.restore();
}

function cubicPoint(p0, p1, p2, p3, t) {
  const m = 1 - t;
  return [
    m * m * m * p0[0] + 3 * m * m * t * p1[0] + 3 * m * t * t * p2[0] + t * t * t * p3[0],
    m * m * m * p0[1] + 3 * m * m * t * p1[1] + 3 * m * t * t * p2[1] + t * t * t * p3[1],
  ];
}

function drawLink(g, p0, p1, p2, p3, color, t, strength, sign, side) {
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = color;
  g.globalAlpha = 0.35;
  g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(...p0); g.bezierCurveTo(...p1, ...p2, ...p3); g.stroke();
  g.globalAlpha = 0.5 + 0.5 * strength;
  g.setLineDash([2, 9]);
  g.lineDashOffset = -t * (14 + 40 * strength);
  g.lineWidth = 2.4;
  g.beginPath(); g.moveTo(...p0); g.bezierCurveTo(...p1, ...p2, ...p3); g.stroke();
  g.setLineDash([]);
  g.globalAlpha = 1;
  const a = cubicPoint(p0, p1, p2, p3, 0.97);
  drawArrowhead(g, p3[0], p3[1], Math.atan2(p3[1] - a[1], p3[0] - a[0]), 10, color);
  const s = cubicPoint(p0, p1, p2, p3, 0.86);
  drawSign(g, s[0] + 15 * side, s[1] - 4, sign, color);
  g.restore();
}

function drawSign(g, x, y, sign, color) {
  g.save();
  g.fillStyle = 'rgba(8, 12, 28, 0.85)';
  g.strokeStyle = color;
  g.lineWidth = 1;
  g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = sign === '+' ? color : '#fda4af';
  g.font = `700 12px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(sign, x, y + 0.5);
  g.restore();
}

function drawLoopSymbol(g, x, y, letter, name, c1, c2, phase, dir, strength, dominant) {
  g.save();
  const r = 22;
  if (dominant) {
    const glow = g.createRadialGradient(x, y, r * 0.6, x, y, r * 2.6);
    glow.addColorStop(0, c1 + '40');
    glow.addColorStop(1, c1 + '00');
    g.fillStyle = glow;
    g.beginPath(); g.arc(x, y, r * 2.6, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = 'rgba(8, 12, 28, 0.75)';
  g.beginPath(); g.arc(x, y, r + 7, 0, Math.PI * 2); g.fill();

  const start = phase, end = phase + dir * Math.PI * 1.55;
  const grad = g.createLinearGradient(x - r, y - r, x + r, y + r);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  g.strokeStyle = grad;
  g.lineWidth = 2.6;
  g.lineCap = 'round';
  g.globalAlpha = 0.45 + 0.55 * strength;
  g.beginPath(); g.arc(x, y, r, start, end, dir < 0); g.stroke();
  const ex = x + r * Math.cos(end), ey = y + r * Math.sin(end);
  const tangent = end + dir * Math.PI / 2;
  drawArrowhead(g, ex + Math.cos(tangent) * 3, ey + Math.sin(tangent) * 3, tangent, 9, c1);
  g.globalAlpha = 1;

  g.fillStyle = c1;
  g.font = `800 18px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(letter, x, y + 1);
  g.font = `600 9.5px ${FONT}`;
  g.fillStyle = dominant ? '#e9eeff' : 'rgba(160, 175, 215, 0.75)';
  g.textBaseline = 'alphabetic';
  g.fillText(name, x, y + r + 20);
  g.restore();
}

function drawConverter(g, x, y, tx, ty, label, value, color) {
  g.save();
  g.strokeStyle = color;
  g.globalAlpha = 0.45;
  g.lineWidth = 1.3;
  g.beginPath(); g.moveTo(x, y - 24); g.lineTo(tx, ty + 8); g.stroke();
  g.globalAlpha = 0.8;
  drawArrowhead(g, tx, ty, Math.atan2(ty - y, tx - x), 8, color);
  g.globalAlpha = 1;
  g.fillStyle = 'rgba(8, 12, 28, 0.85)';
  g.lineWidth = 1.4;
  g.beginPath(); g.arc(x, y, 23, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = '#e9eeff';
  g.font = `700 10.5px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(value, x, y + 0.5);
  g.textBaseline = 'alphabetic';
  g.font = `600 9.5px ${FONT}`;
  g.fillStyle = 'rgba(160, 175, 215, 0.8)';
  g.fillText(label, x, y + 38);
  g.restore();
}

function drawParticles(g, list, x0, x1, y, sprite, dt, fadeIn, fadeOut) {
  const len = x1 - x0;
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.t += dt * p.speed * (sim.running ? 1 : 0.6);
    if (p.t >= 1) { list.splice(i, 1); if (list === scene.births) scene.flash = Math.min(1, scene.flash + 0.08); continue; }
    const x = x0 + len * p.t;
    const yy = y + p.off * 0.7 + Math.sin(p.t * 9 + p.wob) * 1.6;
    const a = Math.min(fadeIn ? p.t / 0.12 : 1, fadeOut ? (1 - p.t) / 0.15 : 1, 1);
    g.globalAlpha = clamp01(a);
    g.drawImage(sprite, x - p.size, yy - p.size, p.size * 2, p.size * 2);
  }
  g.globalAlpha = 1;
}

function drawScene(dt, t) {
  const g = scene.ctx;
  const { W, H, R, cx, cy, dpr } = scene;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);

  const b = birthsPerYear(), d = deathsPerYear();
  const total = b + d;
  const rShare = total > 0 ? b / total : 0.5, bShare = total > 0 ? d / total : 0.5;
  const net = sim.birthRate - sim.deathRate;
  const rDominant = sim.pop > 0 && net > 0.05, bDominant = sim.pop > 0 && net < -0.05;

  // Flows: pipes, then particles that disappear behind Earth / into the sink.
  drawPipe(g, scene.inStart, scene.inEnd + R * 0.3, cy, WARM2, WARM, rShare);
  drawPipe(g, scene.outStart - R * 0.3, scene.outEnd, cy, COOL, COOL2, bShare);
  spawnParticles(scene.births, particleRate(b), dt, 'birthAcc');
  spawnParticles(scene.deaths, particleRate(d), dt, 'deathAcc');
  drawParticles(g, scene.births, scene.inStart, cx - R * 0.55, cy, sprites.birth, dt, true, false);
  drawParticles(g, scene.deaths, cx + R * 0.55, scene.outEnd, cy, sprites.death, dt, false, true);
  drawArrowhead(g, scene.outEnd + 12, cy, 0, 13, COOL);
  drawCloud(g, scene.srcX, cy, 'SOURCE');
  drawCloud(g, scene.sinkX, cy, 'SINK');

  // Atmosphere halo and the globe itself.
  const halo = g.createRadialGradient(cx - R * 0.08, cy - R * 0.05, R * 0.9, cx, cy, R * 1.32);
  halo.addColorStop(0, 'rgba(90, 170, 255, 0.5)');
  halo.addColorStop(0.35, 'rgba(70, 140, 255, 0.16)');
  halo.addColorStop(1, 'rgba(40, 90, 255, 0)');
  g.fillStyle = halo;
  g.beginPath(); g.arc(cx, cy, R * 1.35, 0, Math.PI * 2); g.fill();

  scene.spin -= dt / 110;
  renderGlobe(scene.spin, scene.spin * 1.18 + t * 0.0015);
  const gs = globe.canvas.width / globe.scale;
  g.drawImage(globe.canvas, cx - gs / 2, cy - gs / 2, gs, gs);

  // A warm pulse on the rim where births arrive.
  scene.flash = Math.max(0, scene.flash - dt * 1.6);
  if (scene.flash > 0.01) {
    const fx = cx - R * 0.98;
    const flash = g.createRadialGradient(fx, cy, 0, fx, cy, R * 0.45);
    flash.addColorStop(0, `rgba(255, 190, 120, ${0.35 * scene.flash})`);
    flash.addColorStop(1, 'rgba(255, 190, 120, 0)');
    g.fillStyle = flash;
    g.beginPath(); g.arc(fx, cy, R * 0.45, 0, Math.PI * 2); g.fill();
  }
  drawArrowhead(g, scene.inEnd, cy, 0, 13, WARM);
  drawSign(g, scene.inEnd - 22, cy + 24, '+', WARM);
  drawSign(g, scene.outStart + 22, cy + 24, '−', COOL);

  // Information links: the stock drives each flow.
  const ang = Math.PI * 1.2;
  const lp0 = [cx + Math.cos(ang) * R * 1.05, cy + Math.sin(ang) * R * 1.05];
  const lp3 = [scene.bValveX, cy - 17];
  drawLink(g, lp0, [lp0[0] - R * 0.15, cy - R * 1.3], [scene.bValveX - R * 0.3, cy - R * 1.05], lp3, WARM, t, rShare, '+', -1);
  const rp0 = [cx - Math.cos(ang) * R * 1.05, lp0[1]];
  const rp3 = [scene.dValveX, cy - 17];
  drawLink(g, rp0, [rp0[0] + R * 0.15, cy - R * 1.3], [scene.dValveX + R * 0.3, cy - R * 1.05], rp3, COOL, t, bShare, '+', 1);

  drawValve(g, scene.bValveX, cy, WARM, WARM2, 'Births', `${compact(b)} / yr`, rShare);
  drawValve(g, scene.dValveX, cy, COOL, COOL2, 'Deaths', `${compact(d)} / yr`, bShare);

  const convY = cy + Math.max(92, R * 0.78);
  drawConverter(g, scene.bValveX, convY, scene.bValveX, cy + 58, 'BIRTH RATE', `${sim.birthRate.toFixed(1)}‰`, WARM);
  drawConverter(g, scene.dValveX, convY, scene.dValveX, cy + 58, 'DEATH RATE', `${sim.deathRate.toFixed(1)}‰`, COOL);

  // Loop symbols spin faster the more of the total flow their loop carries.
  if (sim.running) {
    scene.rPhase -= dt * (0.4 + 3 * rShare);
    scene.bPhase += dt * (0.4 + 3 * bShare);
  }
  const loopY = cy - R * 0.56;
  drawLoopSymbol(g, scene.bValveX + (lp0[0] - scene.bValveX) * 0.55, loopY, 'R', 'REINFORCING', WARM, WARM2, scene.rPhase, -1, rShare, rDominant);
  drawLoopSymbol(g, scene.dValveX + (rp0[0] - scene.dValveX) * 0.55, loopY, 'B', 'BALANCING', COOL, COOL2, scene.bPhase, 1, bShare, bDominant);
}

// ---------------------------------------------------------------------------
// Chart
// ---------------------------------------------------------------------------

const chart = { canvas: document.getElementById('chart'), ctx: null, W: 0, H: 0, hoverX: null };
chart.ctx = chart.canvas.getContext('2d');

function layoutChart() {
  const dpr = window.devicePixelRatio || 1;
  const rect = chart.canvas.getBoundingClientRect();
  chart.W = rect.width;
  chart.H = rect.height;
  chart.dpr = dpr;
  chart.canvas.width = Math.round(rect.width * dpr);
  chart.canvas.height = Math.round(rect.height * dpr);
}

function niceScale(max, ticks = 4) {
  if (!(max > 0)) max = 1;
  const raw = max / ticks;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / mag;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
  return { step, max: Math.ceil(max / step - 1e-9) * step };
}

function drawChart() {
  const g = chart.ctx;
  const { W, H, dpr } = chart;
  if (!W || !H) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);

  const pts = sim.history.slice();
  const now = sample();
  if (!pts.length || now.year > pts[pts.length - 1].year) pts.push(now);
  const pad = { l: 58, r: 60, t: 12, b: 24 };
  const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
  const x0 = pts[0].year, x1 = Math.max(x0 + 30, now.year);
  let maxP = 0, maxF = 0;
  for (const s of pts) { maxP = Math.max(maxP, s.pop); maxF = Math.max(maxF, s.births, s.deaths); }
  const sp = niceScale(maxP * 1.05), sf = niceScale(maxF * 1.05);
  const X = (yr) => pad.l + (yr - x0) / (x1 - x0) * pw;
  const YP = (v) => pad.t + ph - v / sp.max * ph;
  const YF = (v) => pad.t + ph - v / sf.max * ph;

  g.font = `11px ${FONT}`;
  g.lineWidth = 1;
  const lines = Math.round(sp.max / sp.step);
  for (let i = 0; i <= lines; i++) {
    const y = pad.t + ph - i / lines * ph;
    g.strokeStyle = i === 0 ? 'rgba(150,175,255,0.22)' : 'rgba(150,175,255,0.07)';
    g.beginPath(); g.moveTo(pad.l, Math.round(y) + 0.5); g.lineTo(W - pad.r, Math.round(y) + 0.5); g.stroke();
    g.fillStyle = 'rgba(143,155,189,0.9)';
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    g.fillText(compact(sp.step * i, 1), pad.l - 10, y);
    g.textAlign = 'left';
    g.fillStyle = 'rgba(143,155,189,0.6)';
    g.fillText(compact(sf.max * i / lines, 1), W - pad.r + 10, y);
  }
  const xs = niceScale(x1 - x0, 6).step;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillStyle = 'rgba(143,155,189,0.9)';
  for (let yr = Math.ceil(x0 / xs) * xs; yr <= x1 + 1e-6; yr += xs) {
    g.fillText(String(Math.round(yr)), X(yr), H - 6);
  }

  const path = (key, Y) => {
    g.beginPath();
    pts.forEach((s, i) => { const x = X(s.year), y = Y(s[key]); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
  };

  path('pop', YP);
  g.lineTo(X(now.year), pad.t + ph);
  g.lineTo(X(x0), pad.t + ph);
  g.closePath();
  const area = g.createLinearGradient(0, pad.t, 0, pad.t + ph);
  area.addColorStop(0, 'rgba(98,200,255,0.28)');
  area.addColorStop(1, 'rgba(98,200,255,0)');
  g.fillStyle = area;
  g.fill();

  g.lineJoin = 'round';
  g.lineWidth = 1.5;
  g.strokeStyle = 'rgba(255,180,94,0.85)';
  path('births', YF); g.stroke();
  g.strokeStyle = 'rgba(182,156,255,0.85)';
  path('deaths', YF); g.stroke();
  g.lineWidth = 2.4;
  g.strokeStyle = EARTH;
  g.shadowColor = 'rgba(98,200,255,0.6)';
  g.shadowBlur = 10;
  path('pop', YP); g.stroke();
  g.shadowBlur = 0;

  const hx = X(now.year), hy = YP(now.pop);
  g.fillStyle = 'rgba(98,200,255,0.25)';
  g.beginPath(); g.arc(hx, hy, 7, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff';
  g.beginPath(); g.arc(hx, hy, 3, 0, Math.PI * 2); g.fill();

  if (chart.hoverX != null && chart.hoverX >= pad.l && chart.hoverX <= W - pad.r) {
    const yr = x0 + (chart.hoverX - pad.l) / pw * (x1 - x0);
    if (yr <= now.year) {
      let lo = 0, hi = pts.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (pts[mid].year < yr) lo = mid; else hi = mid; }
      const s = Math.abs(pts[lo].year - yr) < Math.abs(pts[hi].year - yr) ? pts[lo] : pts[hi];
      const sx = X(s.year);
      g.strokeStyle = 'rgba(233,238,255,0.25)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(sx, pad.t); g.lineTo(sx, pad.t + ph); g.stroke();
      for (const [v, Y, c] of [[s.pop, YP, EARTH], [s.births, YF, WARM], [s.deaths, YF, COOL]]) {
        g.fillStyle = c;
        g.beginPath(); g.arc(sx, Y(v), 3.5, 0, Math.PI * 2); g.fill();
      }
      const rows = [
        [String(Math.floor(s.year)), '#e9eeff', true],
        [`Population  ${compact(s.pop)}`, EARTH],
        [`Births  ${compact(s.births)} / yr`, WARM],
        [`Deaths  ${compact(s.deaths)} / yr`, COOL],
      ];
      const bw = 160, bh = 16 * rows.length + 12;
      const bx = sx + 12 + bw > W - pad.r ? sx - 12 - bw : sx + 12;
      const by = pad.t + 4;
      g.fillStyle = 'rgba(10, 16, 34, 0.92)';
      g.strokeStyle = 'rgba(150,175,255,0.25)';
      g.beginPath(); g.roundRect(bx, by, bw, bh, 8); g.fill(); g.stroke();
      g.textAlign = 'left';
      rows.forEach(([text, c, bold], i) => {
        g.font = `${bold ? 700 : 500} 11.5px ${FONT}`;
        g.fillStyle = c;
        g.fillText(text, bx + 10, by + 19 + i * 16);
      });
    }
  }
}

chart.canvas.addEventListener('mousemove', (e) => { chart.hoverX = e.offsetX; });
chart.canvas.addEventListener('mouseleave', () => { chart.hoverX = null; });

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);
const ui = {
  year: $('stat-year'), growth: $('stat-growth'), doubleLabel: $('stat-double-label'), double: $('stat-double'),
  born: $('stat-born'), died: $('stat-died'),
  birthsValue: $('births-value'), birthsSub: $('births-sub'), deathsValue: $('deaths-value'), deathsSub: $('deaths-sub'),
  birthRate: $('birth-rate'), birthRateOut: $('birth-rate-out'), deathRate: $('death-rate'), deathRateOut: $('death-rate-out'),
  rBar: $('r-bar'), rShare: $('r-share'), bBar: $('b-bar'), bShare: $('b-share'),
  pop: $('pop'), popWords: $('pop-words'), status: $('status'), statusText: $('status-text'),
  play: $('play'), playLabel: $('play-label'), reset: $('reset'), speed: $('speed'), speedOut: $('speed-out'),
  presets: document.querySelectorAll('#presets .chip'),
};

function setText(el, text) { if (el.textContent !== text) el.textContent = text; }
function setFill(input) {
  const pct = (input.value - input.min) / (input.max - input.min) * 100;
  input.style.setProperty('--fill', `${pct}%`);
}

const speedFromSlider = (v) => 0.1 * Math.pow(500, v / 100);   // 0.1 … 50 years per second
const sliderFromSpeed = (s) => Math.log(s / 0.1) / Math.log(500) * 100;

function syncControls() {
  ui.birthRate.value = sim.birthRate;
  ui.deathRate.value = sim.deathRate;
  setFill(ui.birthRate);
  setFill(ui.deathRate);
  setText(ui.birthRateOut, `${sim.birthRate.toFixed(1)} ‰`);
  setText(ui.deathRateOut, `${sim.deathRate.toFixed(1)} ‰`);
  for (const chip of ui.presets) {
    const p = PRESETS[chip.dataset.preset];
    chip.classList.toggle('active', Math.abs(p.birth - sim.birthRate) < 0.05 && Math.abs(p.death - sim.deathRate) < 0.05);
  }
}

function syncSpeed() {
  setFill(ui.speed);
  setText(ui.speedOut, `${sim.speed < 10 ? sim.speed.toFixed(1) : Math.round(sim.speed)} yrs / sec`);
}

function syncPlay() {
  ui.play.classList.toggle('paused', !sim.running);
  setText(ui.playLabel, sim.running ? 'Pause' : sim.ended ? 'Restart' : 'Play');
}

function updateReadouts() {
  const b = birthsPerYear(), d = deathsPerYear();
  const r = (sim.birthRate - sim.deathRate) / 1000;

  setText(ui.year, String(Math.floor(sim.year)));
  setText(ui.growth, `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r * 100).toFixed(2)}%`);
  ui.growth.classList.toggle('up', r > 0.00005);
  ui.growth.classList.toggle('down', r < -0.00005);
  if (Math.abs(r) < 0.00005 || sim.pop === 0) {
    setText(ui.doubleLabel, 'Doubling time');
    setText(ui.double, '—');
  } else {
    setText(ui.doubleLabel, r > 0 ? 'Doubling time' : 'Halving time');
    const yrs = Math.LN2 / Math.abs(r);
    setText(ui.double, yrs >= 10000 ? '> 10,000 yrs' : `${yrs < 100 ? yrs.toFixed(1) : Math.round(yrs).toLocaleString('en-US')} yrs`);
  }
  setText(ui.born, compact(sim.born));
  setText(ui.died, compact(sim.died));

  setText(ui.birthsValue, compact(b));
  setText(ui.deathsValue, compact(d));
  setText(ui.birthsSub, perMoment(b, 'babies born'));
  setText(ui.deathsSub, perMoment(d, 'people die'));

  const total = b + d;
  const rs = total > 0 ? b / total : 0, bs = total > 0 ? d / total : 0;
  ui.rBar.style.width = `${rs * 100}%`;
  ui.bBar.style.width = `${bs * 100}%`;
  setText(ui.rShare, `${Math.round(rs * 100)}%`);
  setText(ui.bShare, `${Math.round(bs * 100)}%`);

  setText(ui.pop, sim.pop >= 1e15 ? compact(sim.pop) : Math.round(sim.pop).toLocaleString('en-US'));
  setText(ui.popWords, sim.pop > 0 ? inWords(sim.pop) : 'No one left');

  let cls = '', text;
  if (sim.ended === 'extinct') { cls = 'down'; text = 'Extinct · the balancing loop drained the stock'; }
  else if (sim.ended === 'runaway') { cls = 'over'; text = 'Runaway · the reinforcing loop exploded the stock'; }
  else if (Math.abs(sim.birthRate - sim.deathRate) < 0.05) { cls = 'flat'; text = 'Equilibrium · the loops cancel out'; }
  else if (r > 0) text = 'Growing · reinforcing loop dominates';
  else { cls = 'down'; text = 'Shrinking · balancing loop dominates'; }
  ui.status.className = `pill ${cls}`.trim();
  setText(ui.statusText, text);
}

ui.birthRate.addEventListener('input', () => { sim.birthRate = Number(ui.birthRate.value); syncControls(); });
ui.deathRate.addEventListener('input', () => { sim.deathRate = Number(ui.deathRate.value); syncControls(); });
ui.speed.addEventListener('input', () => { sim.speed = speedFromSlider(Number(ui.speed.value)); syncSpeed(); });

function togglePlay() {
  if (sim.ended) { resetSim(); sim.running = true; }
  else sim.running = !sim.running;
  syncPlay();
}
ui.play.addEventListener('click', togglePlay);
ui.reset.addEventListener('click', () => { resetSim(); sim.running = true; syncPlay(); });

for (const chip of ui.presets) {
  chip.addEventListener('click', () => {
    const p = PRESETS[chip.dataset.preset];
    sim.birthRate = p.birth;
    sim.deathRate = p.death;
    syncControls();
  });
}

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLButtonElement) return;
  if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  else if (e.key === 'r' || e.key === 'R') { resetSim(); sim.running = true; syncPlay(); }
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

function relayout() {
  buildSky();
  layoutScene();
  layoutChart();
}

buildTextures();
resetSim();
relayout();
ui.speed.value = sliderFromSpeed(sim.speed);
syncControls();
syncSpeed();
syncPlay();

let resizeQueued = false;
new ResizeObserver(() => {
  if (resizeQueued) return;
  resizeQueued = true;
  requestAnimationFrame(() => { resizeQueued = false; relayout(); });
}).observe(document.body);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const t = now / 1000;
  if (sim.running) {
    advance(dt * sim.speed);
    if (!sim.running) syncPlay();
  }
  updateLights();
  updateReadouts();
  drawSky(t);
  drawScene(dt, t);
  drawChart();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
