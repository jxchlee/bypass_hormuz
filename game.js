'use strict';

// ── Supabase ──────────────────────────────────────────────────────────────────
const SUPABASE_URL = 'https://gpfbiornyvdfdkdcuvvy.supabase.co';
const SUPABASE_KEY = 'sb_publishable_PY8v6a2hGlr_JtAQvyN_tA_dUUQ-yWh';

let leaderboard = { allTime: [], thisWeek: [], today: [] };

async function fetchLeaderboard() {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const weekDay = now.getDay() === 0 ? 6 : now.getDay() - 1;
  const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - weekDay).toISOString();

  const headers = { 'apikey': SUPABASE_KEY };
  const base = `${SUPABASE_URL}/rest/v1/scores?select=name,time_sec&order=time_sec.asc&limit=10`;

  const [allTime, thisWeek, today] = await Promise.all([
    fetch(base, { headers }).then(r => r.json()),
    fetch(`${base}&created_at=gte.${weekStart}`, { headers }).then(r => r.json()),
    fetch(`${base}&created_at=gte.${todayStart}`, { headers }).then(r => r.json()),
  ]);

  leaderboard = {
    allTime:  Array.isArray(allTime)  ? allTime  : [],
    thisWeek: Array.isArray(thisWeek) ? thisWeek : [],
    today:    Array.isArray(today)    ? today    : [],
  };
}

async function saveScore(name, timeSec) {
  await fetch(`${SUPABASE_URL}/rest/v1/scores`, {
    method: 'POST',
    headers: { 'apikey': SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, time_sec: timeSec }),
  });
  await fetchLeaderboard();
}

async function handleWin() {
  await fetchLeaderboard();
  const name = prompt('Passage complete! Enter your name for the leaderboard:');
  if (name && name.trim()) await saveScore(name.trim(), elapsed);
}

// ── Canvas ───────────────────────────────────────────────────────────────────
const canvas = document.getElementById('c');
const ctx    = canvas.getContext('2d');
const ghLink = document.getElementById('gh-link');

function resize() { canvas.width = window.innerWidth; canvas.height = window.innerHeight; }
resize();
window.addEventListener('resize', resize);

// ── World ────────────────────────────────────────────────────────────────────
const WW = 9000, WH = 5000;

// Collision boundary (north): Qeshm Island segment uses island's southern coastline
// Iranian mainland stays nearly horizontal — narrowing is handled by Musandam (south)
const NORTH_COAST = [
  [0,    1450],[400,  1398],[800,  1368],[1200, 1408],
  [1600, 1358],[2000, 1328],[2400, 1348],
  // Qeshm Island 남쪽 해안 (충돌 기준 — 약간 아래로)
  [2800, 1558],[3200, 1648],[3600, 1678],[4000, 1658],[4200, 1608],
  // 이란 본토 재합류
  [4600, 1488],[5000, 1398],[5500, 1328],
  [6000, 1288],[6500, 1258],[7000, 1238],
  [7500, 1228],[8000, 1218],[9000, 1208],
];

// Iranian mainland coastline (visual only — not used for collision)
const IRAN_COAST = [
  [0,    1450],[400,  1398],[800,  1368],[1200, 1408],
  [1600, 1358],[2000, 1328],[2400, 1348],[2800, 1368],
  [3200, 1388],[3600, 1408],[4000, 1428],[4200, 1438],
  [4600, 1488],[5000, 1398],[5500, 1328],
  [6000, 1288],[6500, 1258],[7000, 1238],
  [7500, 1228],[8000, 1218],[9000, 1208],
];

// Qeshm Island (thin elongated island — just below the Iranian mainland)
const QESHM_POLY = [
  // 북쪽 해안 (이란 본토 쪽)
  [2800, 1492],[3200, 1518],[3600, 1540],[4000, 1528],[4200, 1508],
  // 남쪽 해안 (= NORTH_COAST 역순)
  [4200, 1608],[4000, 1658],[3600, 1678],[3200, 1648],[2800, 1558],
];

