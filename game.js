// game.js — Procedural 3D Cubed Maps, Destructible Terrain, 1500-Unit Spatial Hash & Binary PvP, Drop-In, Freeze Cube, Chain Lightning
(() => {
  const TILE = 20, SOFT_HAND = 15, MAX_HAND = 15, DRAW_INT = 4.0, ELEV_PX = (window.ART && ART.ELEV_PX) || 7;
  let COLS = 370, ROWS = 244, WW = COLS * TILE, WH = ROWS * TILE;
  const cvs = document.getElementById('game'), ctx = cvs.getContext('2d');

  const sfxAt = (k, wx, wy, netEv = true) => {
    if (window.SFX) {
      const gz = state ? getHeight(Math.floor(wx / TILE), Math.floor(wy / TILE)) : 0;
      const p = isoPos(wx / TILE, wy / TILE, gz);
      SFX.playAt(k, p.x, p.y);
    }
    if (netEv && pvpMode === 'host' && netEvents.length < 28) netEvents.push({ t:'sfx', k, x:Math.round(wx), y:Math.round(wy) });
  };
  const sfxUI = (k) => { if (window.SFX) SFX.playUI(k); };

  let UNITS = {}, UNIT_NAMES = {}, STRUCTURES = {}, CARDS = {};
  let STARTER_DECK = [], SHOP_WEIGHTS = [], CHEST_POOL = [];
  let UNIT_LIST = [], UNIT_IDX = {}, BLDG_LIST = [], BLDG_IDX = {};

  const CLS_TAG = {
    swarm:'Swarm (1.35× vs Ranged/Siege)',
    ranged:'Ranged AP (1.35× vs Armored)',
    armored:'Armored (1.35× vs Swarm)',
    siege:'Siege (1.65× vs Buildings)'
  };

  const TOWER_DEFS = {
    dmg:      { name:'War Obelisk',     desc:'+15% Damage for all troops.' },
    gold:     { name:'Gilded Monolith', desc:'+20% Gold Production.' },
    siege:    { name:'Siege Pillar',    desc:'+25% Damage vs Enemy Structures.' },
    speed:    { name:'Chrono Spire',    desc:'+20% Spawn Speed & +15% Move Speed.' },
    armor:    { name:'Iron Bastion',    desc:'+2 Armor & +15% Max HP for new troops.' },
    atkspd:   { name:'Astral Beacon',   desc:'+15% Attack Speed & +15% Ranged/Tower Range.' },
    regen:    { name:'Vitality Shrine', desc:'Regenerates +3 HP/s on all your units & buildings.' },
    draw:     { name:'Scholar Altar',   desc:'+10% Faster Timed Card Draw.' },
    overheal: { name:'Aegis Totem',     desc:'New troops spawn with +15 Overhealth.' },
    bounty:   { name:'Fortune Pillar',  desc:'+50% Gold from unit & wildlife kills.' },
    thorns:   { name:'Bramble Stone',   desc:'Buildings reflect 20% melee damage.' },
    valor:    { name:'Valor Monument',  desc:'+12% Damage & +10% Move Speed.' }
  };

  const AI_PROFILES = {
    chill:  { startGold:50, baseInc:0.45, econMult:0.75, drawInt:6.4, playInt:2.6, shopInt:7.0, startTower:false, minXFrac:0.58 },
    normal: { startGold:75, baseInc:0.60, econMult:0.95, drawInt:4.8, playInt:1.8, shopInt:5.0, startTower:false, minXFrac:0.46 },
    hard:   { startGold:95, baseInc:0.75, econMult:1.15, drawInt:3.8, playInt:1.3, shopInt:3.5, startTower:true,  minXFrac:0.32 }
  };

  let state, terrainCvs, worldSz = { w:0, h:0 }, viewW = 1200, viewH = 600, cam = { x:0, y:0, zoom:1.85 }, speedMult = 1, paused = false;
  let pvpMode = null, myId = 1, opId = 2, netEvents = [], snapTimer = 0, chestAutoTimer = 0, matchSeed = 1;
  let rematch = { me:false, op:false }, pingT = 0;
  let keys = {}, dragCard = null, rightDrag = null, miniDrag = false, shopOpen = false, chestOpen = false;
  let mouse = { sx:0, sy:0, ix:0, iy:0, wx:0, wy:0, gx:-1, gy:-1, down:false, dragStart:null, dragging:false };
  let flow = { 1:null, 2:null, timer:0 };

  const numVal = (v, def = 0) => (v === '' || v === undefined || v === null || Number.isNaN(Number(v))) ? def : Number(v);
  const boolVal = (v) => ['1','true','yes','y'].includes(String(v || '').trim().toLowerCase());
  const getStructDef = (id) => STRUCTURES[id] || CARDS[id];
  const getHeight = (gx, gy) => (state?.heights && gx >= 0 && gx < COLS && gy >= 0 && gy < ROWS) ? state.heights[gy][gx] : 0;

  function isoPos(gx, gy, z = 0) {
    const p = ART.gridToIso(gx, gy);
    return { x: p.x, y: p.y - z * ELEV_PX };
  }

  function isoToGridH(ix, iy) {
    if (state?.heights) {
      for (let z = 4; z >= 0; z--) {
        const g = ART.isoToGrid(ix, iy + z * ELEV_PX);
        const gx = Math.floor(g.gx), gy = Math.floor(g.gy);
        if (gx >= 0 && gx < COLS && gy >= 0 && gy < ROWS && state.land[gy][gx] && state.heights[gy][gx] === z) return g;
      }
    }
    return ART.isoToGrid(ix, iy);
  }

  function parseCSV(text) {
    const clean = String(text || '').replace(/^\uFEFF/, '');
    const rows = []; let row = [], val = '', inQ = false;
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQ) {
        if (ch === '"') { if (clean[i + 1] === '"') { val += '"'; i++; } else inQ = false; }
        else val += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') { row.push(val); val = ''; }
      else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && clean[i + 1] === '\n') i++;
        row.push(val);
        if (row.some(cell => cell.trim() !== '')) rows.push(row);
        row = []; val = '';
      } else val += ch;
    }
    if (val !== '' || row.length > 0) { row.push(val); if (row.some(cell => cell.trim() !== '')) rows.push(row); }
    if (rows.length < 2) return [];
    const headers = rows[0].map(h => h.trim());
    return rows.slice(1).map(r => { const obj = {}; headers.forEach((h, idx) => { if (h) obj[h] = (r[idx] ?? '').trim(); }); return obj; });
  }

  async function loadGameData() {
    const [uRes, cRes, sRes] = await Promise.all([
      fetch('data/units.csv', { cache:'no-store' }),
      fetch('data/cards.csv', { cache:'no-store' }),
      fetch('data/structures.csv', { cache:'no-store' }).catch(() => ({ ok:false }))
    ]);
    if (!uRes.ok || !cRes.ok) throw new Error('Failed to load data/units.csv or data/cards.csv');
    const [uText, cText, sText] = await Promise.all([uRes.text(), cRes.text(), sRes.ok ? sRes.text() : Promise.resolve('')]);

    const uRows = parseCSV(uText), sRows = sText ? parseCSV(sText) : [], cRows = parseCSV(cText);
    UNITS = {}; UNIT_NAMES = {}; STRUCTURES = {}; CARDS = {};
    STARTER_DECK = []; SHOP_WEIGHTS = []; CHEST_POOL = [];

    for (const r of uRows) {
      if (!r.id) continue;
      UNITS[r.id] = {
        cls: r.cls || 'swarm', hp: numVal(r.hp, 60), dmg: numVal(r.dmg, 10), armor: numVal(r.armor, 0),
        ap: boolVal(r.ap), spd: numVal(r.spd, 55), range: numVal(r.range, 24), cd: Math.max(0.1, numVal(r.cd, 1.0)),
        splash: numVal(r.splash, 0), r: numVal(r.r, 9), sz: numVal(r.sz, 22), flying: boolVal(r.flying),
        titan: boolVal(r.titan), worker: boolVal(r.worker), wild: boolVal(r.wild), sprite: r.sprite || r.id,
        projColor: r.projColor || '', projSize: numVal(r.projSize, 0), projSpd: numVal(r.projSpd, 0),
        onDeath: r.onDeath || (r.id === 'dryad' ? 'heal_killer' : ''),
        onDeathVal: numVal(r.onDeathVal, r.id === 'dryad' ? 40 : 0),
        onDeathRad: numVal(r.onDeathRad, r.id === 'dryad' ? 130 : 85),
        burnDps: numVal(r.burnDps, 0), burnDur: numVal(r.burnDur, 0),
        chain: numVal(r.chain, 0), chainRange: numVal(r.chainRange, 130), chainMult: numVal(r.chainMult, 0.75)
      };
      UNIT_NAMES[r.id] = r.name || r.id;
    }

    for (const r of sRows) {
      if (!r.id) continue;
      STRUCTURES[r.id] = {
        id: r.id, name: r.name || r.id, bType: r.bType || 'support', w: numVal(r.w, 2), h: numVal(r.h, 2), hp: numVal(r.hp, 200),
        income: numVal(r.income, 0), wheatIncome: numVal(r.wheatIncome, 0), stoneIncome: numVal(r.stoneIncome, 0),
        drawSpd: numVal(r.drawSpd, 0), opDrawSlow: numVal(r.opDrawSlow, 0),
        unit: r.unit || '', count: Math.max(1, Math.floor(numVal(r.count, 1))),
        interval: r.interval !== '' ? Math.max(0.5, numVal(r.interval, 8.0)) : 0,
        range: numVal(r.range, 0), dmg: numVal(r.dmg, 0), cd: Math.max(0.1, numVal(r.cd, 1.0)), splash: numVal(r.splash, 0),
        healPerSec: numVal(r.healPerSec, 0), healLvlBonus: numVal(r.healLvlBonus, 6), healRadius: numVal(r.healRadius, 120),
        adjGold: numVal(r.adjGold, 0), adjDmg: numVal(r.adjDmg, 0), adjArmor: numVal(r.adjArmor, 0), adjSpawn: numVal(r.adjSpawn, 0),
        tauntRadius: numVal(r.tauntRadius, 0), veinHalf: boolVal(r.veinHalf),
        workerUnit: r.workerUnit || '', workerCount: Math.max(1, Math.floor(numVal(r.workerCount, 1))),
        sprite: r.sprite || r.id, projColor: r.projColor || '', projSize: numVal(r.projSize, 0), projSpd: numVal(r.projSpd, 0),
        burnDps: numVal(r.burnDps, 0), burnDur: numVal(r.burnDur, 0),
        chain: numVal(r.chain, 0), chainRange: numVal(r.chainRange, 130), chainMult: numVal(r.chainMult, 0.75)
      };
    }

    for (const r of cRows) {
      if (!r.id) continue;
      const kind = r.kind || 'unit', structId = r.structure || r.id;
      const sDef = kind === 'building' ? STRUCTURES[structId] : null;
      const card = { id: r.id, name: r.name || sDef?.name || r.id, kind, bType: r.bType || sDef?.bType || kind, cost: numVal(r.cost, 50), desc: r.desc || '' };
      if (kind === 'building') card.structure = structId;
      if (r.w !== '') card.w = numVal(r.w, 2); else if (sDef) card.w = sDef.w;
      if (r.h !== '') card.h = numVal(r.h, 2); else if (sDef) card.h = sDef.h;
      if (r.hp !== '') card.hp = numVal(r.hp, 200); else if (sDef) card.hp = sDef.hp;
      if (r.income !== '') card.income = numVal(r.income, 0); else if (sDef && sDef.income) card.income = sDef.income;
      if (r.unit) card.unit = r.unit; else if (sDef && sDef.unit) card.unit = sDef.unit;
      if (r.count !== '') card.count = Math.max(1, Math.floor(numVal(r.count, 1))); else if (sDef && sDef.unit) card.count = sDef.count;
      if (r.interval !== '') card.interval = Math.max(0.5, numVal(r.interval, 8.0)); else if (sDef && sDef.interval) card.interval = sDef.interval;
      if (r.range !== '') card.range = numVal(r.range, 0); else if (sDef && sDef.range) card.range = sDef.range;
      if (r.dmg !== '') card.dmg = numVal(r.dmg, 0); else if (sDef && sDef.dmg) card.dmg = sDef.dmg;
      if (r.cd !== '') card.cd = Math.max(0.1, numVal(r.cd, 1.0)); else if (sDef && sDef.range) card.cd = sDef.cd;
      if (r.splash !== '') card.splash = numVal(r.splash, 0); else if (sDef && sDef.splash) card.splash = sDef.splash;
      if (r.radius !== '') card.radius = numVal(r.radius, 80);
      if (r.dur !== '') card.dur = numVal(r.dur, 0);
      if (r.heal !== '') card.heal = numVal(r.heal, 0);
      if (r.freeze !== '') card.freeze = numVal(r.freeze, 0);
      if (r.drawCount !== '') card.drawCount = Math.max(1, Math.floor(numVal(r.drawCount, 2)));
      if (r.spellEffect) card.spellEffect = r.spellEffect;
      if (r.burnDps !== '') card.burnDps = numVal(r.burnDps, 0);
      if (r.burnDur !== '') card.burnDur = numVal(r.burnDur, 0);
      if (r.chain !== '') card.chain = numVal(r.chain, 0); else if (sDef && sDef.chain) card.chain = sDef.chain;
      if (r.chainRange !== '') card.chainRange = numVal(r.chainRange, 130); else if (sDef && sDef.chainRange) card.chainRange = sDef.chainRange;
      if (r.chainMult !== '') card.chainMult = numVal(r.chainMult, 0.75); else if (sDef && sDef.chainMult) card.chainMult = sDef.chainMult;
      if (boolVal(r.titan)) card.titan = true;
      if (boolVal(r.rare)) card.rare = true;
      card.sprite = r.sprite || sDef?.sprite || (card.kind === 'unit' && card.unit ? (UNITS[card.unit]?.sprite || card.unit) : card.id);
      CARDS[card.id] = card;

      if (kind === 'building' && !STRUCTURES[structId]) {
        STRUCTURES[structId] = {
          id: structId, name: card.name, bType: card.bType, w: card.w || 2, h: card.h || 2, hp: card.hp || 200,
          income: card.income || 0, wheatIncome: numVal(r.wheatIncome, structId === 'farm' ? 0.8 : (structId === 'estate' ? 2.0 : 0)),
          stoneIncome: numVal(r.stoneIncome, structId === 'quarry' ? 1.6 : 0),
          drawSpd: numVal(r.drawSpd, 0), opDrawSlow: numVal(r.opDrawSlow, 0),
          unit: card.unit || '', count: card.count || 1, interval: card.interval || 0,
          range: card.range || 0, dmg: card.dmg || 0, cd: card.cd || 1.0, splash: card.splash || 0,
          healPerSec: structId === 'sanctum' ? 20 : (structId === 'shrine' ? 11 : 0),
          healLvlBonus: 6, healRadius: structId === 'sanctum' ? 155 : 120,
          adjGold: structId === 'windmill' ? 0.45 : 0, adjDmg: structId === 'sanctum' ? 0.35 : (structId === 'forge' ? 0.30 : 0),
          adjArmor: structId === 'forge' ? 2 : 0, adjSpawn: structId === 'clockwork' ? 0.35 : 0,
          tauntRadius: structId === 'wall' ? 135 : 0, veinHalf: structId === 'mine',
          workerUnit: structId === 'forge' ? 'blacksmith' : (structId === 'quarry' ? 'miner' : ((structId === 'farm' || structId === 'estate') ? 'farmer' : '')),
          workerCount: structId === 'forge' ? 1 : (structId === 'quarry' ? 2 : 3), sprite: card.sprite,
          projColor: r.projColor || '', projSize: numVal(r.projSize, 0), projSpd: numVal(r.projSpd, 0),
          burnDps: numVal(r.burnDps, 0), burnDur: numVal(r.burnDur, 0),
          chain: numVal(r.chain, 0), chainRange: numVal(r.chainRange, 130), chainMult: numVal(r.chainMult, 0.75)
        };
      }
      const sq = Math.max(0, Math.floor(numVal(r.starterQty, 0)));
      for (let i = 0; i < sq; i++) STARTER_DECK.push(card.id);
      const sw = numVal(r.shopWeight, 0);
      if (sw > 0) SHOP_WEIGHTS.push([card.id, sw]);
      if (boolVal(r.chest)) CHEST_POOL.push(card.id);
    }

    UNIT_LIST = Object.keys(UNITS); UNIT_IDX = Object.fromEntries(UNIT_LIST.map((k, i) => [k, i]));
    BLDG_LIST = Object.keys(STRUCTURES); BLDG_IDX = Object.fromEntries(BLDG_LIST.map((k, i) => [k, i]));
    if (ART.registerSprites) {
      ART.registerSprites([...Object.values(UNITS).map(u => u.sprite), ...Object.values(STRUCTURES).map(s => s.sprite), ...Object.values(CARDS).map(c => c.sprite)]);
    }
  }

  function mulberry32(a) {
    return function() {
      let t = a += 0x6D2B79F5;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rng = Math.random) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  function rollShop() {
    const early = !state || state.time < 60;
    let pool = early ? SHOP_WEIGHTS.filter(([id]) => CARDS[id] && CARDS[id].kind !== 'unit') : SHOP_WEIGHTS.filter(([id]) => !!CARDS[id]);
    if (!pool.length) pool = SHOP_WEIGHTS.filter(([id]) => !!CARDS[id]);
    if (!pool.length) return Object.keys(CARDS)[0] || null;
    const tot = pool.reduce((s, [,w]) => s + w, 0);
    let r = Math.random() * tot;
    for (const [id, w] of pool) { r -= w; if (r <= 0) return id; }
    return pool[0][0];
  }

  function generateProceduralMap(seed) {
    const rng = mulberry32(seed | 0);
    const MC = 4, OX = 3, OY = 2, MW = 91, MH = 60;
    const mLand = Array.from({ length: MH }, () => Array(MW).fill(false));
    const mHeight = Array.from({ length: MH }, () => Array(MW).fill(2));
    const mDepth = Array.from({ length: MH }, () => Array(MW).fill(2));

    const land = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    const rocks = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    const water = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    const roads = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    const heights = Array.from({ length: ROWS }, () => Array(COLS).fill(2));
    const depths = Array.from({ length: ROWS }, () => Array(COLS).fill(2));

    const makeSymNoise = (cell) => {
      const gw = Math.ceil(MW / cell) + 2, gh = Math.ceil(MH / cell) + 2;
      const g = Array.from({ length: gh }, () => Array.from({ length: gw }, () => rng()));
      const sample = (x, y) => {
        const fx = x / cell, fy = y / cell, ix = Math.floor(fx), iy = Math.floor(fy);
        const tx = fx - ix, ty = fy - iy, ux = tx * tx * (3 - 2 * tx), uy = ty * ty * (3 - 2 * ty);
        const a = g[iy][ix] * (1 - ux) + g[iy][ix + 1] * ux;
        const b = g[iy + 1][ix] * (1 - ux) + g[iy + 1][ix + 1] * ux;
        return a * (1 - uy) + b * uy;
      };
      return (x, y) => 0.5 * (sample(x, y) + sample(MW - 1 - x, MH - 1 - y));
    };

    const nLow = makeSymNoise(11), nMid = makeSymNoise(5), nElev = makeSymNoise(8);
    const symNoise = (x, y) => nLow(x, y) * 0.68 + nMid(x, y) * 0.32;

    const setMSym = (mx, my, h = 2, d = 2) => {
      for (const [x, y] of [[mx, my], [MW - 1 - mx, MH - 1 - my]]) {
        if (x >= 1 && x < MW - 1 && y >= 1 && y < MH - 1) { mLand[y][x] = true; mHeight[y][x] = h; mDepth[y][x] = d; }
      }
    };
    const stampMRect = (cx, cy, rx, ry, h = 2) => {
      for (let y = cy - ry; y <= cy + ry; y++) for (let x = cx - rx; x <= cx + rx; x++) setMSym(x, y, h, 2 + Math.floor(rng() * 3));
    };

    const arch = Math.floor(rng() * 4), highVoid = rng() < 0.22;
    const voidThresh = highVoid ? (0.50 + rng() * 0.06) : (arch === 0 ? 0.32 : arch === 1 ? 0.36 : arch === 2 ? 0.40 : 0.43) + rng() * 0.05;
    const b1x = 12 + Math.floor(rng() * 7), b1y = 14 + Math.floor(rng() * 32);

    for (let y = 2; y < MH - 2; y++) for (let x = 2; x < MW - 2; x++) {
      const nx = Math.abs(x - MW / 2) / (MW * 0.48), ny = Math.abs(y - MH / 2) / (MH * 0.48);
      const edgeFalloff = Math.max(0, (nx * nx + ny * ny - 0.72) * 0.55);
      let score = symNoise(x, y) - edgeFalloff;
      if (arch === 1) { const dc = Math.hypot((x - MW / 2) / 16, (y - MH / 2) / 13); if (dc < 1.1) score += (1.1 - dc) * 0.25; }
      else if (arch === 2) score += (nMid(x, y) - 0.5) * 0.14;
      if (score >= voidThresh) setMSym(x, y, 2, 1 + Math.floor(rng() * 3));
    }

    stampMRect(b1x, b1y, 4, 4, 2);

    const roadPts = [];
    const carveCorridor = (x0, y0, x1, y1, amp, ph, rad) => {
      const steps = 40, pts = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const cx = Math.round(x0 + (x1 - x0) * t);
        const cy = Math.round(y0 + (y1 - y0) * t + Math.sin(t * Math.PI * 2 + ph) * amp * Math.sin(t * Math.PI));
        pts.push([cx, cy]);
        for (let oy = -rad; oy <= rad; oy++) for (let ox = -rad; ox <= rad; ox++) {
          if (Math.abs(ox) + Math.abs(oy) <= rad + 1) setMSym(cx + ox, cy + oy, 2, 2 + Math.floor(rng() * 2));
        }
      }
      roadPts.push(pts);
    };

    const wpTopY = 9 + Math.floor(rng() * 10), wpMidY = Math.round(MH / 2 + (rng() - 0.5) * 14);
    const wpMidX = Math.round(MW * (0.36 + rng() * 0.12)), laneW = highVoid ? 2 : 3;
    carveCorridor(b1x, b1y, wpMidX, wpTopY, 2.5, rng() * 6, laneW);
    carveCorridor(wpMidX, wpTopY, MW - 1 - b1x, MH - 1 - b1y, 2.8, rng() * 6, laneW);
    carveCorridor(b1x, b1y, Math.floor(MW / 2), wpMidY, 3.2, rng() * 6, laneW);
    carveCorridor(wpMidX, wpTopY + 2, wpMidX + Math.floor((rng() - 0.5) * 8), MH - 1 - wpTopY - 2, 2.0, rng() * 6, 2);

    const islands = [];
    for (let tries = 0; tries < 60 && islands.length < 2; tries++) {
      const ix = 16 + Math.floor(rng() * 30), iy = 7 + Math.floor(rng() * (MH - 14));
      let clear = true;
      for (let y = iy - 5; y <= iy + 5 && clear; y++) for (let x = ix - 5; x <= ix + 5; x++) {
        if (y < 2 || y >= MH - 2 || x < 2 || x >= MW - 2 || mLand[y]?.[x]) { clear = false; break; }
      }
      if (!clear) continue;
      stampMRect(ix, iy, 2 + Math.floor(rng() * 2), 2, 2);
      islands.push({ mx: ix, my: iy }, { mx: MW - 1 - ix, my: MH - 1 - iy });
    }

    const compId = Array.from({ length: MH }, () => Array(MW).fill(-1)), compCells = [];
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      if (!mLand[y][x] || compId[y][x] !== -1) continue;
      const cid = compCells.length, q = [[x, y]]; compId[y][x] = cid;
      for (let qi = 0; qi < q.length; qi++) {
        const [cx, cy] = q[qi];
        for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx >= 0 && nx < MW && ny >= 0 && ny < MH && mLand[ny][nx] && compId[ny][nx] === -1) { compId[ny][nx] = cid; q.push([nx, ny]); }
        }
      }
      compCells.push(q);
    }
    const p1Cid = compId[b1y][b1x], p2Cid = compId[MH - 1 - b1y][MW - 1 - b1x];
    for (let cid = 0; cid < compCells.length; cid++) {
      if (cid !== p1Cid && cid !== p2Cid && compCells[cid].length < 20) {
        for (const [cx, cy] of compCells[cid]) mLand[cy][cx] = false;
      }
    }

    const elevThresh = 0.62 + rng() * 0.08;
    for (let y = 2; y < MH - 2; y++) for (let x = 2; x < MW - 2; x++) {
      if (!mLand[y][x]) continue;
      if (Math.hypot(x - b1x, y - b1y) < 7 || Math.hypot(x - (MW - 1 - b1x), y - (MH - 1 - b1y)) < 7) continue;
      if (nElev(x, y) >= elevThresh) { mHeight[y][x] = 4; mDepth[y][x] = 3; }
    }
    for (let y = 2; y < MH - 2; y++) for (let x = 2; x < MW - 2; x++) {
      if (!mLand[y][x] || mHeight[y][x] !== 4) continue;
      let same = 0;
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) if (mLand[y + dy]?.[x + dx] && mHeight[y + dy][x + dx] === 4) same++;
      if (same < 2) mHeight[y][x] = 2;
    }
    for (let y = 2; y < MH - 2; y++) for (let x = 2; x < MW - 2; x++) {
      if (!mLand[y][x] || mHeight[y][x] !== 2) continue;
      const adjHigh = [[1,0],[-1,0],[0,1],[0,-1]].some(([dx, dy]) => mLand[y + dy]?.[x + dx] && mHeight[y + dy][x + dx] === 4);
      if (adjHigh && ((x + y) % 5 === 0 || (x % 6 === 0 && y % 6 <= 1))) setMSym(x, y, 3, 2);
    }

    for (let my = 0; my < MH; my++) for (let mx = 0; mx < MW; mx++) {
      if (!mLand[my][mx]) continue;
      for (let dy = 0; dy < MC; dy++) for (let dx = 0; dx < MC; dx++) {
        const gx = OX + mx * MC + dx, gy = OY + my * MC + dy;
        if (gx >= 0 && gx < COLS && gy >= 0 && gy < ROWS) { land[gy][gx] = true; heights[gy][gx] = mHeight[my][mx]; depths[gy][gx] = mDepth[my][mx]; }
      }
    }

    const paintRoadSym = (gx, gy, rad = 2) => {
      for (const [cx, cy] of [[gx, gy], [COLS - 1 - gx, ROWS - 1 - gy]]) {
        for (let oy = -rad; oy <= rad; oy++) for (let ox = -rad; ox <= rad; ox++) {
          const x = cx + ox, y = cy + oy;
          if (x >= 2 && x < COLS - 2 && y >= 2 && y < ROWS - 2 && land[y][x]) {
            roads[y][x] = true; if (heights[y][x] === 4) heights[y][x] = 3;
          }
        }
      }
    };
    for (const pts of roadPts) {
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = OX + pts[i][0] * MC + 2, ay = OY + pts[i][1] * MC + 2;
        const bx = OX + pts[i + 1][0] * MC + 2, by = OY + pts[i + 1][1] * MC + 2;
        const st = Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1);
        for (let s = 0; s <= st; s++) paintRoadSym(Math.round(ax + (bx - ax) * (s / st)), Math.round(ay + (by - ay) * (s / st)), 2);
      }
    }

    const p1Start = { gx: OX + b1x * MC + 2, gy: OY + b1y * MC + 2 };
    const p2Start = { gx: COLS - 1 - p1Start.gx, gy: ROWS - 1 - p1Start.gy };
    const riverCount = 1 + Math.floor(rng() * 2);
    for (let rIdx = 0; rIdx < riverCount; rIdx++) {
      let wx = OX + (22 + Math.floor(rng() * 42)) * MC, wy = OY + (10 + Math.floor(rng() * 40)) * MC;
      const ang0 = rng() * Math.PI * 2;
      for (let s = 0; s < 30; s++) {
        const a = ang0 + Math.sin(s * 0.35) * 0.9; wx += Math.cos(a) * 3.2; wy += Math.sin(a) * 3.2;
        const gx = Math.round(wx), gy = Math.round(wy);
        if (Math.hypot(gx - p1Start.gx, gy - p1Start.gy) < 22 || Math.hypot(gx - p2Start.gx, gy - p2Start.gy) < 22) continue;
        for (const [cx, cy] of [[gx, gy], [COLS - 1 - gx, ROWS - 1 - gy]]) {
          for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) {
            const x = cx + ox, y = cy + oy;
            if (x >= 2 && x < COLS - 2 && y >= 2 && y < ROWS - 2 && land[y][x] && !roads[y][x] && ox * ox + oy * oy <= 5) {
              water[y][x] = true; if (heights[y][x] >= 2) heights[y][x] = Math.max(0, heights[y][x] - 1);
            }
          }
        }
      }
    }

    const towers = [];
    const towerOk = (gx, gy) => {
      if (gx < 10 || gx >= COLS - 14 || gy < 10 || gy >= ROWS - 14) return false;
      if (Math.hypot(gx - p1Start.gx, gy - p1Start.gy) < 26 || Math.hypot(gx - p2Start.gx, gy - p2Start.gy) < 26) return false;
      if (towers.some(t => Math.hypot(t.gx - gx, t.gy - gy) < 28)) return false;
      const baseH = heights[gy][gx];
      for (let y = gy; y < gy + 4; y++) for (let x = gx; x < gx + 4; x++) {
        if (!land[y][x] || water[y][x] || roads[y][x] || heights[y][x] !== baseH) return false;
      }
      let validRing = 0;
      for (let y = gy - 4; y < gy + 8; y++) for (let x = gx - 4; x < gx + 8; x++) {
        if (x >= gx && x < gx + 4 && y >= gy && y < gy + 4) continue;
        if (land[y]?.[x] && !water[y][x] && !rocks[y][x] && heights[y][x] === baseH) validRing++;
      }
      return validRing >= 103;
    };
    const addTowerPair = (gx, gy) => {
      const mx = COLS - 4 - gx, my = ROWS - 4 - gy;
      if (!towerOk(gx, gy) || Math.hypot(gx - mx, gy - my) < 26) return false;
      towers.push({ gx, gy, w:4, h:4 }, { gx:mx, gy:my, w:4, h:4 });
      return true;
    };
    for (const isl of islands.slice(0, 1)) addTowerPair(OX + isl.mx * MC - 2, OY + isl.my * MC - 2);
    for (let tries = 0; tries < 280 && towers.length < 10; tries++) addTowerPair(14 + Math.floor(rng() * (COLS / 2 - 14)), 14 + Math.floor(rng() * (ROWS - 28)));

    const veins = [];
    const veinOk = (gx, gy) => {
      if (gx < 8 || gx >= COLS - 12 || gy < 8 || gy >= ROWS - 12) return false;
      if (Math.hypot(gx - p1Start.gx, gy - p1Start.gy) < 12 || Math.hypot(gx - p2Start.gx, gy - p2Start.gy) < 12) return false;
      if (towers.some(t => gx <= t.gx + 7 && gx + 3 >= t.gx - 4 && gy <= t.gy + 7 && gy + 3 >= t.gy - 4)) return false;
      if (veins.some(v => Math.hypot(v.gx - gx, v.gy - gy) < 22)) return false;
      const baseH = heights[gy + 1][gx + 1];
      for (let y = gy - 1; y < gy + 4; y++) for (let x = gx - 1; x < gx + 4; x++) {
        if (!land[y]?.[x] || water[y][x] || roads[y][x] || heights[y][x] !== baseH) return false;
      }
      return true;
    };
    const addVeinPair = (gx, gy) => {
      const mx = COLS - 3 - gx, my = ROWS - 3 - gy;
      if (!veinOk(gx, gy) || Math.hypot(gx - mx, gy - my) < 18) return false;
      veins.push({ gx, gy, w:3, h:3 }, { gx:mx, gy:my, w:3, h:3 });
      return true;
    };
    for (let tries = 0; tries < 60 && veins.length < 4; tries++) addVeinPair(p1Start.gx - 18 + Math.floor(rng() * 36), p1Start.gy - 28 + Math.floor(rng() * 56));
    for (const isl of islands) { if (veins.length >= 16) break; addVeinPair(OX + isl.mx * MC + 4, OY + isl.my * MC - 2); }
    for (let tries = 0; tries < 280 && veins.length < 16; tries++) addVeinPair(14 + Math.floor(rng() * (COLS / 2 - 14)), 14 + Math.floor(rng() * (ROWS - 28)));

    for (let tries = 0; tries < 85; tries++) {
      const rx = 14 + Math.floor(rng() * (COLS / 2 - 14)), ry = 12 + Math.floor(rng() * (ROWS - 24));
      const rw = 2 + Math.floor(rng() * 3) * 2, rh = 2 + Math.floor(rng() * 3) * 2;
      if (Math.hypot(rx - p1Start.gx, ry - p1Start.gy) < 22) continue;
      if (towers.some(t => rx <= t.gx + 8 && rx + rw >= t.gx - 4 && ry <= t.gy + 8 && ry + rh >= t.gy - 4)) continue;
      if (veins.some(v => rx <= v.gx + 5 && rx + rw >= v.gx - 2 && ry <= v.gy + 5 && ry + rh >= v.gy - 2)) continue;
      let bad = false;
      for (let y = ry - 1; y <= ry + rh && !bad; y++) for (let x = rx - 1; x <= rx + rw; x++) {
        if (!land[y]?.[x] || water[y][x] || roads[y][x]) { bad = true; break; }
      }
      if (bad) continue;
      for (const [cx, cy] of [[rx, ry], [COLS - rx - rw, ROWS - ry - rh]]) {
        for (let y = cy; y < cy + rh; y++) for (let x = cx; x < cx + rw; x++) if (land[y]?.[x] && !roads[y][x]) rocks[y][x] = true;
      }
    }

    return { cols: COLS, rows: ROWS, land, rocks, water, roads, heights, depths, veins, towers, p1: p1Start, p2: p2Start };
  }

  function resizeCanvas() {
    const wrap = document.getElementById('wrap');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    viewW = wrap.clientWidth || 1200; viewH = wrap.clientHeight || 600;
    const pw = Math.round(viewW * dpr), ph = Math.round(viewH * dpr);
    if (cvs.width !== pw || cvs.height !== ph) { cvs.width = pw; cvs.height = ph; return true; }
    return false;
  }

  function clampCam() {
    if (!worldSz.w) return;
    const vw = viewW / cam.zoom, vh = viewH / cam.zoom;
    cam.x = Math.max(-140, Math.min(Math.max(0, worldSz.w - vw + 140), cam.x));
    cam.y = Math.max(-120, Math.min(Math.max(0, worldSz.h - vh + 120), cam.y));
  }

  function spawnChest() {
    if (state.chests.length >= 2) return;
    for (let i = 0; i < 60; i++) {
      const gx = Math.floor(10 + Math.random() * (COLS - 20)), gy = Math.floor(10 + Math.random() * (ROWS - 20));
      if (state.land[gy]?.[gx] && !state.rocks[gy][gx] && !state.water[gy][gx] && !getBldgAt(gx, gy) && !getTowerAt(gx, gy)) {
        const cx = (gx + 0.5) * TILE, cy = (gy + 0.5) * TILE;
        state.chests.push({ id: state.nextId++, x: cx, y: cy });
        addRing(cx, cy, 2.2, '#f5c451');
        return;
      }
    }
  }

  function spawnWildlife(kind) {
    const def = UNITS[kind]; if (!def) return;
    for (let i = 0; i < 40; i++) {
      const gx = 12 + Math.floor(Math.random() * Math.max(10, COLS - 24)), gy = 12 + Math.floor(Math.random() * Math.max(10, ROWS - 24));
      if (state.land[gy]?.[gx] && !state.rocks[gy][gx] && !state.water[gy][gx] && !getBldgAt(gx, gy) && !getTowerAt(gx, gy)) {
        const wx = (gx + 0.5) * TILE, wy = (gy + 0.5) * TILE;
        state.units.push({
          id: state.nextId++, owner: 3, unitId: kind, x: wx, y: wy, homeX: wx, homeY: wy,
          hp: def.hp, maxHp: def.hp, oh: 0, dmg: def.dmg, armor: def.armor,
          atkCd: 0, bannerTimer: 0, slowTimer: 0, burnTimer: 0, burnDps: 0, burnTick: 0, burnOwner: 0,
          charmTimer: 0, charmOrigOwner: 0, inWater: false, onRoad: false,
          facing: Math.random() < 0.5 ? 1 : -1, walkPhase: Math.random() * 6, order: null, fleeTimer: 0, aggroId: null, wanderTimer: Math.random() * 3
        });
        return;
      }
    }
  }

  function makePlayerState() {
    const deck = STARTER_DECK.length ? shuffle(STARTER_DECK) : Object.keys(CARDS).slice(0, 10);
    return {
      drawPile: deck, discardPile: [], hand: [], drawTimer: 0,
      shop: [rollShop(), rollShop(), rollShop(), rollShop()].filter(Boolean),
      drawCount: deck.length, discCount: 0, pendingChest: null
    };
  }

  function placeNear(owner, structId, gx, gy) {
    if (placeBuilding(owner, structId, gx, gy, true)) return true;
    for (let rad = 1; rad <= 12; rad++) {
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        if (Math.abs(dx) !== rad && Math.abs(dy) !== rad) continue;
        if (placeBuilding(owner, structId, gx + dx, gy + dy, true)) return true;
      }
    }
    return false;
  }

  function initGame(mode = null, seedOverride = null) {
    state = null; pvpMode = mode;
    myId = pvpMode === 'guest' ? 2 : 1; opId = myId === 1 ? 2 : 1;
    if (ART.setLocalOwner) ART.setLocalOwner(myId);

    const diff = document.getElementById('ai-diff').value || 'chill';
    const prof = AI_PROFILES[diff];
    dragCard = null; shopOpen = false; chestOpen = false; netEvents = []; paused = false; speedMult = 1;
    rematch = { me:false, op:false };
    const againBtn = document.getElementById('b-again');
    againBtn.disabled = false;
    againBtn.textContent = pvpMode ? 'Play Again (Rematch)' : 'Play Again';

    ['b-pause','b-1x','b-2x','ai-diff'].forEach(id => { const el = document.getElementById(id); if (el) el.disabled = !!pvpMode; });
    document.getElementById('b-pause').classList.remove('active');
    document.getElementById('b-1x').classList.add('active');
    document.getElementById('b-2x').classList.remove('active');
    document.getElementById('b-pvp').textContent = pvpMode ? `⚔ PvP (${NET.getCode()})` : '⚔ PvP';
    document.getElementById('b-pvp-leave').style.display = pvpMode ? 'inline-block' : 'none';
    ['ghost','shop-modal','chest-modal','overlay'].forEach(id => document.getElementById(id).style.display = 'none');

    matchSeed = seedOverride !== null ? seedOverride : Math.floor(Math.random() * 2147483647);
    const map = generateProceduralMap(matchSeed);
    COLS = map.cols; ROWS = map.rows; WW = COLS * TILE; WH = ROWS * TILE;
    const { land, rocks, water, roads, heights, depths, veins, towers: rawTowers, p1: p1Start, p2: p2Start } = map;

    const mapRng = mulberry32(matchSeed ^ 0x9e3779b9);
    const shuffledBonuses = shuffle(Object.keys(TOWER_DEFS), mapRng);
    const mapTowers = rawTowers.map((t, i) => {
      const bKey = shuffledBonuses[i % shuffledBonuses.length], td = TOWER_DEFS[bKey];
      return { id:i+1, gx:t.gx, gy:t.gy, w:t.w||4, h:t.h||4, rad:4, p1:false, p2:false, bonus:bKey, name:td.name, desc:td.desc };
    });

    state = {
      time: 0, over: false, diff, seed: matchSeed, land, rocks, water, roads, heights, depths,
      terrainProps: ART.buildProps(COLS, ROWS, land, rocks),
      gold: { 1: 75, 2: pvpMode ? 75 : prof.startGold },
      income: { 1: 0.6, 2: pvpMode ? 0.6 : prof.baseInc },
      wheat: { 1: 0, 2: 0 }, wheatInc: { 1: 0, 2: 0 },
      stone: { 1: 0, 2: 0 }, stoneInc: { 1: 0, 2: 0 }, stoneTick: 0,
      towerBonus: { 1: 0, 2: 0 }, peaceful: { 1: false, 2: false }, drawMult: { 1: 1, 2: 1 },
      bonuses: {
        1:{ dmg:1, gold:1, siege:1, spawn:1, move:1, armor:0, hpMult:1, atkSpd:1, range:1, regen:0, drawSpd:1, overheal:0, bounty:1, thorns:0 },
        2:{ dmg:1, gold:1, siege:1, spawn:1, move:1, armor:0, hpMult:1, atkSpd:1, range:1, regen:0, drawSpd:1, overheal:0, bounty:1, thorns:0 }
      },
      veins, mapTowers, chests: [], chestTimer: 60, wildTimer: 25,
      buildings: [], units: [], projectiles: [], effects: [],
      p: { 1: makePlayerState(), 2: makePlayerState() },
      aiPlayTimer: 2.0, aiShopTimer: prof.shopInt, selectedUnits: new Set(), nextId: 1
    };

    if (pvpMode !== 'guest') {
      for (let i = 0; i < 4; i++) { drawCardToHand(1, false); drawCardToHand(2, false); }
      const pickBldg = (pref, bType) => STRUCTURES[pref] ? pref : Object.keys(STRUCTURES).find(k => STRUCTURES[k].bType === bType);
      const stB = pickBldg('barracks', 'barracks') || Object.keys(STRUCTURES)[0];
      const stE = pickBldg('farm', 'econ');
      const stT = pickBldg('watchtower', 'support');
      if (stB) { placeNear(1, stB, p1Start.gx, p1Start.gy); placeNear(2, stB, p2Start.gx, p2Start.gy); }
      if (stE) { placeNear(1, stE, p1Start.gx - 5, p1Start.gy - 8); placeNear(2, stE, p2Start.gx + 5, p2Start.gy - 8); }
      if (stT) { placeNear(1, stT, p1Start.gx + 8, p1Start.gy + 1); if (pvpMode === 'host' || prof.startTower) placeNear(2, stT, p2Start.gx - 6, p2Start.gy + 1); }
      if (UNITS.deer)  for (let i = 0; i < 8; i++) spawnWildlife('deer');
      if (UNITS.bear)  for (let i = 0; i < 5; i++) spawnWildlife('bear');
      if (UNITS.dryad) for (let i = 0; i < 4; i++) spawnWildlife('dryad');
      if (pvpMode === 'host') NET.send({ type:'SEED', seed: matchSeed });
    }

    worldSz = ART.getWorldSize(COLS, ROWS);
    if (ART.setHeights) ART.setHeights(heights, depths);
    terrainCvs = ART.buildTerrain(COLS, ROWS, land, rocks, water, state.veins, roads, heights, depths);
    resizeCanvas(); cam.zoom = 1.85;
    const anchor = myId === 1 ? p1Start : p2Start;
    const p0 = isoPos(anchor.gx + 2, anchor.gy + 2, getHeight(anchor.gx + 2, anchor.gy + 2));
    cam.x = p0.x - (viewW / cam.zoom) * (myId === 1 ? 0.35 : 0.65);
    cam.y = p0.y - (viewH / cam.zoom) * 0.5;
    clampCam();
    flow.timer = 0;
    if (pvpMode !== 'guest') recomputeFlow();
    renderHUD();
  }

  function giveCardToHand(owner, id) {
    if (!CARDS[id]) return;
    const ps = state.p[owner];
    if (ps.hand.length >= MAX_HAND) {
      ps.discardPile.push(id);
      if (owner === myId) addText(state.buildings.find(b=>b.owner===myId)?.x || WW/2, state.buildings.find(b=>b.owner===myId)?.y || WH/2, 'HAND 15 - BURNED!', '#fb7185');
      return;
    }
    ps.hand.push(id);
    if (owner === myId) renderHUD();
  }

  function drawCardToHand(owner, animate = true, ignoreSoftCap = false) {
    const ps = state.p[owner];
    if (!ignoreSoftCap && ps.hand.length >= SOFT_HAND) return false;
    if (ps.drawPile.length === 0) {
      if (ps.discardPile.length === 0) return false;
      ps.drawPile = shuffle(ps.discardPile); ps.discardPile = [];
    }
    const cid = ps.drawPile.pop();
    if (!CARDS[cid]) return false;
    if (ps.hand.length >= MAX_HAND) { ps.discardPile.push(cid); if (owner === myId) sfxUI('draw'); return false; }
    ps.hand.push(cid);
    if (animate) {
      if (owner === myId) { flyDrawAnim(cid); sfxUI('draw'); }
      else if (pvpMode === 'host' && owner === 2) netEvents.push({ t:'draw', id:cid });
    }
    if (owner === myId) renderHUD();
    return true;
  }

  function flyDrawAnim(cid) {
    const c = CARDS[cid]; if (!c) return;
    const side = document.getElementById('hud-side').getBoundingClientRect();
    const rowEl = document.getElementById('hand-row').getBoundingClientRect();
    const tx = Math.min(window.innerWidth - 150, rowEl.left + (state.p[myId].hand.length - 1) * 144);
    const el = document.createElement('div');
    el.className = 'fly-card';
    el.innerHTML = `<div style="color:var(--cyn)">DRAW</div><div>${c.name}</div>`;
    el.style.left = side.left + 'px'; el.style.top = (side.top - 30) + 'px';
    document.body.appendChild(el);
    requestAnimationFrame(() => { el.style.transform = `translate(${tx - side.left}px, ${rowEl.top - (side.top - 30) + 20}px) scale(0.95)`; el.style.opacity = '0.2'; });
    setTimeout(() => el.remove(), 560);
  }

  const isBlocked = (gx, gy) => gx < 0 || gx >= COLS || gy < 0 || gy >= ROWS || !state.land[gy][gx] || state.rocks[gy][gx];
  const isWater = (gx, gy) => gx >= 0 && gx < COLS && gy >= 0 && gy < ROWS && state.water[gy][gx];
  const isRoad = (gx, gy) => gx >= 0 && gx < COLS && gy >= 0 && gy < ROWS && !!state.roads?.[gy]?.[gx];
  const canStepHeight = (gx0, gy0, gx1, gy1) => !isBlocked(gx1, gy1) && Math.abs(getHeight(gx1, gy1) - getHeight(gx0, gy0)) <= 1;
  const inRect = (gx, gy, r) => gx >= r.gx && gx < r.gx + r.w && gy >= r.gy && gy < r.gy + r.h;
  const isVein = (gx, gy) => state.veins.some(v => inRect(gx, gy, v));
  const getBldgAt = (gx, gy) => state.buildings.find(b => inRect(gx, gy, b));
  const getTowerAt = (gx, gy) => state.mapTowers.find(t => inRect(gx, gy, t));
  const rectsNear = (a, b, pad) => a.gx <= b.gx + b.w - 1 + pad && a.gx + a.w - 1 >= b.gx - pad && a.gy <= b.gy + b.h - 1 + pad && a.gy + a.h - 1 >= b.gy - pad;
  const mineOnVein = (foot) => state.veins.some(v => rectsNear(foot, v, 0));

  function findOpenSpot(wx, wy) {
    const gx = Math.floor(wx / TILE), gy = Math.floor(wy / TILE);
    if (!isBlocked(gx, gy)) return { x: wx, y: wy };
    for (let rad = 1; rad <= 2; rad++) {
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        if (!isBlocked(gx + dx, gy + dy)) return { x: (gx + dx + 0.5) * TILE, y: (gy + dy + 0.5) * TILE };
      }
    }
    return null;
  }

  function canPlace(owner, structId, gx, gy) {
    const c = getStructDef(structId); if (!c) return { ok:false };
    const w = c.w || 2, h = c.h || 2, foot = { gx, gy, w, h };
    const baseH = getHeight(gx, gy);
    for (let y = gy; y < gy + h; y++) for (let x = gx; x < gx + w; x++) {
      if (isBlocked(x, y) || isWater(x, y) || getTowerAt(x, y) || getBldgAt(x, y)) return { ok:false };
      if (getHeight(x, y) !== baseH) return { ok:false };
      if (!c.veinHalf && structId !== 'mine' && isVein(x, y)) return { ok:false };
    }
    if (state.buildings.some(b => b.owner !== owner && rectsNear(foot, b, 4))) return { ok:false };
    return { ok:true };
  }

  function placeBuilding(owner, structId, gx, gy, free = false) {
    const c = getStructDef(structId); if (!c) return false;
    const chk = canPlace(owner, structId, gx, gy);
    if (!chk.ok) return false;
    const w = c.w || 2, h = c.h || 2, cx = (gx + w / 2) * TILE, cy = (gy + h / 2) * TILE, hp = c.hp || 200;
    const bObj = {
      id: state.nextId++, owner, cardId: structId, gx, gy, w, h, x: cx, y: cy, lvl: 1, hp, maxHp: hp, oh: 0,
      timer: c.interval ? c.interval * 0.35 : 0, atkCd: 0,
      dropT: free ? 1 : 0, dropDur: 0.28, landed: !!free
    };
    state.buildings.push(bObj);
    const wUnit = c.workerUnit || (structId === 'forge' ? 'blacksmith' : (structId === 'quarry' ? 'miner' : ((structId === 'farm' || structId === 'estate') ? 'farmer' : '')));
    const wCount = c.workerUnit ? (c.workerCount || 1) : (structId === 'forge' ? 1 : (structId === 'quarry' ? 2 : 3));
    if (wUnit && UNITS[wUnit]) {
      const sx = cx + (wCount === 1 ? (owner === 1 ? 28 : -28) : 0);
      for (let i = 0; i < wCount; i++) spawnUnit(owner, wUnit, sx, cy, { dmgMult:1, armor:0 }, bObj);
    }
    if (!free) { addRing(cx, cy, Math.max(w, h) * 0.75, owner === 1 ? '#5eead4' : '#fb7185'); sfxAt('spawn', cx, cy); }
    flow.timer = 0;
    return true;
  }

  function buildFlow(targetOwner) {
    const dist = new Int16Array(COLS * ROWS).fill(-1), q = new Int32Array(COLS * ROWS);
    let head = 0, tail = 0;
    for (const b of state.buildings) if (b.owner === targetOwner)
      for (let y = b.gy; y < b.gy + b.h; y++) for (let x = b.gx; x < b.gx + b.w; x++) {
        const idx = y * COLS + x; if (dist[idx] === -1) { dist[idx] = 0; q[tail++] = idx; }
      }
    while (head < tail) {
      const idx = q[head++], d = dist[idx], x = idx % COLS, y = (idx / COLS) | 0, h0 = state.heights[y][x];
      if (x+1 < COLS && state.land[y][x+1] && !state.rocks[y][x+1] && Math.abs(state.heights[y][x+1]-h0)<=1 && dist[idx+1] === -1) { dist[idx+1] = d+1; q[tail++] = idx+1; }
      if (x-1 >= 0   && state.land[y][x-1] && !state.rocks[y][x-1] && Math.abs(state.heights[y][x-1]-h0)<=1 && dist[idx-1] === -1) { dist[idx-1] = d+1; q[tail++] = idx-1; }
      if (y+1 < ROWS && state.land[y+1][x] && !state.rocks[y+1][x] && Math.abs(state.heights[y+1][x]-h0)<=1 && dist[idx+COLS] === -1) { dist[idx+COLS] = d+1; q[tail++] = idx+COLS; }
      if (y-1 >= 0   && state.land[y-1][x] && !state.rocks[y-1][x] && Math.abs(state.heights[y-1][x]-h0)<=1 && dist[idx-COLS] === -1) { dist[idx-COLS] = d+1; q[tail++] = idx-COLS; }
    }
    return dist;
  }
  function recomputeFlow() { flow[1] = buildFlow(2); flow[2] = buildFlow(1); }

  const adjBldgs = (b, fn) => state.buildings.filter(o => o.owner === b.owner && o.id !== b.id && rectsNear(b, o, 2) && (!fn || fn(o)));

  const SH_CELL = 80;
  let shCols = 0, shRows = 0, shBuckets = [];
  function buildSpatialGrid() {
    shCols = Math.ceil(WW / SH_CELL) + 1;
    shRows = Math.ceil(WH / SH_CELL) + 1;
    const total = shCols * shRows;
    if (shBuckets.length !== total) shBuckets = Array.from({ length: total }, () => []);
    else for (let i = 0; i < total; i++) shBuckets[i].length = 0;
    for (let i = 0; i < state.units.length; i++) {
      const u = state.units[i];
      const cx = Math.max(0, Math.min(shCols - 1, (u.x / SH_CELL) | 0));
      const cy = Math.max(0, Math.min(shRows - 1, (u.y / SH_CELL) | 0));
      shBuckets[cy * shCols + cx].push(i);
    }
  }
  function findNearestEnemyUnit(x, y, maxR, myOwner, skipWild = true) {
    const cx0 = Math.max(0, ((x - maxR) / SH_CELL) | 0), cx1 = Math.min(shCols - 1, ((x + maxR) / SH_CELL) | 0);
    const cy0 = Math.max(0, ((y - maxR) / SH_CELL) | 0), cy1 = Math.min(shRows - 1, ((y + maxR) / SH_CELL) | 0);
    let best = null, bestD2 = maxR * maxR;
    for (let cy = cy0; cy <= cy1; cy++) {
      const rowOff = cy * shCols;
      for (let cx = cx0; cx <= cx1; cx++) {
        const bkt = shBuckets[rowOff + cx];
        for (let k = 0; k < bkt.length; k++) {
          const e = state.units[bkt[k]];
          if (e.owner === myOwner || (skipWild && e.owner === 3)) continue;
          const dx = e.x - x, dy = e.y - y, d2 = dx * dx + dy * dy;
          if (d2 <= bestD2) { bestD2 = d2; best = e; }
        }
      }
    }
    return best;
  }

  function spawnUnit(owner, unitId, x, y, bonus = { dmgMult:1, armor:0 }, homeBldg = null) {
    const def = UNITS[unitId]; if (!def) return;
    const bns = state.bonuses[owner] || { hpMult:1, armor:0, overheal:0 };
    let ux = Math.max(TILE * 2, Math.min(WW - TILE * 2, x + (Math.random() - 0.5) * 22));
    let uy = Math.max(TILE * 2, Math.min(WH - TILE * 2, y + (Math.random() - 0.5) * 22));
    if (!def.flying && isBlocked(Math.floor(ux / TILE), Math.floor(uy / TILE))) { ux = x; uy = y; }
    const maxHp = Math.round(def.hp * (def.worker ? 1 : bns.hpMult));
    state.units.push({
      id: state.nextId++, owner, unitId, x: ux, y: uy, hp: maxHp, maxHp,
      oh: def.worker ? 0 : bns.overheal,
      dmg: Math.round(def.dmg * bonus.dmgMult), armor: def.armor + bonus.armor + (def.worker ? 0 : bns.armor),
      atkCd: Math.random() * 0.2, bannerTimer: 0, slowTimer: 0, burnTimer: 0, burnDps: 0, burnTick: 0, burnOwner: 0,
      charmTimer: 0, charmOrigOwner: 0, workCd: 0, inWater: false, onRoad: false,
      facing: owner === 1 ? 1 : -1, walkPhase: Math.random() * 6, order: null,
      homeId: homeBldg ? homeBldg.id : null, homeX: homeBldg ? homeBldg.x : ux, homeY: homeBldg ? homeBldg.y : uy,
      wanderX: ux, wanderY: uy, wanderTimer: Math.random() * 2
    });
  }

  function addDmgNum(t, dmg, isB, netEv = true) {
    const v = Math.round(dmg);
    if (v <= 0 || state.effects.length > 150) return;
    if (netEv && pvpMode === 'host' && netEvents.length < 24) netEvents.push({ t:'dmg', x:Math.round(t.x), y:Math.round(t.y), v, isB, own:t.owner });
    const scary = t.owner === myId;
    state.effects.push({
      type:'dmg', x: t.x + (Math.random() - 0.5) * 14, y: t.y + (Math.random() - 0.5) * 10, z: isB ? 22 : 10,
      vx: (Math.random() - 0.5) * 12, text: scary ? `-${v}` : `${v}`, color: scary ? '#ff2a43' : '#ffffff',
      scary, big: v >= 24, t: 0, dur: 0.65
    });
  }

  function spawnDust(x, y, netEv = true) {
    if (netEv && pvpMode === 'host') netEvents.push({ t:'dust', x:Math.round(x), y:Math.round(y) });
    for (let i = 0; i < 7; i++) {
      state.effects.push({
        type:'dust', x: x + (Math.random() - 0.5) * 34, y: y + (Math.random() - 0.5) * 24,
        vx: (Math.random() - 0.5) * 22, vy: -14 - Math.random() * 18, r: 7 + Math.random() * 8, t: 0, dur: 0.85 + Math.random() * 0.3
      });
    }
  }

  function applyBurn(u, dps, dur, attOwner = 0) {
    if (!u || u.hp <= 0 || dps <= 0 || dur <= 0) return;
    const def = UNITS[u.unitId];
    if (def && !def.flying && isWater(Math.floor(u.x / TILE), Math.floor(u.y / TILE))) return;
    u.burnDps = Math.max(u.burnDps || 0, dps);
    u.burnTimer = Math.max(u.burnTimer || 0, dur);
    if (attOwner === 1 || attOwner === 2) u.burnOwner = attOwner;
  }

  const addRing = (x, y, r, color, netEv = true, fill = null, dur = 0.45) => {
    state.effects.push({ type:'ring', x, y, r, color, fill, t:0, dur });
    if (netEv && pvpMode === 'host' && netEvents.length < 32) {
      netEvents.push({ t:'ring', x:Math.round(x), y:Math.round(y), r, col:color, ...(fill ? { f:fill, d:dur } : {}) });
    }
  };
  const addText = (x, y, text, color, netEv = true) => {
    state.effects.push({ type:'text', x, y, text, color, t:0, dur:1.0 });
    if (netEv && pvpMode === 'host') netEvents.push({ t:'txt', x:Math.round(x), y:Math.round(y), s:text, col:color });
  };
  const addBolt = (x1, y1, x2, y2, color = '#67e8f9', netEv = true) => {
    if (state.effects.length < 180) state.effects.push({ type:'bolt', x1, y1, x2, y2, color, t:0, dur:0.22 });
    if (netEv && pvpMode === 'host' && netEvents.length < 36) {
      netEvents.push({ t:'bolt', x1:Math.round(x1), y1:Math.round(y1), x2:Math.round(x2), y2:Math.round(y2), col:color });
    }
  };

  function triggerChainLightning(startTgt, isBStart, baseDmg, attOwner, chains = 2, range = 130, mult = 0.75) {
    if (!shCols) buildSpatialGrid();
    const hitIds = new Set([startTgt.id]);
    const shockWater = (src) => {
      if (!src || !src.inWater) return;
      let bolts = 0;
      for (const e of state.units) {
        if (e.owner === attOwner || e.owner === 3 || !e.inWater || UNITS[e.unitId]?.flying || hitIds.has(e.id)) continue;
        hitIds.add(e.id);
        applyDmg(e, baseDmg * mult, 'ranged', true, false, attOwner, false);
        if (bolts++ < 10) addBolt(src.x, src.y, e.x, e.y, '#38bdf8');
        else addRing(e.x, e.y, 0.75, '#38bdf8', true, '#38bdf8', 0.22);
      }
    };
    if (!isBStart) shockWater(startTgt);
    let cur = startTgt, curDmg = baseDmg;
    for (let step = 0; step < chains; step++) {
      curDmg *= mult;
      const cx0 = Math.max(0, ((cur.x - range) / SH_CELL) | 0), cx1 = Math.min(shCols - 1, ((cur.x + range) / SH_CELL) | 0);
      const cy0 = Math.max(0, ((cur.y - range) / SH_CELL) | 0), cy1 = Math.min(shRows - 1, ((cur.y + range) / SH_CELL) | 0);
      let next = null, bestD2 = range * range;
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
        for (const ui of shBuckets[cy * shCols + cx]) {
          const e = state.units[ui];
          if (e.owner === attOwner || e.owner === 3 || e.hp <= 0 || hitIds.has(e.id)) continue;
          const dx = e.x - cur.x, dy = e.y - cur.y, d2 = dx * dx + dy * dy;
          if (d2 <= bestD2) { bestD2 = d2; next = e; }
        }
      }
      if (!next) break;
      hitIds.add(next.id);
      addBolt(cur.x, cur.y, next.x, next.y, '#67e8f9');
      applyDmg(next, curDmg, 'ranged', true, false, attOwner, false);
      shockWater(next);
      cur = next;
    }
  }

  function applyCrater(wx, wy, rad, netEv = true, attOwner = 0) {
    if (netEv && pvpMode === 'host') netEvents.push({ t:'crater', x:Math.round(wx), y:Math.round(wy), r:Math.round(rad) });
    const gx0 = Math.max(2, Math.floor((wx - rad) / TILE) & ~1);
    const gx1 = Math.min(COLS - 4, Math.ceil((wx + rad) / TILE) | 1);
    const gy0 = Math.max(2, Math.floor((wy - rad) / TILE) & ~1);
    const gy1 = Math.min(ROWS - 4, Math.ceil((wy + rad) / TILE) | 1);
    const voided = new Set();
    let changed = false;

    for (let r = gy0; r <= gy1; r += 2) {
      for (let col = gx0; col <= gx1; col += 2) {
        if (Math.hypot((col + 1) * TILE - wx, (r + 1) * TILE - wy) > rad) continue;
        const pts = [[col, r], [col + 1, r], [col, r + 1], [col + 1, r + 1]];
        if (!pts.some(([x, y]) => state.land[y]?.[x])) continue;
        if (pts.some(([x, y]) => getBldgAt(x, y) || getTowerAt(x, y) || isVein(x, y))) continue;

        const maxZ = Math.max(getHeight(col, r), getHeight(col + 1, r), getHeight(col, r + 1), getHeight(col + 1, r + 1));
        if (maxZ > 2) {
          for (const [x, y] of pts) if (state.land[y]?.[x]) state.heights[y][x] = Math.max(2, state.heights[y][x] - 1);
        } else {
          for (const [x, y] of pts) {
            state.land[y][x] = false; state.water[y][x] = false;
            state.roads[y][x] = false; state.rocks[y][x] = false;
          }
          voided.add(`${col}_${r}`);
        }
        changed = true;
      }
    }
    if (!changed) return;
    if (voided.size && state.terrainProps) {
      state.terrainProps = state.terrainProps.filter(pr => !voided.has(`${pr.col}_${pr.r}`));
    }
    if (ART.invalidateArea) ART.invalidateArea(gx0, gy0, gx1, gy1);
    flow.timer = 0;

    if (pvpMode !== 'guest') {
      for (const u of state.units) {
        if (u.hp <= 0 || UNITS[u.unitId]?.flying) continue;
        const ugx = Math.floor(u.x / TILE), ugy = Math.floor(u.y / TILE);
        if (!state.land[ugy]?.[ugx]) {
          if (u.owner === 3 && (attOwner === 1 || attOwner === 2)) u.lastHitOwner = attOwner;
          u.hp = 0;
          addText(u.x, u.y, 'FELL!', '#fb7185');
        }
      }
    }
  }

