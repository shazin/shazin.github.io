'use strict';

// ---------------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------------

const DEFAULT_CAPACITY = 200; // litres the tub holds before spilling
const MIN_CAPACITY = 50;
const MAX_CAPACITY = 500;
const MAX_SETTING = 10;      // valve positions: 0 = closed .. 10 = fully open
const MAX_FLOW = 10;         // litres/second a valve passes when fully open
const VALVE_SPEED = 8;       // steps/second a handle turns, so flow changes smoothly
const DEFAULT_DELAY = 0;     // seconds before a valve responds to a command
const MAX_DELAY = 10;
const HISTORY_SECONDS = 60;
const SAMPLE_EVERY = 0.2;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

class Valve {
  constructor() {
    this.setting = 0;   // where the user asked the valve to be
    this.target = 0;    // setting the valve is acting on, once the delay has passed
    this.position = 0;  // where the handle actually is (eases toward target)
    this.lastOpen = 5;  // setting restored by "Open"
    this.delay = DEFAULT_DELAY; // seconds between a command and the valve responding
    this.queue = [];    // commands waiting out the delay: { at, value }
    this.clock = 0;
  }
  get isOpen() { return this.setting > 0; }
  get rate() { return (this.position / MAX_SETTING) * MAX_FLOW; }
  get isPending() { return this.queue.length > 0; }
  get nextIn() { return this.queue.length ? this.queue[0].at - this.clock : 0; }
  set(value) {
    const v = clamp(Math.round(value), 0, MAX_SETTING);
    if (v === this.setting) return;
    this.setting = v;
    if (v > 0) this.lastOpen = v;
    // Commands take effect in the order given, even if the delay was shortened meanwhile.
    const prev = this.queue.length ? this.queue[this.queue.length - 1].at : 0;
    this.queue.push({ at: Math.max(this.clock + this.delay, prev), value: v });
  }
  open() { if (!this.isOpen) this.set(this.lastOpen); }
  close() { this.set(0); }
  increase() { this.set(this.setting + 1); }
  decrease() { this.set(this.setting - 1); }
  reset() {
    this.setting = this.target = this.position = 0;
    this.queue = [];
    this.clock = 0;
  }
  update(dt) {
    this.clock += dt;
    while (this.queue.length && this.queue[0].at <= this.clock) this.target = this.queue.shift().value;
    const diff = this.target - this.position;
    const step = VALVE_SPEED * dt;
    this.position = Math.abs(diff) <= step ? this.target : this.position + Math.sign(diff) * step;
  }
}

const tap = new Valve();
const drain = new Valve();

const state = {
  capacity: DEFAULT_CAPACITY,
  volume: 0,
  time: 0,
  inflow: 0,
  outflow: 0,
  overflow: 0,
  spilled: 0,
  paused: false,
  history: [],
  sinceSample: 0,
};

function resetState() {
  Object.assign(state, {
    volume: 0, time: 0, inflow: 0, outflow: 0, overflow: 0, spilled: 0,
    history: [{ t: 0, v: 0, i: 0, o: 0 }], sinceSample: 0,
  });
  tap.reset();
  drain.reset();
}

function step(dt) {
  tap.update(dt);
  drain.update(dt);

  // Stock accumulates inflow; the drain can only remove water that is there.
  let volume = state.volume + tap.rate * dt;
  const drained = Math.min(drain.rate * dt, volume);
  volume -= drained;
  let spill = 0;
  if (volume > state.capacity) {
    spill = volume - state.capacity;
    volume = state.capacity;
  }

  state.volume = volume;
  state.inflow = tap.rate;
  state.outflow = drained / dt;
  state.overflow = spill / dt;
  state.spilled += spill;
  state.time += dt;

  state.sinceSample += dt;
  if (state.sinceSample >= SAMPLE_EVERY) {
    state.sinceSample = 0;
    state.history.push({ t: state.time, v: state.volume, i: state.inflow, o: state.outflow });
    const cutoff = state.time - HISTORY_SECONDS - 1;
    while (state.history.length && state.history[0].t < cutoff) state.history.shift();
  }
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);