// Oman/UAE coastline — Musandam thrusts northward like a blade
// This is the key element that narrows the strait
const SOUTH_COAST = [
  [0,    4350],[500,  4218],[1000, 4048],[1500, 3838],
  [2000, 3578],[2400, 3258],[2700, 2918],
  [2950, 2578],[3100, 2288],[3250, 2018],
  [3380, 1848],[3480, 1818],             // rapid approach
  [3550, 1808],                          // Musandam tip (northernmost point)
  [3620, 1838],[3720, 1938],[3880, 2118],
  [4100, 2358],[4400, 2618],[4720, 2898],
  [5050, 3148],[5380, 3378],[5720, 3568],
  [6100, 3728],[6500, 3858],[7000, 3958],
  [7500, 4028],[8000, 4078],[9000, 4128],
];

function coastY(coast, x) {
  x = Math.max(coast[0][0], Math.min(coast[coast.length - 1][0], x));
  for (let i = 0; i < coast.length - 1; i++) {
    if (x >= coast[i][0] && x <= coast[i + 1][0]) {
      const t = (x - coast[i][0]) / (coast[i + 1][0] - coast[i][0]);
      return coast[i][1] + t * (coast[i + 1][1] - coast[i][1]);
    }
  }
  return coast[coast.length - 1][1];
}

// ── Physics constants ─────────────────────────────────────────────────────────
const SHIP_L      = 55;
const SHIP_W      = 16;
const THRUST      = 0.20;
const REV_THRUST  = 0.10;
const TURN_ACC    = 0.032;
const ANG_DAMP    = 0.80;
const LIN_DAMP    = 0.988;
const MAX_SPD     = 8;

// ── Obstacle definitions ──────────────────────────────────────────────────────
const MINE_DEFS = [
  {x: 800,  y:2700},{x:1500, y:3400},{x:2100, y:2000},
  {x:2600,  y:2700},{x:2900, y:2250},{x:3150, y:1950},
  {x:3900,  y:2030},{x:4500, y:2300},{x:5200, y:1700},
  {x:5900,  y:3300},{x:6700, y:2300},{x:7600, y:3700},
];

// Patrol boats: oy=center, range=amplitude(px), spd=angular velocity(rad/ms)
const PATROL_DEFS = [
  { x:1500, oy:2600, range:600, spd:0.00075 },
  { x:3300, oy:1840, range:80,  spd:0.00140 },
  { x:5500, oy:2100, range:500, spd:0.00090 },
];

// ── Game state ────────────────────────────────────────────────────────────────
let ship, cam, patrols, wakeParticles;
let gameState = 'start';
let startMs = 0, elapsed = 0, best = null;

function makeShip() {
  return { x: 300, y: 2840, angle: 0, vx: 0, vy: 0, av: 0 };
}

function makePatrols() {
  return PATROL_DEFS.map(d => ({ ...d, t: 0, y: d.oy, angle: Math.PI / 2 }));
}

function startGame() {
  ship          = makeShip();
  cam           = { x: 0, y: 0 };
  patrols       = makePatrols();
  wakeParticles = [];
  startMs       = performance.now();
  elapsed       = 0;
  gameState     = 'playing';
}

ship          = makeShip();
cam           = { x: 0, y: 0 };
patrols       = makePatrols();
wakeParticles = [];

// ── Input ─────────────────────────────────────────────────────────────────────
const keys = {};
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  keys[k] = true;
  if (k === ' ' && gameState === 'start') startGame();
  if (k === 'r' && (gameState === 'dead' || gameState === 'win' || gameState === 'playing')) startGame();
  if ([' ', 'w', 's', 'a', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
});
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

// ── Update ────────────────────────────────────────────────────────────────────
function update(dt) {
  if (gameState === 'playing') {
    elapsed = (performance.now() - startMs) / 1000;
    updateShip();
    if (gameState !== 'playing') return;
    updatePatrols(dt);
    if (checkCollisions()) { gameState = 'dead'; return; }
    if (ship.x > 8500) {
      if (!best || elapsed < best) best = elapsed;
      gameState = 'win';
      handleWin();
      return;
    }
  }
  updateWake(dt);
  updateCamera();
}