// === PART 3 OF 3 ===
  function deployCard(owner, cardId, wx, wy, exactGx = null, exactGy = null) {
    const c = CARDS[cardId]; if (!c) return false;
    if (c.kind === 'building') {
      const sId = c.structure || cardId, sc = getStructDef(sId) || c;
      const gx = exactGx !== null ? exactGx : Math.floor(wx / TILE - ((sc.w || 2) - 1) / 2);
      const gy = exactGy !== null ? exactGy : Math.floor(wy / TILE - ((sc.h || 2) - 1) / 2);
      return placeBuilding(owner, sId, gx, gy);
    }
    if (c.kind === 'unit') {
      if (!UNITS[c.unit]) return false;
      let sx = wx, sy = wy;
      if (!UNITS[c.unit].flying) { const open = findOpenSpot(wx, wy); if (!open) return false; sx = open.x; sy = open.y; }
      for (let i = 0; i < (c.count || 1); i++) spawnUnit(owner, c.unit, sx, sy);
      addRing(sx, sy, 1.8, c.rare ? '#f5c451' : (c.titan ? '#c4b5fd' : '#67e8f9'));
      sfxAt(c.titan ? 'levelup' : 'spawn', sx, sy);
      return true;
    }
    if (c.kind === 'spell') {
      const rawEff = c.spellEffect || (cardId === 'pot_of_greed' ? 'draw' : (cardId === 'repair' ? 'repair' : (cardId === 'chronomancer' ? 'chrono' : (cardId === 'banner' ? 'buff' : 'damage'))));
      const effs = new Set(String(rawEff).toLowerCase().split(/[+|]/).map(s => s.trim()).filter(Boolean));
      const rad = c.radius || 90;

      if (effs.has('damage')) {
        const bCol = c.freeze ? '#67e8f9' : (c.burnDps ? '#fb923c' : '#fb7185');
        addRing(wx, wy, rad / TILE, bCol, true, bCol, 0.32);
        sfxAt(c.freeze ? 'frost' : 'boom', wx, wy);
        for (const u of state.units) if (u.owner !== owner && Math.hypot(u.x - wx, u.y - wy) <= rad) {
          applyDmg(u, c.dmg || 80, 'siege', true, false, owner, false);
          if (c.freeze) u.slowTimer = Math.max(u.slowTimer, c.freeze);
          if (c.burnDps > 0) applyBurn(u, c.burnDps, c.burnDur || 4, owner);
        }
        for (const b of state.buildings) if (b.owner !== owner && Math.hypot(b.x - wx, b.y - wy) <= rad) applyDmg(b, (c.dmg || 80) * 0.5, 'siege', true, true, owner, false);
      }
      if (effs.has('crater')) {
        if (!effs.has('damage')) { addRing(wx, wy, rad / TILE, '#d97706', true, '#78350f', 0.35); sfxAt('boom', wx, wy); }
        applyCrater(wx, wy, rad, true, owner);
      }
      if (effs.has('lightning')) {
        buildSpatialGrid();
        const tgt = findNearestEnemyUnit(wx, wy, rad, owner, true);
        addRing(wx, wy, rad / TILE, '#67e8f9'); sfxAt('frost', wx, wy);
        const dmg = c.dmg || 70;
        if (tgt) {
          addBolt(wx, wy, tgt.x, tgt.y, '#67e8f9');
          applyDmg(tgt, dmg, 'ranged', true, false, owner, false);
          triggerChainLightning(tgt, false, dmg, owner, c.chain || 2, c.chainRange || 130, c.chainMult || 0.75);
        } else if (isWater(Math.floor(wx / TILE), Math.floor(wy / TILE))) {
          triggerChainLightning({ id:-1, x:wx, y:wy, inWater:true }, false, dmg, owner, 0, c.chainRange || 130, c.chainMult || 0.75);
        }
      }
      if (effs.has('freeze') && !effs.has('damage')) {
        addRing(wx, wy, rad / TILE, '#67e8f9', true, '#67e8f9', 0.30); sfxAt('frost', wx, wy);
        for (const u of state.units) if (u.owner !== owner && Math.hypot(u.x - wx, u.y - wy) <= rad) u.slowTimer = Math.max(u.slowTimer, c.freeze || c.dur || 4);
      }
      if (effs.has('burn') && !(effs.has('damage') && c.burnDps > 0)) {
        if (!effs.has('damage')) { addRing(wx, wy, rad / TILE, '#fb923c', true, '#fb923c', 0.28); sfxAt('boom', wx, wy); }
        for (const u of state.units) if (u.owner !== owner && Math.hypot(u.x - wx, u.y - wy) <= rad) applyBurn(u, c.burnDps || 12, c.burnDur || c.dur || 5, owner);
      }
      if (effs.has('convert')) {
        addRing(wx, wy, rad / TILE, '#c084fc'); sfxAt('levelup', wx, wy);
        let cnt = 0;
        for (const u of state.units) if (u.owner !== owner && Math.hypot(u.x - wx, u.y - wy) <= rad) {
          if (!(u.charmTimer > 0)) u.charmOrigOwner = u.owner;
          u.owner = owner; u.charmTimer = c.dur ? c.dur : 0;
          u.order = null; u.aggroId = null; u.stallT = 0; u.facing = owner === 1 ? 1 : -1;
          state.selectedUnits.delete(u.id); cnt++;
        }
        if (cnt > 0) addText(wx, wy, `CONVERTED ${cnt}!`, '#c084fc');
      }
      if (effs.has('buff') || effs.has('chrono')) {
        addRing(wx, wy, rad / TILE, effs.has('chrono') ? '#c4b5fd' : '#f5c451'); sfxAt('levelup', wx, wy);
        for (const u of state.units) if (u.owner === owner && Math.hypot(u.x - wx, u.y - wy) <= rad) u.bannerTimer = Math.max(u.bannerTimer, c.dur || 8);
        if (effs.has('chrono')) for (const b of state.buildings) if (b.owner === owner) {
          const sd = getStructDef(b.cardId); if (sd?.bType === 'barracks') b.timer = sd.interval || 8;
        }
      }
      if (effs.has('repair')) {
        addRing(wx, wy, rad / TILE, '#4ade80'); sfxAt('heal', wx, wy);
        for (const b of state.buildings) if (b.owner === owner && Math.hypot(b.x - wx, b.y - wy) <= rad) b.hp = Math.min(b.maxHp, b.hp + (c.heal || 150));
      }
      if (effs.has('draw')) {
        const cnt = c.drawCount || 2;
        addRing(wx, wy, 1.4, '#4ade80'); addText(wx, wy, `+${cnt} CARDS!`, '#4ade80'); sfxAt('levelup', wx, wy);
        for (let i = 0; i < cnt; i++) drawCardToHand(owner, true, true);
      }
      return true;
    }
    return false;
  }

  function openChestModal(choices) {
    if (!choices || !choices.length) return;
    chestOpen = true; chestAutoTimer = pvpMode ? 12 : 0; sfxUI('chest');
    const row = document.getElementById('chest-row'); row.innerHTML = '';
    for (const id of choices) {
      const c = CARDS[id]; if (!c) continue;
      const div = document.createElement('div');
      div.className = `card t-${c.bType} t-rare`;
      div.innerHTML = `<div class="ctop"><span class="cname">${c.name}</span></div>`;
      const art = document.createElement('canvas'); art.className = 'art'; art.width = 124; art.height = 76; ART.paintCardArt(art, c);
      const tag = document.createElement('div'); tag.className = 'ctag'; tag.textContent = c.kind === 'building' ? `${c.w}×${c.h} Rare` : 'Rare Card';
      const desc = document.createElement('div'); desc.className = 'cdesc'; desc.textContent = c.desc;
      div.append(art, tag, desc);
      div.onclick = () => {
        sfxUI('buy');
        if (pvpMode === 'guest') NET.send({ type:'CHEST_PICK', id }); else giveCardToHand(1, id);
        chestOpen = false; document.getElementById('chest-modal').style.display = 'none';
      };
      row.appendChild(div);
    }
    document.getElementById('chest-modal').style.display = 'flex';
  }

  const clsMult = (a, d) => ((a==='swarm'&&(d==='ranged'||d==='siege'))||(a==='armored'&&d==='swarm')||(a==='ranged'&&d==='armored')) ? 1.35 : 1.0;

  function dealRaw(t, raw) {
    let rem = raw;
    if (t.oh > 0) { const ab = Math.min(t.oh, rem); t.oh -= ab; rem -= ab; }
    t.hp -= rem;
  }

  function applyDmg(t, raw, cls, ap, isB, attOwner = 0, playSfx = true, attUnit = null, burnDps = 0, burnDur = 0) {
    const bns = state.bonuses[attOwner] || { dmg:1, siege:1 };
    let d;
    if (isB) d = raw * bns.dmg * (cls==='siege'||cls==='titan' ? 1.65 : 1.0) * bns.siege;
    else { d = raw * bns.dmg * clsMult(cls, UNITS[t.unitId]?.cls || 'swarm'); if (!ap) d = Math.max(2, d - t.armor); }
    dealRaw(t, d); addDmgNum(t, d, isB);
    if (!isB) {
      if (attUnit && burnDps <= 0) { const aDef = UNITS[attUnit.unitId]; if (aDef && aDef.burnDps > 0) { burnDps = aDef.burnDps; burnDur = aDef.burnDur || 4; } }
      if (burnDps > 0) applyBurn(t, burnDps, burnDur || 4, attOwner);
    }
    if (!isB && t.owner === 3) {
      if (attOwner === 1 || attOwner === 2) t.lastHitOwner = attOwner;
      if (attUnit) { if (t.unitId === 'deer') t.fleeTimer = 3.5; else t.aggroId = attUnit.id; }
    }
    if (isB && attUnit && state.bonuses[t.owner]?.thorns > 0 && (UNITS[attUnit.unitId]?.range || 0) <= 40) {
      const refl = d * state.bonuses[t.owner].thorns;
      dealRaw(attUnit, refl); addDmgNum(attUnit, refl, false);
    }
    if (playSfx) sfxAt(cls === 'siege' || cls === 'titan' ? 'boom' : 'hit', t.x, t.y);
  }

  function clampGroundUnit(u, def, prevX = u.x, prevY = u.y) {
    if (def.flying) return;
    const pgx = Math.floor(prevX / TILE), pgy = Math.floor(prevY / TILE);
    const gx0 = Math.floor(u.x / TILE), gy0 = Math.floor(u.y / TILE);
    const cliff = (nx, ny) => isBlocked(nx, ny) || (!isBlocked(pgx, pgy) && Math.abs(getHeight(nx, ny) - getHeight(pgx, pgy)) > 1);
    if (cliff(gx0, gy0)) {
      if (!cliff(gx0, pgy)) u.y = prevY;
      else if (!cliff(pgx, gy0)) u.x = prevX;
      else if (!cliff(pgx, pgy)) { u.x = prevX; u.y = prevY; }
      else { const open = findOpenSpot(u.x, u.y); if (open) { u.x = open.x; u.y = open.y; } }
    }
    const gx = Math.floor(u.x / TILE), gy = Math.floor(u.y / TILE), ch = getHeight(gx, gy);
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const rx = gx + ox, ry = gy + oy;
      if (isBlocked(rx, ry) || Math.abs(getHeight(rx, ry) - ch) > 1) {
        const cx = Math.max(rx * TILE, Math.min(u.x, (rx + 1) * TILE));
        const cy = Math.max(ry * TILE, Math.min(u.y, (ry + 1) * TILE));
        const dx = u.x - cx, dy = u.y - cy, d = Math.hypot(dx, dy);
        if (d < def.r && d > 0.001) { u.x += (dx / d) * (def.r - d); u.y += (dy / d) * (def.r - d); }
      }
    }
  }

  function aiTryPlayCard(cardId, prof) {
    const c = CARDS[cardId], aiB = state.buildings.filter(b => b.owner === 2);
    if (!c || !aiB.length) return false;
    const minX = Math.round(COLS * prof.minXFrac);
    if (c.kind === 'building') {
      const sId = c.structure || cardId, sc = getStructDef(sId) || c;
      if (sc.veinHalf || sId === 'mine') {
        const veins = state.veins.filter(v => v.gx >= minX && canPlace(2, sId, v.gx, v.gy).ok);
        if (veins.length) { const v = veins[Math.floor(Math.random() * veins.length)]; return placeBuilding(2, sId, v.gx, v.gy); }
      }
      const anchors = [...aiB];
      if (state.diff !== 'chill') {
        const openT = state.mapTowers.filter(mt => !mt.p2 && mt.gx >= minX);
        if (openT.length && Math.random() < 0.45) anchors.unshift(openT[Math.floor(Math.random() * openT.length)]);
      }
      for (let i = 0; i < 28; i++) {
        const anc = anchors[Math.floor(Math.random() * anchors.length)];
        const gx = anc.gx + Math.floor(Math.random() * 16) - 8, gy = anc.gy + Math.floor(Math.random() * 16) - 8;
        if (gx < minX) continue;
        if (canPlace(2, sId, gx, gy).ok) return placeBuilding(2, sId, gx, gy);
      }
      return false;
    }
    if (c.kind === 'unit') {
      const front = aiB.reduce((a, b) => a.gx < b.gx ? a : b);
      const threat = state.units.find(u => u.owner === 1 && u.x > front.x - 280);
      if (threat) return deployCard(2, cardId, Math.min(WW - TILE * 8, threat.x + 80), threat.y);
      const laneY = [0.21, 0.50, 0.79][Math.floor(Math.random() * 3)] * ROWS * TILE;
      return deployCard(2, cardId, Math.max(front.x - 140, minX * TILE), laneY + (Math.random() - 0.5) * 40);
    }
    if (c.kind === 'spell') {
      const rawEff = c.spellEffect || (cardId === 'pot_of_greed' ? 'draw' : (cardId === 'repair' ? 'repair' : (cardId === 'chronomancer' ? 'chrono' : (cardId === 'banner' ? 'buff' : 'damage'))));
      const effs = new Set(String(rawEff).toLowerCase().split(/[+|]/).map(s => s.trim()).filter(Boolean));
      if (effs.has('damage') || effs.has('burn') || effs.has('convert') || effs.has('freeze') || effs.has('lightning') || effs.has('crater')) {
        const pu = state.units.filter(u => u.owner === 1);
        const tgt = pu.length ? pu[Math.floor(Math.random() * pu.length)] : (effs.has('damage') ? state.buildings.find(b => b.owner === 1) : null);
        return tgt ? deployCard(2, cardId, tgt.x, tgt.y) : false;
      }
      if (effs.has('buff') || effs.has('chrono')) { const au = state.units.find(u => u.owner === 2 && !UNITS[u.unitId]?.worker); return au ? deployCard(2, cardId, au.x, au.y) : false; }
      if (effs.has('repair')) { const h = aiB.find(b => b.hp < b.maxHp * 0.85); return h ? deployCard(2, cardId, h.x, h.y) : false; }
      if (effs.has('draw')) return deployCard(2, cardId, aiB[0].x, aiB[0].y);
    }
    return false;
  }

  function updateAI(dt) {
    const prof = AI_PROFILES[state.diff], aiB = state.buildings.filter(b => b.owner === 2), ps = state.p[2];
    if (!aiB.length) return;
    const aiSlow = Math.max(0.25, state.drawMult?.[2] ?? 1);
    if (ps.hand.length < SOFT_HAND && (ps.drawTimer += dt * aiSlow) >= prof.drawInt) { ps.drawTimer -= prof.drawInt; drawCardToHand(2, false); }
    if ((state.aiPlayTimer -= dt) <= 0 && ps.hand.length > 0) {
      state.aiPlayTimer = prof.playInt * (0.8 + Math.random() * 0.4);
      let played = false;
      for (let i = 0; i < ps.hand.length; i++) if (aiTryPlayCard(ps.hand[i], prof)) { ps.discardPile.push(ps.hand.splice(i, 1)[0]); played = true; break; }
      if (!played) ps.discardPile.push(ps.hand.shift());
    }
    if ((state.aiShopTimer -= dt) <= 0) {
      state.aiShopTimer = prof.shopInt * (0.8 + Math.random() * 0.4);
      const aff = SHOP_WEIGHTS.map(([id]) => id).filter(id => CARDS[id] && state.gold[2] >= CARDS[id].cost && (state.time >= 60 || CARDS[id].kind !== 'unit'));
      if (aff.length) { const pick = aff[Math.floor(Math.random() * aff.length)]; state.gold[2] -= CARDS[pick].cost; giveCardToHand(2, pick); }
    }
  }

  function stepCam(rawDt) {
    const sp = (680 / cam.zoom) * rawDt;
    if (keys['ArrowUp'] || keys['KeyW']) cam.y -= sp;
    if (keys['ArrowDown'] || keys['KeyS']) cam.y += sp;
    if (keys['ArrowLeft'] || keys['KeyA']) cam.x -= sp;
    if (keys['ArrowRight'] || keys['KeyD']) cam.x += sp;
    clampCam();
  }

  function packUnitsB64(units) {
    const buf = new Uint8Array(units.length * 14), dv = new DataView(buf.buffer);
    for (let i = 0, o = 0; i < units.length; i++, o += 14) {
      const u = units[i];
      dv.setUint32(o, u.id >>> 0, true);
      dv.setUint16(o + 4, Math.max(0, Math.min(65535, Math.round(u.x))), true);
      dv.setUint16(o + 6, Math.max(0, Math.min(65535, Math.round(u.y))), true);
      dv.setUint16(o + 8, Math.max(0, Math.min(65535, Math.round(u.hp))), true);
      buf[o + 10] = UNIT_IDX[u.unitId] || 0;
      buf[o + 11] = Math.max(0, Math.min(255, Math.round(u.oh || 0)));
      buf[o + 12] = (u.owner & 3) | (u.facing > 0 ? 4 : 0) | (u.inWater ? 8 : 0) | (u.order?.type === 'patrol' ? 16 : 0) | (u.bannerTimer > 0 ? 32 : 0) | (u.slowTimer > 0 ? 64 : 0) | (u.burnTimer > 0 ? 128 : 0);
      buf[o + 13] = (u.charmTimer > 0 ? 1 : 0) | (u.onRoad ? 2 : 0);
    }
    let bin = '';
    for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 8192));
    return btoa(bin);
  }

  function sendHostSnapshot(forceReliable = false) {
    const p2 = state.p[2];
    const hasCrit = forceReliable || netEvents.some(e => e.t === 'draw' || e.t === 'chest' || e.t === 'dust' || e.t === 'crater');
    NET.send({
      type:'SNAP', seed: state.seed, time:state.time, bns:state.bonuses, p2Peace:state.peaceful[2],
      b: state.buildings.map(b => [b.id, b.owner, BLDG_IDX[b.cardId] ?? b.cardId, b.gx, b.gy, b.w, b.h, b.lvl, Math.round(b.hp), b.maxHp, Math.round(b.oh || 0), +(b.timer.toFixed(2))]),
      ub: packUnitsB64(state.units),
      pr: state.projectiles.map(p => [Math.round(p.x), Math.round(p.y), p.splash ? 1 : 0, p.color, p.pw || 5, p.ph || 3]),
      ch: state.chests.map(c => [c.id, Math.round(c.x), Math.round(c.y)]),
      tw: state.mapTowers.map(t => [t.p1 ? 1 : 0, t.p2 ? 1 : 0, t.bonus]),
      g: state.gold[2], inc: state.income[2], wh: state.wheat[2], whi: state.wheatInc[2], st: state.stone[2], sti: state.stoneInc[2], tb: state.towerBonus[2],
      p2: { h:p2.hand, dc:p2.drawPile.length, ds:p2.discardPile.length, dt:p2.drawTimer, sh:p2.shop },
      ev: netEvents, over: state.over ? (state.buildings.some(b => b.owner === 1) ? 1 : 2) : 0
    }, !hasCrit);
    netEvents = [];
  }

  function applyGuestSnapshot(m) {
    if (m.seed !== undefined && state.seed !== m.seed) initGame('guest', m.seed);
    state.time = m.time;
    if (m.bns) state.bonuses = m.bns;
    if (m.p2Peace !== undefined) state.peaceful[2] = m.p2Peace;

    const oldBldgs = new Map(state.buildings.map(b => [b.id, b])), isWarm = state.time > 0.5 && oldBldgs.size > 0;
    state.buildings = m.b.map(([id, owner, cRef, gx, gy, w, h, lvl, hp, maxHp, oh, timer]) => {
      const cardId = typeof cRef === 'number' ? (BLDG_LIST[cRef] || 'barracks') : cRef, prev = oldBldgs.get(id);
      return { id, owner, cardId, gx, gy, w, h, x:(gx + w / 2) * TILE, y:(gy + h / 2) * TILE, lvl, hp, maxHp, oh, timer, dropT: prev ? prev.dropT : (isWarm ? 0 : 1), dropDur: 0.28, landed: prev ? prev.landed : !isWarm };
    });

    const oldMap = new Map(state.units.map(u => [u.id, u]));
    if (m.ub) {
      const bin = atob(m.ub), buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      const dv = new DataView(buf.buffer), count = (buf.length / 14) | 0, nextU = new Array(count);
      for (let i = 0, o = 0; i < count; i++, o += 14) {
        const id = dv.getUint32(o, true), x = dv.getUint16(o + 4, true), y = dv.getUint16(o + 6, true), hp = dv.getUint16(o + 8, true);
        const unitId = UNIT_LIST[buf[o + 10]] || 'militia', oh = buf[o + 11], f1 = buf[o + 12], f2 = buf[o + 13];
        const owner = f1 & 3, def = UNITS[unitId] || { hp:60, dmg:10, armor:0 };
        const maxHp = Math.max(hp, Math.round(def.hp * (def.worker ? 1 : (state.bonuses[owner]?.hpMult || 1)))), prev = oldMap.get(id);
        nextU[i] = {
          id, owner, unitId, x: prev ? prev.x + (x - prev.x) * 0.45 : x, y: prev ? prev.y + (y - prev.y) * 0.45 : y, tx: x, ty: y,
          hp, maxHp, oh, facing: (f1 & 4) ? 1 : -1, inWater: !!(f1 & 8), dmg: def.dmg, armor: def.armor + (def.worker ? 0 : (state.bonuses[owner]?.armor || 0)),
          bannerTimer: (f1 & 32) ? 1 : 0, slowTimer: (f1 & 64) ? 1 : 0, burnTimer: (f1 & 128) ? 1 : 0, charmTimer: (f2 & 1) ? 1 : 0, onRoad: !!(f2 & 2),
          order: (f1 & 16) ? { type:'patrol' } : null, walkPhase: prev ? prev.walkPhase : Math.random() * 6
        };
      }
      state.units = nextU;
    }

    state.projectiles = m.pr.map(([x, y, splash, color, pw, ph]) => ({ x, y, splash, color, pw: pw || 5, ph: ph || 3 }));
    state.chests = m.ch.map(([id, x, y]) => ({ id, x, y }));
    m.tw.forEach(([p1, p2, bonus], i) => {
      const mt = state.mapTowers[i];
      if (mt) { mt.p1 = !!p1; mt.p2 = !!p2; if (bonus && mt.bonus !== bonus) { mt.bonus = bonus; mt.name = TOWER_DEFS[bonus].name; mt.desc = TOWER_DEFS[bonus].desc; } }
    });
    state.gold[2] = m.g; state.income[2] = m.inc;
    if (m.wh !== undefined) { state.wheat[2] = m.wh; state.wheatInc[2] = m.whi || 0; }
    if (m.st !== undefined) { state.stone[2] = m.st; state.stoneInc[2] = m.sti || 0; }
    state.towerBonus[2] = m.tb;
    const p2 = state.p[2], handChanged = JSON.stringify(p2.hand) !== JSON.stringify(m.p2.h) || JSON.stringify(p2.shop) !== JSON.stringify(m.p2.sh);
    p2.hand = m.p2.h; p2.drawCount = m.p2.dc; p2.discCount = m.p2.ds; p2.drawTimer = m.p2.dt; p2.shop = m.p2.sh;
    if (handChanged && !dragCard) renderHUD();

    for (const ev of m.ev) {
      if (ev.t === 'dmg') addDmgNum({ x:ev.x, y:ev.y, owner:ev.own }, ev.v, ev.isB, false);
      else if (ev.t === 'ring') addRing(ev.x, ev.y, ev.r, ev.col, false, ev.f || null, ev.d || 0.45);
      else if (ev.t === 'bolt') addBolt(ev.x1, ev.y1, ev.x2, ev.y2, ev.col, false);
      else if (ev.t === 'crater') applyCrater(ev.x, ev.y, ev.r, false);
      else if (ev.t === 'txt') addText(ev.x, ev.y, ev.s, ev.col, false);
      else if (ev.t === 'dust') spawnDust(ev.x, ev.y, false);
      else if (ev.t === 'sfx') sfxAt(ev.k, ev.x, ev.y, false);
      else if (ev.t === 'draw') { flyDrawAnim(ev.id); sfxUI('draw'); }
      else if (ev.t === 'chest') openChestModal(ev.choices);
    }
    if (m.over && !state.over) {
      state.over = true; shopOpen = false; chestOpen = false;
      document.getElementById('shop-modal').style.display = 'none'; document.getElementById('chest-modal').style.display = 'none';
      const won = m.over === 2; sfxUI(won ? 'win' : 'lose');
      document.getElementById('otitle').textContent = won ? 'VICTORY!' : 'DEFEAT';
      document.getElementById('otitle').style.color = won ? '#4ade80' : '#fb7185';
      document.getElementById('omsg').textContent = won ? 'All enemy buildings destroyed!' : 'Your buildings were destroyed.';
      document.getElementById('overlay').style.display = 'flex';
    }
  }

  function handleHostAction(msg) {
    const p2 = state.p[2];
    if (msg.type === 'DEPLOY') {
      const idx = p2.hand[msg.idx] === msg.id ? msg.idx : p2.hand.indexOf(msg.id);
      if (idx !== -1) {
        const playedCard = p2.hand.splice(idx, 1)[0];
        if (deployCard(2, msg.id, msg.wx, msg.wy, msg.gx ?? null, msg.gy ?? null)) p2.discardPile.push(playedCard);
        else { p2.hand.splice(idx, 0, playedCard); addText(msg.wx, msg.wy, 'Blocked!', '#fb7185'); }
      }
      sendHostSnapshot(true);
    } else if (msg.type === 'CYCLE') {
      const idx = (msg.id && p2.hand[msg.idx] !== msg.id) ? p2.hand.indexOf(msg.id) : msg.idx;
      if (idx >= 0 && idx < p2.hand.length) p2.discardPile.push(p2.hand.splice(idx, 1)[0]);
      sendHostSnapshot(true);
    } else if (msg.type === 'BUY') {
      const id = p2.shop[msg.idx];
      if (id && CARDS[id] && state.gold[2] >= CARDS[id].cost) { state.gold[2] -= CARDS[id].cost; giveCardToHand(2, id); p2.shop[msg.idx] = rollShop(); }
      sendHostSnapshot(true);
    } else if (msg.type === 'REROLL') {
      if (state.gold[2] >= 8) { state.gold[2] -= 8; p2.shop = [rollShop(), rollShop(), rollShop(), rollShop()].filter(Boolean); }
      sendHostSnapshot(true);
    } else if (msg.type === 'ORDER') {
      const set = new Set(msg.ids); let idx = 0, total = set.size || 1;
      for (const u of state.units) if (u.owner === 2 && set.has(u.id)) {
        if (msg.patrolId) { u.order = { type:'patrol', bldgId:msg.patrolId, angle:(idx++ / total) * Math.PI * 2 }; if (!UNITS[u.unitId]?.worker) u.oh = Math.max(u.oh, 25); }
        else u.order = msg.tgtId ? { type:'attack', id:msg.tgtId } : { type:'move', x:msg.x + (Math.random() - 0.5) * 16, y:msg.y + (Math.random() - 0.5) * 16 };
      }
    } else if (msg.type === 'CHEST_PICK') {
      if (msg.id && p2.pendingChest?.includes(msg.id)) giveCardToHand(2, msg.id);
      p2.pendingChest = null; sendHostSnapshot(true);
    } else if (msg.type === 'PEACE') state.peaceful[2] = !!msg.val;
  }

  function update(rawDt) {
    stepCam(rawDt);
    if (pvpMode === 'host' && state.over && (pingT += rawDt) >= 3.0) { pingT = 0; NET.send({ type:'PING' }); }
    if (chestOpen && pvpMode && (chestAutoTimer -= rawDt) <= 0) { chestOpen = false; document.getElementById('chest-modal').style.display = 'none'; }
    if (paused || (!pvpMode && chestOpen) || state.over) return;

    if (pvpMode === 'guest') {
      for (const b of state.buildings) {
        if (b.dropT !== undefined && b.dropT < b.dropDur) {
          b.dropT = Math.min(b.dropDur, b.dropT + rawDt);
          if (b.dropT >= b.dropDur && !b.landed) { b.landed = true; spawnDust(b.x, b.y, false); sfxAt('place', b.x, b.y, false); }
        }
      }
      for (const u of state.units) {
        if (!(u.slowTimer > 0)) u.walkPhase += rawDt * (u.inWater ? 6 : 11);
        if (u.tx !== undefined) { u.x += (u.tx - u.x) * 0.25; u.y += (u.ty - u.y) * 0.25; }
      }
      for (let i = state.effects.length - 1; i >= 0; i--) if ((state.effects[i].t += rawDt) >= state.effects[i].dur) state.effects.splice(i, 1);
      return;
    }

    const dt = rawDt * speedMult;
    state.time += dt;
    if ((flow.timer -= dt) <= 0) { flow.timer = 2.6; recomputeFlow(); }

    const tc = { 1:0, 2:0 };
    const bns = {
      1:{ dmg:1, gold:1, siege:1, spawn:1, move:1, armor:0, hpMult:1, atkSpd:1, range:1, regen:0, drawSpd:1, overheal:0, bounty:1, thorns:0 },
      2:{ dmg:1, gold:1, siege:1, spawn:1, move:1, armor:0, hpMult:1, atkSpd:1, range:1, regen:0, drawSpd:1, overheal:0, bounty:1, thorns:0 }
    };
    for (const mt of state.mapTowers) {
      mt.p1 = false; mt.p2 = false;
      for (const b of state.buildings) if (rectsNear(mt, b, mt.rad)) { if (b.owner === 1) mt.p1 = true; else mt.p2 = true; }
      for (const ow of [1, 2]) if ((ow === 1 && mt.p1) || (ow === 2 && mt.p2)) {
        tc[ow]++; const o = bns[ow];
        if (mt.bonus === 'dmg') o.dmg += 0.15; else if (mt.bonus === 'gold') o.gold += 0.20;
        else if (mt.bonus === 'siege') o.siege += 0.25; else if (mt.bonus === 'speed') { o.spawn += 0.20; o.move += 0.15; }
        else if (mt.bonus === 'armor') { o.armor += 2; o.hpMult += 0.15; } else if (mt.bonus === 'atkspd') { o.atkSpd += 0.15; o.range += 0.15; }
        else if (mt.bonus === 'regen') o.regen += 3; else if (mt.bonus === 'draw') o.drawSpd += 0.10;
        else if (mt.bonus === 'overheal') o.overheal += 15; else if (mt.bonus === 'bounty') o.bounty += 0.50;
        else if (mt.bonus === 'thorns') o.thorns += 0.20; else if (mt.bonus === 'valor') { o.dmg += 0.12; o.move += 0.10; }
      }
    }
    state.towerBonus = tc; state.bonuses = bns;

    if ((state.chestTimer -= dt) <= 0) { state.chestTimer = 60; spawnChest(); }
    if ((state.wildTimer -= dt) <= 0) {
      state.wildTimer = 35;
      let wildCount = 0; for (const u of state.units) if (u.owner === 3) wildCount++;
      const wildKinds = ['deer','deer','bear','dryad'].filter(k => UNITS[k]);
      if (wildCount < 16 && wildKinds.length) spawnWildlife(wildKinds[Math.floor(Math.random() * wildKinds.length)]);
    }

    buildSpatialGrid();
    const tauntBldgs = [];
    for (const b of state.buildings) {
      const sd = getStructDef(b.cardId), tr = sd?.tauntRadius || (b.cardId === 'wall' ? 135 : 0);
      if (tr > 0) tauntBldgs.push({ b, tr });
    }

    const prof = AI_PROFILES[state.diff], inc = { 1:0.6, 2: pvpMode ? 0.6 : prof.baseInc };
    const whInc = { 1:0, 2:0 }, stInc = { 1:0, 2:0 }, drawMult = { 1:1, 2:1 };
    for (const b of state.buildings) {
      if (b.dropT !== undefined && b.dropT < b.dropDur) {
        b.dropT = Math.min(b.dropDur, b.dropT + dt);
        if (b.dropT >= b.dropDur && !b.landed) { b.landed = true; spawnDust(b.x, b.y); sfxAt('place', b.x, b.y); }
      }
      if (bns[b.owner].regen > 0 && b.hp < b.maxHp) b.hp = Math.min(b.maxHp, b.hp + bns[b.owner].regen * dt);
      const c = getStructDef(b.cardId); if (!c) continue;
      if (c.drawSpd) bns[b.owner].drawSpd += c.drawSpd;
      if (c.opDrawSlow) drawMult[b.owner === 1 ? 2 : 1] *= Math.max(0.1, 1 - c.opDrawSlow);
      if (c.bType === 'econ') {
        const wm = adjBldgs(b, o => (getStructDef(o.cardId)?.adjGold || 0) > 0);
        const m = 1 + wm.reduce((s, w) => s + getStructDef(w.cardId).adjGold, 0);
        const veinMult = ((c.veinHalf || b.cardId === 'mine') && !mineOnVein(b)) ? 0.5 : 1.0;
        const aiMult = !pvpMode && b.owner === 2 ? prof.econMult : 1;
        inc[b.owner] += (c.income || 0) * veinMult * m * aiMult;
        whInc[b.owner] += (c.wheatIncome || 0) * m * aiMult;
        stInc[b.owner] += (c.stoneIncome || 0) * m * aiMult;
      }
      if (c.bType === 'barracks' && c.unit && UNITS[c.unit]) {
        const cl = adjBldgs(b, o => (getStructDef(o.cardId)?.adjSpawn || 0) > 0), iv = c.interval || 9.0;
        b.timer += dt * (1 + cl.reduce((s, x) => s + getStructDef(x.cardId).adjSpawn, 0)) * bns[b.owner].spawn;
        if (b.timer >= iv) {
          b.timer -= iv;
          const fg = adjBldgs(b, o => { const sd = getStructDef(o.cardId); return (sd?.adjDmg || 0) > 0 || (sd?.adjArmor || 0) > 0; });
          const dmgM = 1 + fg.reduce((s, f) => s + (getStructDef(f.cardId).adjDmg || 0), 0);
          const armB = fg.reduce((s, f) => s + (getStructDef(f.cardId).adjArmor || 0), 0);
          const sx = b.x + (b.owner === 1 ? (b.w * TILE / 2 + 12) : -(b.w * TILE / 2 + 12));
          for (let i = 0; i < (c.count || 1); i++) spawnUnit(b.owner, c.unit, sx, b.y, { dmgMult:dmgM, armor:armB });
          if (state.wheat[b.owner] >= 6) { state.wheat[b.owner] -= 6; b.timer = Math.min(iv * 0.9, b.timer + iv * 0.35); addRing(b.x, b.y, Math.max(b.w, b.h) * 0.75, '#fde047'); }
          else addRing(b.x, b.y, Math.max(b.w, b.h) * 0.6, b.owner === 1 ? '#5eead4' : '#fb7185');
          sfxAt('spawn', b.x, b.y);
        }
      }
      if (c.range && (b.atkCd -= dt * bns[b.owner].atkSpd) <= 0) {
        const fg = adjBldgs(b, o => (getStructDef(o.cardId)?.adjDmg || 0) > 0);
        const dmg = (c.dmg || 15) * (1 + fg.reduce((s, f) => s + (getStructDef(f.cardId).adjDmg || 0), 0));
        const best = findNearestEnemyUnit(b.x, b.y, c.range * bns[b.owner].range, b.owner, true);
        if (best) {
          b.atkCd = c.cd || 1.0; sfxAt('bow', b.x, b.y);
          const pSz = c.projSize || (c.splash ? 7 : 5), pCol = c.projColor || (c.splash ? '#fb923c' : (b.owner === 1 ? '#67e8f9' : '#fda4af')), pSpd = c.projSpd || 390;
          state.projectiles.push({
            owner:b.owner, x:b.x, y:b.y, target:best, tx:best.x, ty:best.y, isB:false, spd:pSpd, dmg, cls:'ranged', ap:true,
            splash:c.splash || 0, color:pCol, pw:pSz, ph:c.splash ? pSz : Math.max(2, Math.round(pSz * 0.6)),
            burnDps: c.burnDps || 0, burnDur: c.burnDur || 0, chain: c.chain || 0, chainRange: c.chainRange || 130, chainMult: c.chainMult || 0.75
          });
        }
      }
      if ((c.healPerSec || 0) > 0 && (b.timer += dt) >= 1) {
        b.timer -= 1;
        const h = c.healPerSec, rad = c.healRadius || 120; let ok = false;
        const cx0 = Math.max(0, ((b.x - rad) / SH_CELL) | 0), cx1 = Math.min(shCols - 1, ((b.x + rad) / SH_CELL) | 0);
        const cy0 = Math.max(0, ((b.y - rad) / SH_CELL) | 0), cy1 = Math.min(shRows - 1, ((b.y + rad) / SH_CELL) | 0);
        for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
          for (const ui of shBuckets[cy * shCols + cx]) {
            const u = state.units[ui];
            if (u.owner === b.owner && u.hp < u.maxHp && Math.hypot(u.x - b.x, u.y - b.y) <= rad) { u.hp = Math.min(u.maxHp, u.hp + h); ok = true; }
          }
        }
        if (ok) { addRing(b.x, b.y, rad / TILE, 'rgba(74,222,128,0.45)'); sfxAt('heal', b.x, b.y); }
      }
    }

    state.drawMult = drawMult;
    for (const ow of (pvpMode ? [1, 2] : [1])) {
      const ps = state.p[ow], effDraw = Math.max(0.25, bns[ow].drawSpd * drawMult[ow]);
      if (ps.hand.length < SOFT_HAND) {
        if ((ps.drawTimer += dt * effDraw) >= DRAW_INT) { ps.drawTimer -= DRAW_INT; drawCardToHand(ow, true); }
      } else ps.drawTimer = 0;
    }

    inc[1] *= bns[1].gold; inc[2] *= bns[2].gold;
    state.income = inc; state.gold[1] += inc[1] * dt; state.gold[2] += inc[2] * dt;
    state.wheatInc = whInc; state.wheat[1] += whInc[1] * dt; state.wheat[2] += whInc[2] * dt;
    state.stoneInc = stInc; state.stone[1] += stInc[1] * dt; state.stone[2] += stInc[2] * dt;

    if ((state.stoneTick += dt) >= 0.5) {
      state.stoneTick -= 0.5;
      for (const ow of [1, 2]) if (state.stone[ow] >= 2) {
        let tgtB = null, lowPct = 1;
        for (const b of state.buildings) if (b.owner === ow && b.hp < b.maxHp) { const pct = b.hp / b.maxHp; if (pct < lowPct) { lowPct = pct; tgtB = b; } }
        if (tgtB) { state.stone[ow] -= 2; tgtB.hp = Math.min(tgtB.maxHp, tgtB.hp + 18); addRing(tgtB.x, tgtB.y, Math.max(tgtB.w, tgtB.h) * 0.5, '#cbd5e1'); }
      }
    }
// === END OF PART 2 OF 3 ===