function bindValve(valve, prefix) {
  const act = (fn) => () => { fn(); syncControls(); };
  $(`${prefix}-open`).addEventListener('click', act(() => valve.open()));
  $(`${prefix}-close`).addEventListener('click', act(() => valve.close()));
  $(`${prefix}-increase`).addEventListener('click', act(() => valve.increase()));
  $(`${prefix}-decrease`).addEventListener('click', act(() => valve.decrease()));
  $(`${prefix}-slider`).addEventListener('input', (e) => { valve.set(Number(e.target.value)); syncControls(); });
  $(`${prefix}-delay`).addEventListener('input', (e) => {
    valve.delay = clamp(Number(e.target.value), 0, MAX_DELAY);
    syncControls();
  });
}

function syncValve(valve, prefix) {
  $(`${prefix}-slider`).value = valve.setting;
  $(`${prefix}-setting`).textContent = valve.setting;
  $(`${prefix}-delay`).value = valve.delay;
  $(`${prefix}-delay-value`).textContent = `${valve.delay} s`;
  $(`${prefix}-open`).disabled = valve.isOpen;
  $(`${prefix}-close`).disabled = !valve.isOpen;
  $(`${prefix}-increase`).disabled = valve.setting >= MAX_SETTING;
  $(`${prefix}-decrease`).disabled = valve.setting <= 0;
  const badge = $(`${prefix}-status`);
  badge.textContent = !valve.isOpen ? 'Closed' : valve.setting === MAX_SETTING ? 'Fully open' : 'Open';
  badge.classList.toggle('open', valve.isOpen);
}

function syncControls() {
  syncValve(tap, 'tap');
  syncValve(drain, 'drain');
  $('sim-pause').textContent = state.paused ? 'Resume' : 'Pause';
  $('sim-capacity').value = state.capacity;
  $('sim-capacity-value').textContent = `${state.capacity} L`;
  $('hint-capacity').textContent = `${state.capacity} L`;
}

bindValve(tap, 'tap');
bindValve(drain, 'drain');
// Lowering the limit below the current water level spills the excess on the next step.
$('sim-capacity').addEventListener('input', (e) => {
  state.capacity = clamp(Number(e.target.value), MIN_CAPACITY, MAX_CAPACITY);
  syncControls();
});
$('sim-pause').addEventListener('click', () => { state.paused = !state.paused; syncControls(); });
$('sim-reset').addEventListener('click', () => { resetState(); syncControls(); });

const fmt = (n) => n.toFixed(1);

// Flows are drawn and charted against a fully open valve.
const flowScale = () => MAX_FLOW;

function formatDuration(seconds) {
  if (seconds < 60) return `${Math.ceil(seconds)} s`;
  const m = Math.floor(seconds / 60);
  return `${m} m ${Math.ceil(seconds - m * 60)} s`;
}

// Spilling over the rim is an outflow too, so it counts against the net change.
const netFlow = () => state.inflow - state.outflow - state.overflow;

function describe() {
  const net = netFlow();
  if (state.overflow > 0.01) return { text: `Overflowing! Spilling ${fmt(state.overflow)} L/s`, warn: true };
  if (net > 0.01) return { text: `Filling · full in ${formatDuration((state.capacity - state.volume) / net)}` };
  if (net < -0.01) return { text: `Draining · empty in ${formatDuration(state.volume / -net)}` };
  if (state.volume < 0.01) {
    return { text: state.inflow > 0 ? 'Empty · drain takes water as fast as it arrives' : 'Empty' };
  }
  if (state.inflow > 0) return { text: 'Dynamic equilibrium · inflow equals outflow' };
  return { text: state.volume >= state.capacity ? 'Full' : 'Holding steady' };
}