function updateShip() {
  // Rotation
  if (keys['a'] || keys['arrowleft'])  ship.av -= TURN_ACC;
  if (keys['d'] || keys['arrowright']) ship.av += TURN_ACC;
  ship.av    *= ANG_DAMP;
  ship.angle += ship.av;

  // Thrust
  const cos = Math.cos(ship.angle), sin = Math.sin(ship.angle);
  if (keys['w'] || keys['arrowup'])   { ship.vx += cos * THRUST;     ship.vy += sin * THRUST; }
  if (keys['s'] || keys['arrowdown']) { ship.vx -= cos * REV_THRUST; ship.vy -= sin * REV_THRUST; }

  // Damping + speed cap
  ship.vx *= LIN_DAMP;
  ship.vy *= LIN_DAMP;
  const spd = Math.hypot(ship.vx, ship.vy);
  if (spd > MAX_SPD) { ship.vx = ship.vx / spd * MAX_SPD; ship.vy = ship.vy / spd * MAX_SPD; }

  const nx = ship.x + ship.vx;
  const ny = ship.y + ship.vy;

  // Hull 4-corner collision check
  const half = SHIP_L / 2, hw = SHIP_W / 2 + 2;
  const pts = [
    [nx + cos * half,                       ny + sin * half],
    [nx - cos * half,                       ny - sin * half],
    [nx + Math.cos(ship.angle + Math.PI/2) * hw, ny + Math.sin(ship.angle + Math.PI/2) * hw],
    [nx + Math.cos(ship.angle - Math.PI/2) * hw, ny + Math.sin(ship.angle - Math.PI/2) * hw],
  ];

  for (const [px, py] of pts) {
    if (px < 0 || px > WW || py < coastY(NORTH_COAST, px) || py > coastY(SOUTH_COAST, px)) {
      gameState = 'dead';
      return;
    }
  }

  ship.x = nx;
  ship.y = ny;
}

function updatePatrols(dt) {
  patrols.forEach(p => {
    const prevY = p.y;
    p.t += dt;
    p.y  = p.oy + Math.sin(p.t * p.spd) * p.range;
    const dy = p.y - prevY;
    if (Math.abs(dy) > 0.01) p.angle = dy > 0 ? Math.PI / 2 : -Math.PI / 2;
  });
}

// ── Wake particles ────────────────────────────────────────────────────────────
function emitWake() {
  const spd = Math.hypot(ship.vx, ship.vy);
  if (spd < 0.25) return;

  const sternX = ship.x - Math.cos(ship.angle) * (SHIP_L / 2 - 2);
  const sternY = ship.y - Math.sin(ship.angle) * (SHIP_L / 2 - 2);
  const perp   = ship.angle + Math.PI / 2;

  // Stern center foam (more at higher speed)
  const count = Math.ceil(spd * 0.5);
  for (let i = 0; i < count; i++) {
    const spread = (Math.random() - 0.5) * SHIP_W * 0.9;
    wakeParticles.push({
      x:       sternX + Math.cos(perp) * spread,
      y:       sternY + Math.sin(perp) * spread,
      vx:      (Math.random() - 0.5) * 0.5,
      vy:      (Math.random() - 0.5) * 0.5,
      life:    1.0,
      decay:   0.00045 + Math.random() * 0.0003,
      r:       1.8 + Math.random() * 2.5 + spd * 0.25,
      kind:    'foam',
    });
  }

  // V-shaped wake — diverging wave lines to each side
  for (const side of [-1, 1]) {
    const vAngle = ship.angle + Math.PI + side * 0.32;
    const ex = sternX + Math.cos(perp) * side * (SHIP_W * 0.45);
    const ey = sternY + Math.sin(perp) * side * (SHIP_W * 0.45);
    wakeParticles.push({
      x:    ex,
      y:    ey,
      vx:   Math.cos(vAngle) * spd * 0.28 + (Math.random() - 0.5) * 0.2,
      vy:   Math.sin(vAngle) * spd * 0.28 + (Math.random() - 0.5) * 0.2,
      life: 1.0,
      decay: 0.00030 + Math.random() * 0.0002,
      r:    1.2 + spd * 0.18,
      kind: 'wave',
    });
  }
}