function updateReadouts() {
  const net = netFlow();
  $('stat-volume').textContent = `${fmt(state.volume)} L`;
  $('stat-meter').style.width = `${(state.volume / state.capacity) * 100}%`;
  $('stat-inflow').textContent = `${fmt(state.inflow)} L/s`;
  $('stat-outflow').textContent = `${fmt(state.outflow)} L/s`;
  $('stat-net').textContent = `${net > 0.05 ? '+' : ''}${fmt(Math.abs(net) < 0.05 ? 0 : net)} L/s`;
  $('stat-spilled').textContent = `${fmt(state.spilled)} L`;
  $('tap-rate').textContent = `${fmt(tap.rate)} L/s`;
  $('drain-rate').textContent = drain.rate > 0 && state.outflow < drain.rate - 0.05
    ? `${fmt(state.outflow)} of ${fmt(drain.rate)} L/s`
    : `${fmt(state.outflow)} L/s`;

  for (const [valve, prefix] of [[tap, 'tap'], [drain, 'drain']]) {
    const el = $(`${prefix}-pending`);
    const text = valve.isPending
      ? `Responding in ${valve.nextIn.toFixed(1)} s · acting on ${valve.target}/10`
      : 'Valve has caught up with your setting';
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle('active', valve.isPending);
  }

  const { text, warn } = describe();
  const status = $('status');
  if (status.textContent !== text) status.textContent = text;
  status.classList.toggle('warn', !!warn);
}

// ---------------------------------------------------------------------------
// Scene drawing (logical 900 x 470 canvas)
// ---------------------------------------------------------------------------

const W = 900;
const H = 470;
const FLOOR = 432;
const TUB = { left: 170, right: 730, top: 200, bottom: 392 };
const TAP = { x: 250, handleY: 86, spoutY: 128, tipX: 318 };
const DRAIN = { x: 610, leverX: TUB.right - 12, leverY: TUB.top - 30 };

const sceneCanvas = $('scene');
const chartCanvas = $('chart');

function prepare(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return { ctx: canvas.getContext('2d'), w: rect.width, h: rect.height, dpr };
}

function tubInnerPath(ctx) {
  const { left, right, top, bottom } = TUB;
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(left + 18, bottom - 50);
  ctx.quadraticCurveTo(left + 28, bottom, left + 80, bottom);
  ctx.lineTo(right - 80, bottom);
  ctx.quadraticCurveTo(right - 28, bottom, right - 18, bottom - 50);
  ctx.lineTo(right, top);
  ctx.closePath();
}

function chromeGradient(ctx, x0, y0, x1, y1) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, '#8a98a4');
  g.addColorStop(0.35, '#f4f7fa');
  g.addColorStop(0.6, '#c3ccd4');
  g.addColorStop(1, '#6f7c88');
  return g;
}

function surfaceY() {
  return TUB.bottom - (state.volume / state.capacity) * (TUB.bottom - TUB.top);
}