function updateWake(dt) {
  if (gameState === 'playing') emitWake();

  for (let i = wakeParticles.length - 1; i >= 0; i--) {
    const p = wakeParticles[i];
    p.x    += p.vx;
    p.y    += p.vy;
    p.vx   *= 0.978;
    p.vy   *= 0.978;
    p.life -= p.decay * dt;
    p.r    += 0.04;
    if (p.life <= 0) wakeParticles.splice(i, 1);
  }

  if (wakeParticles.length > 600) wakeParticles.splice(0, wakeParticles.length - 600);
}

function drawWake() {
  for (const p of wakeParticles) {
    const a = p.life * (p.kind === 'wave' ? 0.55 : 0.42);
    ctx.globalAlpha = a;
    ctx.fillStyle   = p.kind === 'wave' ? '#ddeeff' : '#c6e2f4';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function checkCollisions() {
  for (const m of MINE_DEFS) {
    if (Math.hypot(ship.x - m.x, ship.y - m.y) < SHIP_L / 2 + 18) return true;
  }
  for (const p of patrols) {
    if (Math.hypot(ship.x - p.x, ship.y - p.y) < SHIP_L / 2 + 28) return true;
  }
  return false;
}

function updateCamera() {
  const tx = ship.x - canvas.width  / 2;
  const ty = ship.y - canvas.height / 2;
  cam.x += (tx - cam.x) * 0.08;
  cam.y += (ty - cam.y) * 0.08;
  cam.x = Math.max(0, Math.min(WW - canvas.width,  cam.x));
  cam.y = Math.max(0, Math.min(WH - canvas.height, cam.y));
}

// ── Rendering ─────────────────────────────────────────────────────────────────
function draw(ts) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(-cam.x, -cam.y);

  drawSea(ts);
  drawLand();
  drawFinishLine();
  drawWake();
  drawMines(ts);
  drawPatrols();
  drawShip();

  ctx.restore();

  drawHUD();

  if      (gameState === 'start') drawOverlay('start');
  else if (gameState === 'dead')  drawOverlay('dead');
  else if (gameState === 'win')   drawOverlay('win');

  const cy = canvas.height / 2;
  if (gameState === 'win') {
    ghLink.style.display = 'flex';
    ghLink.style.left    = `${canvas.width / 2}px`;
    ghLink.style.top     = `${cy + 230}px`;
  } else {
    ghLink.style.display = 'none';
  }
}

function drawSea(ts) {
  ctx.fillStyle = '#0e4d7a';
  ctx.fillRect(0, 0, WW, WH);

  // Animated wave lines
  ctx.strokeStyle = 'rgba(100,190,255,0.07)';
  ctx.lineWidth = 1;
  const offset = (ts * 0.02) % 80;
  for (let y = -80 + offset; y < WH; y += 80) {
    ctx.beginPath();
    for (let x = 0; x < WW; x += 8) {
      const wy = y + Math.sin((x + ts * 0.05) * 0.015) * 6;
      x === 0 ? ctx.moveTo(x, wy) : ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }
}

function drawLand() {
  const LAND  = '#c2a052';
  const SHORE = '#8a6e2a';

  // ── Iranian mainland (northern land) ──
  ctx.fillStyle = LAND;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  IRAN_COAST.forEach(([x, y]) => ctx.lineTo(x, y));
  ctx.lineTo(WW, 0);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = SHORE;
  ctx.lineWidth = 4;
  ctx.beginPath();
  IRAN_COAST.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
  ctx.stroke();

  // ── Qeshm Island ──
  ctx.fillStyle = '#cba958';   // slightly lighter than mainland
  ctx.beginPath();
  QESHM_POLY.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = SHORE;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // ── Oman/UAE (south, including Musandam Peninsula) ──
  ctx.fillStyle = LAND;
  ctx.beginPath();
  ctx.moveTo(0, WH);
  SOUTH_COAST.forEach(([x, y]) => ctx.lineTo(x, y));
  ctx.lineTo(WW, WH);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = SHORE;
  ctx.lineWidth = 4;
  ctx.beginPath();
  SOUTH_COAST.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
  ctx.stroke();

  // ── Place name labels ──
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(60,40,10,0.52)';

  ctx.font = 'bold 110px sans-serif';
  ctx.fillText('IRAN', 1200, 850);
  ctx.fillText('IRAN', 6500, 850);

  ctx.font = 'bold 42px sans-serif';
  ctx.fillText('Qeshm Island', 3200, 1590);

  ctx.font = 'bold 80px sans-serif';
  ctx.fillText('OMAN', 1500, 4500);
  ctx.fillText('UAE', 450,  4400);

  // Musandam label — below eastern slope of peninsula
  ctx.font = 'bold 58px sans-serif';
  ctx.fillText('Musandam Peninsula', 3900, 3400);

  // ── Sea names ──
  ctx.fillStyle = 'rgba(180,220,255,0.22)';
  ctx.font = 'bold 120px sans-serif';
  ctx.fillText('Persian Gulf', 1200, 3100);
  ctx.fillText('Gulf of Oman', 7200, 2800);

  ctx.font = 'bold 50px sans-serif';
  ctx.fillStyle = 'rgba(180,220,255,0.38)';
  ctx.fillText('Strait of Hormuz', 4500, 2400);
}

function drawFinishLine() {
  const fx = 8500;
  const ny = coastY(NORTH_COAST, fx);
  const sy = coastY(SOUTH_COAST, fx);

  ctx.save();
  ctx.setLineDash([30, 20]);
  ctx.strokeStyle = 'rgba(0,255,120,0.7)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(fx, ny);
  ctx.lineTo(fx, sy);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = 'rgba(0,255,120,0.85)';
  ctx.font = 'bold 48px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FINISH', fx, (ny + sy) / 2 - 20);
  ctx.font = '32px sans-serif';
  ctx.fillText('Enter Indian Ocean', fx, (ny + sy) / 2 + 28);
  ctx.restore();
}

function drawMines(ts) {
  const pulse = 0.6 + 0.4 * Math.sin(ts * 0.004);
  MINE_DEFS.forEach(m => {
    ctx.save();
    ctx.translate(m.x, m.y);

    // Warning radius
    ctx.globalAlpha = 0.08 * pulse;
    ctx.fillStyle = '#ff0000';
    ctx.beginPath();
    ctx.arc(0, 0, SHIP_L / 2 + 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Mine body
    ctx.fillStyle = '#2a2a2a';
    ctx.strokeStyle = `rgb(${Math.floor(220 * pulse + 35)}, 30, 30)`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Spikes
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 13, Math.sin(a) * 13);
      ctx.lineTo(Math.cos(a) * 21, Math.sin(a) * 21);
      ctx.stroke();
    }
    ctx.restore();
  });
}

function drawPatrols() {
  patrols.forEach(p => {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);

    // Detection radius (semi-transparent)
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = '#ff4400';
    ctx.beginPath();
    ctx.arc(0, 0, SHIP_L / 2 + 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Hull
    ctx.fillStyle = '#8b1a1a';
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(-16, 9);
    ctx.lineTo(-12, 0);
    ctx.lineTo(-16, -9);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ff3300';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Flag
    ctx.fillStyle = '#ff0000';
    ctx.beginPath();
    ctx.moveTo(8, -9);
    ctx.lineTo(8, -18);
    ctx.lineTo(18, -14);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  });
}

function drawShip() {
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.angle);

  const spd = Math.hypot(ship.vx, ship.vy);

  // Hull
  ctx.fillStyle = '#1e3a5f';
  ctx.beginPath();
  ctx.moveTo(SHIP_L / 2, 0);
  ctx.lineTo(SHIP_L / 2 - 10, SHIP_W / 2);
  ctx.lineTo(-SHIP_L / 2 + 5,  SHIP_W / 2);
  ctx.lineTo(-SHIP_L / 2,      SHIP_W / 4);
  ctx.lineTo(-SHIP_L / 2,     -SHIP_W / 4);
  ctx.lineTo(-SHIP_L / 2 + 5, -SHIP_W / 2);
  ctx.lineTo(SHIP_L / 2 - 10, -SHIP_W / 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#4a7cc0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Deck
  ctx.fillStyle = '#bf8c30';
  ctx.fillRect(-SHIP_L / 2 + 5, -SHIP_W / 4, SHIP_L - 15, SHIP_W / 2);

  // Superstructure (bridge)
  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(SHIP_L / 8, -SHIP_W / 3, SHIP_L / 4, SHIP_W * 2 / 3);

  // Smokestack
  ctx.fillStyle = '#555';
  ctx.fillRect(SHIP_L / 8 + 4, -SHIP_W / 3 - 8, 6, 8);

  ctx.restore();
}