function drawRoom(ctx) {
  const wall = ctx.createLinearGradient(0, 0, 0, FLOOR);
  wall.addColorStop(0, '#f1f6f9');
  wall.addColorStop(1, '#dde8ef');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, FLOOR);

  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 30; x < W; x += 60) { ctx.moveTo(x, 0); ctx.lineTo(x, FLOOR); }
  for (let y = 60; y < FLOOR; y += 60) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();

  const floor = ctx.createLinearGradient(0, FLOOR, 0, H);
  floor.addColorStop(0, '#c4ced6');
  floor.addColorStop(1, '#aeb9c2');
  ctx.fillStyle = floor;
  ctx.fillRect(0, FLOOR, W, H - FLOOR);
  ctx.fillStyle = 'rgba(60,80,100,0.25)';
  ctx.fillRect(0, FLOOR, W, 2);

  // Soft shadow under the tub
  ctx.fillStyle = 'rgba(40,60,80,0.18)';
  ctx.beginPath();
  ctx.ellipse(W / 2, FLOOR + 4, 330, 10, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawPuddles(ctx) {
  if (state.spilled <= 0) return;
  const size = Math.min(1, state.spilled / 150);
  ctx.fillStyle = 'rgba(70,150,225,0.35)';
  for (const x of [TUB.left - 26, TUB.right + 26]) {
    ctx.beginPath();
    ctx.ellipse(x, FLOOR + 12, 18 + 90 * size, 3 + 9 * size, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawDrainPipe(ctx, t) {
  const x = DRAIN.x;
  const top = TUB.bottom;
  const bottom = FLOOR + 10;
  ctx.fillStyle = chromeGradient(ctx, x - 10, 0, x + 10, 0);
  ctx.fillRect(x - 10, top, 20, bottom - top);

  if (state.outflow > 0.01) {
    const f = Math.min(1, state.outflow / flowScale());
    const w = 3 + f * 11;
    ctx.fillStyle = 'rgba(47,127,216,0.85)';
    ctx.fillRect(x - w / 2, top, w, bottom - top);
    ctx.strokeStyle = 'rgba(210,235,255,0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const span = bottom - top;
    for (let i = 0; i < 4; i++) {
      const y = top + ((t * (120 + 200 * f) + i * span / 4) % span);
      ctx.moveTo(x, y);
      ctx.lineTo(x, Math.min(bottom, y + 8));
    }
    ctx.stroke();
  }

  // Floor flange where the pipe disappears
  ctx.fillStyle = chromeGradient(ctx, x - 20, 0, x + 20, 0);
  ctx.beginPath();
  ctx.ellipse(x, bottom, 20, 5, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawTubBody(ctx) {
  const { left, right, top, bottom } = TUB;

  // Feet
  for (const fx of [left + 64, right - 64]) {
    const g = ctx.createLinearGradient(fx - 22, 0, fx + 22, 0);
    g.addColorStop(0, '#8a6a22');
    g.addColorStop(0.45, '#e2c070');
    g.addColorStop(1, '#7a5c1c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(fx - 14, bottom + 6);
    ctx.quadraticCurveTo(fx - 16, FLOOR - 6, fx - 24, FLOOR);
    ctx.lineTo(fx + 24, FLOOR);
    ctx.quadraticCurveTo(fx + 16, FLOOR - 6, fx + 14, bottom + 6);
    ctx.closePath();
    ctx.fill();
  }

  // Outer shell
  ctx.beginPath();
  ctx.moveTo(left - 16, top);
  ctx.lineTo(left + 2, bottom - 40);
  ctx.quadraticCurveTo(left + 16, bottom + 16, left + 80, bottom + 16);
  ctx.lineTo(right - 80, bottom + 16);
  ctx.quadraticCurveTo(right - 16, bottom + 16, right - 2, bottom - 40);
  ctx.lineTo(right + 16, top);
  ctx.closePath();
  const shell = ctx.createLinearGradient(left - 16, 0, right + 16, 0);
  shell.addColorStop(0, '#d3dce3');
  shell.addColorStop(0.3, '#ffffff');
  shell.addColorStop(0.75, '#f3f6f8');
  shell.addColorStop(1, '#c6d0d8');
  ctx.fillStyle = shell;
  ctx.fill();
  ctx.strokeStyle = 'rgba(80,100,120,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Inner cavity (seen through the water)
  tubInnerPath(ctx);
  const inner = ctx.createLinearGradient(0, top, 0, bottom);
  inner.addColorStop(0, '#d5e0e8');
  inner.addColorStop(1, '#eef3f7');
  ctx.fillStyle = inner;
  ctx.fill();
}

function drawDrainHole(ctx) {
  const x = DRAIN.x;
  const y = TUB.bottom - 2;
  ctx.fillStyle = '#2c3640';
  ctx.beginPath();
  ctx.ellipse(x, y, 20, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Pop-up stopper rises as the drain opens
  const lift = (drain.position / MAX_SETTING) * 12;
  if (lift > 0.5) {
    ctx.fillStyle = '#7d8a95';
    ctx.fillRect(x - 2, y - lift, 4, lift);
  }
  ctx.fillStyle = chromeGradient(ctx, x - 18, 0, x + 18, 0);
  ctx.beginPath();
  ctx.ellipse(x, y - lift - 1, 17, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,50,60,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function waveOffset(x, t) {
  const tapF = tap.rate / flowScale();
  const drainF = Math.min(1, state.outflow / flowScale());
  const depth = TUB.bottom - surfaceY();
  let dy = Math.sin(x * 0.035 + t * 2.2) * (0.6 + tapF * 1.2);
  dy += Math.sin(x * 0.11 - t * 6) * tapF * 3 * Math.exp(-Math.abs(x - TAP.tipX) / 70);
  // Surface dimple above an open drain (only noticeable when shallow)
  dy += drainF * Math.min(6, 120 / Math.max(depth, 10)) * Math.exp(-(((x - DRAIN.x) / 26) ** 2));
  return dy;
}

function drawWater(ctx, t) {
  if (state.volume < 0.05) return;
  const y0 = surfaceY();
  ctx.save();
  tubInnerPath(ctx);
  ctx.clip();

  const pts = [];
  for (let x = TUB.left - 10; x <= TUB.right + 10; x += 5) pts.push([x, y0 + waveOffset(x, t)]);

  ctx.beginPath();
  ctx.moveTo(pts[0][0], H);
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.lineTo(pts[pts.length - 1][0], H);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, y0, 0, TUB.bottom);
  g.addColorStop(0, 'rgba(90,170,235,0.55)');
  g.addColorStop(1, 'rgba(30,100,190,0.75)');
  ctx.fillStyle = g;
  ctx.fill();

  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = 'rgba(235,248,255,0.85)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawSwirl(ctx, t) {
  if (state.outflow < 0.05 || state.volume < 0.3) return;
  const f = Math.min(1, state.outflow / flowScale());
  ctx.save();
  tubInnerPath(ctx);
  ctx.clip();
  ctx.translate(DRAIN.x, TUB.bottom - 8);
  ctx.scale(1, 0.32);
  ctx.strokeStyle = `rgba(255,255,255,${0.3 + 0.5 * f})`;
  ctx.lineWidth = 2;
  for (let k = 0; k < 3; k++) {
    const base = t * (3 + 6 * f) + (k * Math.PI * 2) / 3;
    ctx.beginPath();
    for (let a = 0; a <= Math.PI * 1.4; a += 0.1) {
      const r = 8 + a * (6 + 10 * f);
      const px = Math.cos(base + a) * r;
      const py = Math.sin(base + a) * r;
      a === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawRim(ctx) {
  const { left, right, top } = TUB;
  const g = ctx.createLinearGradient(0, top - 12, 0, top + 2);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#d4dde4');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(left - 26, top - 12, right - left + 52, 14, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(80,100,120,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function drawOverflow(ctx, t) {
  if (state.overflow < 0.01) return;
  const f = Math.min(1, state.overflow / flowScale());
  const w = 3 + f * 9;
  const top = TUB.top - 12;

  // Thin sheet over the rim
  ctx.fillStyle = 'rgba(80,160,230,0.45)';
  ctx.fillRect(TUB.left - 26, top - 3, TUB.right - TUB.left + 52, 4);

  for (const side of [-1, 1]) {
    const x = side < 0 ? TUB.left - 26 - w / 2 : TUB.right + 26 + w / 2;
    ctx.fillStyle = 'rgba(80,160,230,0.6)';
    ctx.fillRect(x - w / 2, top - 2, w, FLOOR + 10 - top);
    ctx.strokeStyle = 'rgba(220,240,255,0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const span = FLOOR - top;
    for (let i = 0; i < 5; i++) {
      const y = top + ((t * 260 + i * span / 5) % span);
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 10);
    }
    ctx.stroke();
  }
}

function drawStream(ctx, t) {
  if (tap.rate < 0.02) return;
  const f = tap.rate / flowScale();
  const x = TAP.tipX;
  const y0 = TAP.spoutY + 14;
  const y1 = state.volume >= 0.05 ? surfaceY() + waveOffset(x, t) : TUB.bottom;
  const w = 2 + f * 12;

  const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  g.addColorStop(0, 'rgba(110,180,240,0.55)');
  g.addColorStop(0.5, 'rgba(205,235,255,0.9)');
  g.addColorStop(1, 'rgba(110,180,240,0.55)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y0);
  ctx.lineTo(x + w / 2, y0);
  ctx.lineTo(x + w * 0.38, y1);
  ctx.lineTo(x - w * 0.38, y1);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  const span = Math.max(1, y1 - y0);
  for (let i = 0; i < 6; i++) {
    const y = y0 + ((t * (300 + 250 * f) + (i * span) / 6) % span);
    const dx = ((i % 3) - 1) * w * 0.18;
    ctx.moveTo(x + dx, y);
    ctx.lineTo(x + dx, Math.min(y1, y + 12));
  }
  ctx.stroke();

  // Splash where the stream lands
  ctx.fillStyle = 'rgba(235,248,255,0.8)';
  ctx.beginPath();
  ctx.ellipse(x, y1, w * 1.3, 2 + f * 2, 0, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 8; i++) {
    const phase = (t * 2.5 + i / 8) % 1;
    const dir = i % 2 ? 1 : -1;
    const dx = dir * (4 + (i % 4) * 4) * phase * (0.6 + f);
    const dy = -Math.sin(phase * Math.PI) * (5 + 12 * f);
    ctx.beginPath();
    ctx.arc(x + dx, y1 + dy, 1.2 + f, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawLever(ctx, x, y, angle, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = chromeGradient(ctx, 0, -4, 0, 4);
  ctx.beginPath();
  ctx.roundRect(0, -4, 42, 8, 4);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(44, 0, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = chromeGradient(ctx, x - 11, 0, x + 11, 0);
  ctx.beginPath();
  ctx.arc(x, y, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,70,80,0.4)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawLabel(ctx, text, x, y, color) {
  ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 16;
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 11, w, 22, 11);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillText(text, x, y + 0.5);
}

// While a command waits out the delay, show what the valve is doing → what was asked.
function valveLabel(name, valve) {
  return valve.isPending ? `${name} ${valve.target} → ${valve.setting}/10` : `${name} ${valve.setting}/10`;
}

function drawTap(ctx) {
  const { x, handleY, spoutY, tipX } = TAP;
  ctx.fillStyle = chromeGradient(ctx, x - 7, 0, x + 7, 0);
  ctx.fillRect(x - 7, 0, 14, spoutY);

  ctx.fillStyle = chromeGradient(ctx, x - 18, 0, x + 18, 0);
  ctx.beginPath();
  ctx.roundRect(x - 18, 14, 36, 10, 4);
  ctx.fill();

  ctx.fillStyle = chromeGradient(ctx, 0, spoutY - 7, 0, spoutY + 7);
  ctx.beginPath();
  ctx.roundRect(x - 7, spoutY - 7, tipX - x + 14, 14, 7);
  ctx.fill();
  ctx.fillStyle = chromeGradient(ctx, tipX - 7, 0, tipX + 7, 0);
  ctx.fillRect(tipX - 7, spoutY, 14, 14);
  ctx.fillStyle = '#4a5763';
  ctx.beginPath();
  ctx.ellipse(tipX, spoutY + 14, 7, 2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Lever: horizontal when closed, raised 60° when fully open (clear of the supply pipe)
  drawLever(ctx, x, handleY, -(tap.position / MAX_SETTING) * (Math.PI / 3), '#1f9d6b');
  drawLabel(ctx, valveLabel('TAP', tap), x - 90, handleY, '#1f9d6b');
}

function drawDrainLever(ctx) {
  const { leverX: x, leverY: y } = DRAIN;
  ctx.fillStyle = chromeGradient(ctx, x - 14, 0, x + 14, 0);
  ctx.beginPath();
  ctx.roundRect(x - 14, TUB.top - 16, 28, 6, 3);
  ctx.fill();
  ctx.fillRect(x - 4, y, 8, TUB.top - 12 - y);
  // Lever: pointing left when closed, straight up when fully open
  drawLever(ctx, x, y, Math.PI + (drain.position / MAX_SETTING) * (Math.PI / 2), '#e07a2e');
  drawLabel(ctx, valveLabel('DRAIN', drain), x + 30, y - 58, '#e07a2e');
}

function renderScene() {
  const { ctx, w, h, dpr } = prepare(sceneCanvas);
  ctx.setTransform((dpr * w) / W, 0, 0, (dpr * h) / H, 0, 0);
  const t = state.time;
  drawRoom(ctx);
  drawPuddles(ctx);
  drawDrainPipe(ctx, t);
  drawTubBody(ctx);
  drawDrainHole(ctx);
  drawWater(ctx, t);
  drawSwirl(ctx, t);
  drawRim(ctx);
  drawOverflow(ctx, t);
  drawStream(ctx, t);
  drawTap(ctx);
  drawDrainLever(ctx);
}

// ---------------------------------------------------------------------------
// History chart
// ---------------------------------------------------------------------------

function renderChart() {
  const { ctx, w, h, dpr } = prepare(chartCanvas);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const pad = { l: 48, r: 48, t: 8, b: 22 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const tEnd = Math.max(HISTORY_SECONDS, state.time);
  const tStart = tEnd - HISTORY_SECONDS;
  const X = (t) => pad.l + ((t - tStart) / HISTORY_SECONDS) * pw;
  const YV = (v) => pad.t + ph - (v / state.capacity) * ph;
  const scale = flowScale();
  const YF = (f) => pad.t + ph - (f / scale) * ph;

  ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 1;
  for (let k = 0; k <= 4; k++) {
    const y = pad.t + ph - (k / 4) * ph;
    ctx.strokeStyle = k === 0 ? '#c5d0d9' : '#e6ecf1';
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(pad.l + pw, y);
    ctx.stroke();
    ctx.fillStyle = '#2f7fd8';
    ctx.textAlign = 'right';
    ctx.fillText(`${(state.capacity * k) / 4} L`, pad.l - 6, y);
    ctx.fillStyle = '#5b6b78';
    ctx.textAlign = 'left';
    ctx.fillText(`${+((scale * k) / 4).toFixed(1)}`, pad.l + pw + 6, y);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#5b6b78';
  for (let k = 0; k <= 4; k++) {
    const t = tStart + (k * HISTORY_SECONDS) / 4;
    ctx.fillText(`${Math.round(t)} s`, X(t), pad.t + ph + 6);
  }

  const pts = state.history.filter((p) => p.t >= tStart - SAMPLE_EVERY);
  pts.push({ t: state.time, v: state.volume, i: state.inflow, o: state.outflow });
  if (pts.length < 2) return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(pad.l, pad.t - 2, pw, ph + 4);
  ctx.clip();

  ctx.beginPath();
  ctx.moveTo(X(pts[0].t), YV(0));
  for (const p of pts) ctx.lineTo(X(p.t), YV(p.v));
  ctx.lineTo(X(pts[pts.length - 1].t), YV(0));
  ctx.closePath();
  ctx.fillStyle = 'rgba(47,127,216,0.15)';
  ctx.fill();

  const line = (key, Y, color) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(X(p.t), Y(p[key])) : ctx.moveTo(X(p.t), Y(p[key]))));
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke();
  };
  line('v', YV, '#2f7fd8');
  line('i', YF, '#1f9d6b');
  line('o', YF, '#e07a2e');
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!state.paused && dt > 0) step(dt);
  renderScene();
  renderChart();
  updateReadouts();
  requestAnimationFrame(frame);
}

resetState();
syncControls();
requestAnimationFrame(frame);