// ── HUD ────────────────────────────────────────────────────────────────────────
function drawHUD() {
  drawMinimap();
  drawSpeedometer();
  drawControls();
}

function drawMinimap() {
  const mw = 190, mh = 106;
  const mx = 10, my = 10;
  const sx = mw / WW, sy = mh / WH;

  ctx.fillStyle = 'rgba(0,15,40,0.80)';
  ctx.strokeStyle = 'rgba(100,180,255,0.5)';
  ctx.lineWidth = 1;
  ctx.fillRect(mx - 1, my - 1, mw + 2, mh + 2);
  ctx.strokeRect(mx - 1, my - 1, mw + 2, mh + 2);

  // Sea
  ctx.fillStyle = '#0e4d7a';
  ctx.fillRect(mx, my, mw, mh);

  // Northern land (Iranian mainland)
  ctx.fillStyle = '#c2a052';
  ctx.beginPath();
  ctx.moveTo(mx, my);
  IRAN_COAST.forEach(([x, y]) => ctx.lineTo(mx + x * sx, my + y * sy));
  ctx.lineTo(mx + mw, my);
  ctx.closePath();
  ctx.fill();

  // Qeshm Island
  ctx.fillStyle = '#cba958';
  ctx.beginPath();
  QESHM_POLY.forEach(([x, y], i) => i === 0 ? ctx.moveTo(mx + x * sx, my + y * sy) : ctx.lineTo(mx + x * sx, my + y * sy));
  ctx.closePath();
  ctx.fill();

  // Southern land
  ctx.beginPath();
  ctx.moveTo(mx, my + mh);
  SOUTH_COAST.forEach(([x, y]) => ctx.lineTo(mx + x * sx, my + y * sy));
  ctx.lineTo(mx + mw, my + mh);
  ctx.closePath();
  ctx.fill();

  // Viewport rectangle
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(mx + cam.x * sx, my + cam.y * sy, canvas.width * sx, canvas.height * sy);

  // Ship position
  ctx.fillStyle = '#00ffaa';
  ctx.beginPath();
  ctx.arc(mx + ship.x * sx, my + ship.y * sy, 3, 0, Math.PI * 2);
  ctx.fill();
}

function drawSpeedometer() {
  const spd = Math.hypot(ship.vx, ship.vy);
  const ratio = spd / MAX_SPD;
  const bx = canvas.width - 170, by = 10;

  ctx.fillStyle = 'rgba(0,15,40,0.80)';
  ctx.fillRect(bx, by, 160, 85);

  ctx.fillStyle = '#88ccff';
  ctx.font = '13px monospace';
  ctx.textAlign = 'left';

  // Speed bar
  ctx.fillText('Speed', bx + 10, by + 22);
  ctx.fillStyle = '#223';
  ctx.fillRect(bx + 10, by + 28, 140, 12);
  const barColor = ratio > 0.8 ? '#ff6633' : ratio > 0.5 ? '#ffcc00' : '#33ff99';
  ctx.fillStyle = barColor;
  ctx.fillRect(bx + 10, by + 28, 140 * ratio, 12);

  ctx.fillStyle = '#88ccff';
  ctx.fillText(`${(ratio * 100).toFixed(0)}%  (${spd.toFixed(1)} kt)`, bx + 10, by + 54);
  ctx.fillText(`Time: ${elapsed.toFixed(1)}s`, bx + 10, by + 70);
  if (best) { ctx.fillStyle = '#ffd700'; ctx.fillText(`Best: ${best.toFixed(1)}s`, bx + 10, by + 84); }
}

function drawControls() {
  const bx = 10, by = canvas.height - 82;
  ctx.fillStyle = 'rgba(0,15,40,0.70)';
  ctx.fillRect(bx, by, 190, 72);
  ctx.fillStyle = '#aabbcc';
  ctx.font = '12px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('W/↑  — Forward thrust', bx + 10, by + 18);
  ctx.fillText('S/↓  — Reverse (half speed)', bx + 10, by + 34);
  ctx.fillText('A/D / ←/→ — Turn', bx + 10, by + 50);
  ctx.fillText('R    — Restart', bx + 10, by + 66);
}

// ── Overlay ───────────────────────────────────────────────────────────────────
function drawOverlay(type) {
  const cx = canvas.width / 2, cy = canvas.height / 2;

  ctx.fillStyle = 'rgba(0,10,30,0.72)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';

  if (type === 'start') {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 52px sans-serif';
    ctx.fillText('Operation Hormuz Passage', cx, cy - 70);

    ctx.font = '22px sans-serif';
    ctx.fillStyle = '#99ccff';
    ctx.fillText('Break through the blockade — dodge mines and patrols to reach the Indian Ocean', cx, cy - 20);

    ctx.fillStyle = '#ffdd88';
    ctx.font = '17px monospace';
    ctx.fillText('W/↑: Forward  S/↓: Reverse  A/D / ←/→: Rotate', cx, cy + 30);

    ctx.fillStyle = '#33ff99';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('[ SPACE ] Start', cx, cy + 90);

  } else if (type === 'dead') {
    ctx.fillStyle = '#ff4444';
    ctx.font = 'bold 58px sans-serif';
    ctx.fillText('Sunk!', cx, cy - 40);

    ctx.fillStyle = '#ffffff';
    ctx.font = '24px sans-serif';
    ctx.fillText(`Time elapsed: ${elapsed.toFixed(1)}s`, cx, cy + 20);

    ctx.fillStyle = '#33ff99';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('[ R ] Try Again', cx, cy + 80);

  } else if (type === 'win') {
    ctx.fillStyle = '#33ff99';
    ctx.font = 'bold 52px sans-serif';
    ctx.fillText('Passage Complete!', cx, cy - 195);

    ctx.fillStyle = '#ffffff';
    ctx.font = '24px sans-serif';
    ctx.fillText(`Your Time: ${elapsed.toFixed(1)}s`, cx, cy - 155);

    const cols = [
      { label: '🏆 All-time',  data: leaderboard.allTime,  x: cx - 310 },
      { label: '📅 This Week', data: leaderboard.thisWeek, x: cx },
      { label: '☀️ Today',      data: leaderboard.today,    x: cx + 310 },
    ];

    cols.forEach(({ label, data, x }) => {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd700';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText(label, x, cy - 115);

      ctx.strokeStyle = 'rgba(255,215,0,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - 130, cy - 102);
      ctx.lineTo(x + 130, cy - 102);
      ctx.stroke();

      for (let i = 0; i < 10; i++) {
        const y = cy - 80 + i * 26;
        const entry = data[i];
        const isFirst = i === 0;

        ctx.font = `${isFirst ? 'bold ' : ''}14px monospace`;
        ctx.fillStyle = isFirst ? '#ffd700' : '#aabbcc';

        ctx.textAlign = 'right';
        ctx.fillText(`${i + 1}.`, x - 95, y);

        ctx.textAlign = 'left';
        if (entry) {
          ctx.fillText(entry.name.substring(0, 10), x - 85, y);
          ctx.textAlign = 'right';
          ctx.fillText(`${entry.time_sec.toFixed(1)}s`, x + 130, y);
        } else {
          ctx.fillStyle = 'rgba(170,187,204,0.3)';
          ctx.fillText('—', x - 85, y);
        }
      }
    });

    ctx.textAlign = 'center';
    ctx.fillStyle = '#33ff99';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('[ R ] Play Again', cx, cy + 195);
  }
}

// ── Game loop ─────────────────────────────────────────────────────────────────
let prevTs = 0;
requestAnimationFrame(function loop(ts) {
  const dt = Math.min(ts - prevTs, 50);
  prevTs = ts;
  update(dt);
  draw(ts);
  requestAnimationFrame(loop);
});
