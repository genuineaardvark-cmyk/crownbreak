// game.js — Wheat/Stone/Quarry, Combo Spells, Road +12%, Bear Aggro, Burn + Water Cleanse, OnDeath, Convert, CSV & Map
(() => {
  const TILE = 20, SOFT_HAND = 5, MAX_HAND = 15, DRAW_INT = 4.0;
  let COLS = 370, ROWS = 244, WW = COLS * TILE, WH = ROWS * TILE;
  const cvs = document.getElementById('game'), ctx = cvs.getContext('2d');

  const sfxAt = (k, wx, wy, netEv = true) => {
    if (window.SFX) { const p = ART.gridToIso(wx / TILE, wy / TILE); SFX.playAt(k, p.x, p.y); }
    if (netEv && pvpMode === 'host' && netEvents.length < 28) netEvents.push({ t:'sfx', k, x:Math.round(wx), y:Math.round(wy) });
  };
  const sfxUI = (k) => { if (window.SFX) SFX.playUI(k); };

  let UNITS = {};
  let UNIT_NAMES = {};
  let STRUCTURES = {};
  let CARDS = {};
  let STARTER_DECK = [];
  let SHOP_WEIGHTS = [];
  let CHEST_POOL = [];
  let MAP_DATA = null;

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
  const TOWER_SLOTS = [[36,84],[36,156],[183,24],[183,216],[150,50],[216,50],[150,120],[216,120],[150,190],[216,190],[330,84],[330,156]];

  const AI_PROFILES = {
    chill:  { startGold:50, baseInc:0.45, econMult:0.75, drawInt:6.4, playInt:2.6, shopInt:7.0, startTower:false, minXFrac:0.58 },
    normal: { startGold:75, baseInc:0.60, econMult:0.95, drawInt:4.8, playInt:1.8, shopInt:5.0, startTower:false, minXFrac:0.46 },
    hard:   { startGold:95, baseInc:0.75, econMult:1.15, drawInt:3.8, playInt:1.3, shopInt:3.5, startTower:true,  minXFrac:0.32 }
  };

  let state, terrainCvs, worldSz = { w:0, h:0 }, viewW = 1200, viewH = 600, cam = { x:0, y:0, zoom:1.85 }, speedMult = 1, paused = false;
  let pvpMode = null, myId = 1, opId = 2, netEvents = [], snapTimer = 0, chestAutoTimer = 0;
  let rematch = { me:false, op:false }, pingT = 0;
  let keys = {}, dragCard = null, rightDrag = null, miniDrag = false, shopOpen = false, chestOpen = false;
  let mouse = { sx:0, sy:0, ix:0, iy:0, wx:0, wy:0, gx:-1, gy:-1, down:false, dragStart:null, dragging:false };
  let flow = { 1:null, 2:null, timer:0 };

  function parseCSV(text) {
    const clean = String(text || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [], val = '', inQ = false;
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQ) {
        if (ch === '"') {
          if (clean[i + 1] === '"') { val += '"'; i++; }
          else inQ = false;
        } else val += ch;
      } else if (ch === '"') {
        inQ = true;
      } else if (ch === ',') {
        row.push(val); val = '';
      } else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && clean[i + 1] === '\n') i++;
        row.push(val);
        if (row.some(cell => cell.trim() !== '')) rows.push(row);
        row = []; val = '';
      } else {
        val += ch;
      }
    }
    if (val !== '' || row.length > 0) {
      row.push(val);
      if (row.some(cell => cell.trim() !== '')) rows.push(row);
    }
    if (rows.length < 2) return [];
    const headers = rows[0].map(h => h.trim());
    return rows.slice(1).map(r => {
      const obj = {};
      headers.forEach((h, idx) => { if (h) obj[h] = (r[idx] ?? '').trim(); });
      return obj;
    });
  }

  function parseMapImage(im) {
    const w = im.naturalWidth, h = im.naturalHeight;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const data = g.getImageData(0, 0, w, h).data;

    // 0:void, 1:grass, 2:rock, 3:water, 4:road, 5:vein, 6:tower, 7:p1, 8:p2
    const PAL = [
      [0,0,0], [60,180,75], [85,85,85], [0,153,255], [154,99,36],
      [255,225,25], [145,30,180], [0,0,255], [255,0,0]
    ];
    const grid = new Uint8Array(w * h);
    const land = Array.from({ length: h }, () => Array(w).fill(false));
    const rocks = Array.from({ length: h }, () => Array(w).fill(false));
    const water = Array.from({ length: h }, () => Array(w).fill(false));
    const roads = Array.from({ length: h }, () => Array(w).fill(false));

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x, p = idx * 4, a = data[p + 3];
        if (a < 128) continue;
        const r = data[p], gr = data[p + 1], b = data[p + 2];
        let best = 0, bestD = Infinity;
        for (let k = 0; k < PAL.length; k++) {
          const dr = r - PAL[k][0], dg = gr - PAL[k][1], db = b - PAL[k][2];
          const d = dr * dr + dg * dg + db * db;
          if (d < bestD) { bestD = d; best = k; }
        }
        grid[idx] = best;
        if (best === 0) continue;
        land[y][x] = true;
        if (best === 2) rocks[y][x] = true;
        else if (best === 3) water[y][x] = true;
        else if (best === 4) roads[y][x] = true;
      }
    }

    const vis = new Uint8Array(w * h);
    function findClusters(code) {
      const out = [], q = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const start = y * w + x;
        if (grid[start] !== code || vis[start]) continue;
        vis[start] = 1; q.length = 0; q.push(start);
        let sx = 0, sy = 0, cnt = 0;
        for (let qi = 0; qi < q.length; qi++) {
          const cur = q[qi], cx = cur % w, cy = (cur / w) | 0;
          sx += cx; sy += cy; cnt++;
          for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
            const nx = cx + ox, ny = cy + oy;
            if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
              const ni = ny * w + nx;
              if (!vis[ni] && grid[ni] === code) { vis[ni] = 1; q.push(ni); }
            }
          }
        }
        out.push({ cx: Math.round(sx / cnt), cy: Math.round(sy / cnt) });
      }
      return out;
    }

    const veins = findClusters(5).map(({ cx, cy }) => {
      const gx = Math.max(2, Math.min(w - 5, cx - 1)), gy = Math.max(2, Math.min(h - 5, cy - 1));
      for (let yy = gy; yy < gy + 3; yy++) for (let xx = gx; xx < gx + 3; xx++) { land[yy][xx] = true; rocks[yy][xx] = false; water[yy][xx] = false; }
      return { gx, gy, w: 3, h: 3 };
    });

    const towers = findClusters(6).map(({ cx, cy }) => {
      const gx = Math.max(2, Math.min(w - 6, cx - 2)), gy = Math.max(2, Math.min(h - 6, cy - 2));
      for (let yy = gy; yy < gy + 4; yy++) for (let xx = gx; xx < gx + 4; xx++) { land[yy][xx] = true; rocks[yy][xx] = false; water[yy][xx] = false; }
      return { gx, gy, w: 4, h: 4 };
    });

    const p1List = findClusters(7), p2List = findClusters(8);
    const p1 = p1List[0] ? { gx: p1List[0].cx, gy: p1List[0].cy } : { gx: Math.round(w * 0.20), gy: Math.round(h * 0.50) };
    const p2 = p2List[0] ? { gx: p2List[0].cx, gy: p2List[0].cy } : { gx: Math.round(w * 0.80), gy: Math.round(h * 0.50) };

    return { cols: w, rows: h, land, rocks, water, roads, veins, towers, p1, p2 };
  }

  const numVal = (v, def = 0) => (v === '' || v === undefined || v === null || Number.isNaN(Number(v))) ? def : Number(v);
  const boolVal = (v) => ['1','true','yes','y'].includes(String(v || '').trim().toLowerCase());
  const getStructDef = (id) => STRUCTURES[id] || CARDS[id];

  async function loadGameData() {
    const [uRes, cRes, sRes, mapImg] = await Promise.all([
      fetch('data/units.csv', { cache:'no-store' }),
      fetch('data/cards.csv', { cache:'no-store' }),
      fetch('data/structures.csv', { cache:'no-store' }).catch(() => ({ ok:false })),
      new Promise((resolve) => {
        const im = new Image();
        im.onload = () => resolve(im.naturalWidth > 0 ? im : null);
        im.onerror = () => resolve(null);
        im.src = `data/map.png?v=${Date.now()}`;
      })
    ]);
    if (!uRes.ok || !cRes.ok) throw new Error('Failed to load data/units.csv or data/cards.csv');
    const [uText, cText, sText] = await Promise.all([
      uRes.text(),
      cRes.text(),
      sRes.ok ? sRes.text() : Promise.resolve('')
    ]);

    MAP_DATA = mapImg ? parseMapImage(mapImg) : null;

    const uRows = parseCSV(uText);
    const sRows = sText ? parseCSV(sText) : [];
    const cRows = parseCSV(cText);

    UNITS = {}; UNIT_NAMES = {}; STRUCTURES = {}; CARDS = {};
    STARTER_DECK = []; SHOP_WEIGHTS = []; CHEST_POOL = [];

    for (const r of uRows) {
      if (!r.id) continue;
      UNITS[r.id] = {
        cls: r.cls || 'swarm',
        hp: numVal(r.hp, 60),
        dmg: numVal(r.dmg, 10),
        armor: numVal(r.armor, 0),
        ap: boolVal(r.ap),
        spd: numVal(r.spd, 55),
        range: numVal(r.range, 24),
        cd: Math.max(0.1, numVal(r.cd, 1.0)),
        splash: numVal(r.splash, 0),
        r: numVal(r.r, 9),
        sz: numVal(r.sz, 22),
        flying: boolVal(r.flying),
        titan: boolVal(r.titan),
        worker: boolVal(r.worker),
        wild: boolVal(r.wild),
        sprite: r.sprite || r.id,
        projColor: r.projColor || '',
        projSize: numVal(r.projSize, 0),
        projSpd: numVal(r.projSpd, 0),
        onDeath: r.onDeath || (r.id === 'dryad' ? 'heal_killer' : ''),
        onDeathVal: numVal(r.onDeathVal, r.id === 'dryad' ? 40 : 0),
        onDeathRad: numVal(r.onDeathRad, r.id === 'dryad' ? 130 : 85),
        burnDps: numVal(r.burnDps, 0),
        burnDur: numVal(r.burnDur, 0)
      };
      UNIT_NAMES[r.id] = r.name || r.id;
    }

    for (const r of sRows) {
      if (!r.id) continue;
      STRUCTURES[r.id] = {
        id: r.id,
        name: r.name || r.id,
        bType: r.bType || 'support',
        w: numVal(r.w, 2),
        h: numVal(r.h, 2),
        hp: numVal(r.hp, 200),
        income: numVal(r.income, 0),
        wheatIncome: numVal(r.wheatIncome, 0),
        stoneIncome: numVal(r.stoneIncome, 0),
        unit: r.unit || '',
        count: Math.max(1, Math.floor(numVal(r.count, 1))),
        interval: r.interval !== '' ? Math.max(0.5, numVal(r.interval, 8.0)) : 0,
        range: numVal(r.range, 0),
        dmg: numVal(r.dmg, 0),
        cd: Math.max(0.1, numVal(r.cd, 1.0)),
        splash: numVal(r.splash, 0),
        healPerSec: numVal(r.healPerSec, 0),
        healLvlBonus: numVal(r.healLvlBonus, 6),
        healRadius: numVal(r.healRadius, 120),
        adjGold: numVal(r.adjGold, 0),
        adjDmg: numVal(r.adjDmg, 0),
        adjArmor: numVal(r.adjArmor, 0),
        adjSpawn: numVal(r.adjSpawn, 0),
        tauntRadius: numVal(r.tauntRadius, 0),
        veinHalf: boolVal(r.veinHalf),
        workerUnit: r.workerUnit || '',
        workerCount: Math.max(1, Math.floor(numVal(r.workerCount, 1))),
        sprite: r.sprite || r.id,
        projColor: r.projColor || '',
        projSize: numVal(r.projSize, 0),
        projSpd: numVal(r.projSpd, 0),
        burnDps: numVal(r.burnDps, 0),
        burnDur: numVal(r.burnDur, 0)
      };
    }

    for (const r of cRows) {
      if (!r.id) continue;
      const kind = r.kind || 'unit';
      const structId = r.structure || r.id;
      const sDef = kind === 'building' ? STRUCTURES[structId] : null;

      const card = {
        id: r.id,
        name: r.name || sDef?.name || r.id,
        kind,
        bType: r.bType || sDef?.bType || kind,
        cost: numVal(r.cost, 50),
        desc: r.desc || ''
      };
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
      if (boolVal(r.titan)) card.titan = true;
      if (boolVal(r.rare)) card.rare = true;

      card.sprite = r.sprite || sDef?.sprite || (card.kind === 'unit' && card.unit ? (UNITS[card.unit]?.sprite || card.unit) : card.id);
      CARDS[card.id] = card;

      if (kind === 'building' && !STRUCTURES[structId]) {
        STRUCTURES[structId] = {
          id: structId, name: card.name, bType: card.bType, w: card.w || 2, h: card.h || 2, hp: card.hp || 200,
          income: card.income || 0,
          wheatIncome: numVal(r.wheatIncome, structId === 'farm' ? 0.8 : (structId === 'estate' ? 2.0 : 0)),
          stoneIncome: numVal(r.stoneIncome, structId === 'quarry' ? 1.6 : 0),
          unit: card.unit || '', count: card.count || 1, interval: card.interval || 0,
          range: card.range || 0, dmg: card.dmg || 0, cd: card.cd || 1.0, splash: card.splash || 0,
          healPerSec: structId === 'sanctum' ? 20 : (structId === 'shrine' ? 11 : 0),
          healLvlBonus: 6, healRadius: structId === 'sanctum' ? 155 : 120,
          adjGold: structId === 'windmill' ? 0.45 : 0,
          adjDmg: structId === 'sanctum' ? 0.35 : (structId === 'forge' ? 0.30 : 0),
          adjArmor: structId === 'forge' ? 2 : 0,
          adjSpawn: structId === 'clockwork' ? 0.35 : 0,
          tauntRadius: structId === 'wall' ? 135 : 0,
          veinHalf: structId === 'mine',
          workerUnit: structId === 'forge' ? 'blacksmith' : (structId === 'quarry' ? 'miner' : ((structId === 'farm' || structId === 'estate') ? 'farmer' : '')),
          workerCount: structId === 'forge' ? 1 : (structId === 'quarry' ? 2 : 3),
          sprite: card.sprite,
          projColor: r.projColor || '',
          projSize: numVal(r.projSize, 0),
          projSpd: numVal(r.projSpd, 0),
          burnDps: numVal(r.burnDps, 0),
          burnDur: numVal(r.burnDur, 0)
        };
      }

      const sq = Math.max(0, Math.floor(numVal(r.starterQty, 0)));
      for (let i = 0; i < sq; i++) STARTER_DECK.push(card.id);

      const sw = numVal(r.shopWeight, 0);
      if (sw > 0) SHOP_WEIGHTS.push([card.id, sw]);

      if (boolVal(r.chest)) CHEST_POOL.push(card.id);
    }

    if (ART.registerSprites) {
      ART.registerSprites([
        ...Object.values(UNITS).map(u => u.sprite),
        ...Object.values(STRUCTURES).map(s => s.sprite),
        ...Object.values(CARDS).map(c => c.sprite)
      ]);
    }
  }

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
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

  function buildMapLayout() {
    const land = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    const rocks = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    const water = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    const roads = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    for (let y = 5; y < ROWS - 5; y++) for (let x = 5; x < COLS - 5; x++) {
      const nx = Math.abs(x - COLS/2) / (COLS*0.48), ny = Math.abs(y - ROWS/2) / (ROWS*0.48);
      if (nx**2.4 + ny**2.4 <= 1.02 + 0.08*Math.sin(x*0.05) + 0.08*Math.cos(y*0.06) + 0.05*Math.sin((x-y)*0.04)) land[y][x] = true;
    }
    const addRock = (x1,y1,x2,y2) => { for (let y=y1;y<=y2;y++) for (let x=x1;x<=x2;x++) if (land[y]?.[x]) rocks[y][x]=true; };
    const addWater = (cx,cy,rx,ry) => {
      for (let y=Math.floor(cy-ry);y<=Math.ceil(cy+ry);y++) for (let x=Math.floor(cx-rx);x<=Math.ceil(cx+rx);x++)
        if (land[y]?.[x] && !rocks[y][x] && ((x-cx)/rx)**2 + ((y-cy)/ry)**2 <= 1 + 0.18*Math.sin(x*0.35+y*0.28)) water[y][x] = true;
    };
    for (const [x1, x2] of [[50,62],[90,104],[130,140],[164,174],[196,206],[230,240],[266,280],[308,320]]) {
      addRock(x1, 66, x2, 106); addRock(x1, 138, x2, 178);
    }
    addWater(140,52,6,6); addWater(230,192,6,6); addWater(185,96,6,5); addWater(185,148,6,5);
    addWater(118,122,5,5); addWater(252,122,5,5); addWater(56,52,5,5); addWater(314,192,5,5);
    addWater(104,190,5,5); addWater(266,54,5,5);
    const laneYs = [52, 122, 192], roadXs = [38, 75, 118, 152, 185, 218, 252, 295, 332];
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (!land[y][x] || rocks[y][x] || water[y][x]) continue;
      if (laneYs.some(ly => Math.abs(y - ly) <= 2 && x >= 36 && x <= 334) || roadXs.some(rx => Math.abs(x - rx) <= 2 && y >= 50 && y <= 194)) roads[y][x] = true;
    }
    return { land, rocks, water, roads };
  }

  function resizeCanvas() {
    const wrap = document.getElementById('wrap');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    viewW = wrap.clientWidth || 1200;
    viewH = wrap.clientHeight || 600;
    const pw = Math.round(viewW * dpr), ph = Math.round(viewH * dpr);
    if (cvs.width !== pw || cvs.height !== ph) {
      cvs.width = pw; cvs.height = ph;
      return true;
    }
    return false;
  }

  function clampCam() {
    if (!worldSz.w) return;
    const vw = viewW / cam.zoom, vh = viewH / cam.zoom;
    cam.x = Math.max(-120, Math.min(Math.max(0, worldSz.w - vw + 120), cam.x));
    cam.y = Math.max(-100, Math.min(Math.max(0, worldSz.h - vh + 100), cam.y));
  }

  function spawnChest(central = false) {
    if (state.chests.length >= 2) return;
    for (let i = 0; i < 40; i++) {
      const gx = central ? Math.floor(COLS*0.45 + Math.random()*COLS*0.10) : Math.floor(COLS*0.25 + Math.random()*COLS*0.50);
      const gy = central ? Math.floor(ROWS*0.40 + Math.random()*ROWS*0.20) : Math.floor(ROWS*0.12 + Math.random()*ROWS*0.76);
      if (state.land[gy]?.[gx] && !state.rocks[gy][gx] && !state.water[gy][gx] && !getBldgAt(gx,gy) && !getTowerAt(gx,gy)) {
        const cx = (gx+0.5)*TILE, cy = (gy+0.5)*TILE;
        state.chests.push({ id: state.nextId++, x: cx, y: cy });
        addRing(cx, cy, 2.2, '#f5c451');
        return;
      }
    }
  }

  function spawnWildlife(kind) {
    const def = UNITS[kind];
    if (!def) return;
    for (let i = 0; i < 35; i++) {
      const gx = 16 + Math.floor(Math.random()*Math.max(10, COLS-32)), gy = 16 + Math.floor(Math.random()*Math.max(10, ROWS-32));
      if (state.land[gy]?.[gx] && !state.rocks[gy][gx] && !state.water[gy][gx] && !getBldgAt(gx,gy) && !getTowerAt(gx,gy)) {
        const wx = (gx+0.5)*TILE, wy = (gy+0.5)*TILE;
        state.units.push({
          id: state.nextId++, owner: 3, unitId: kind, x: wx, y: wy, homeX: wx, homeY: wy,
          hp: def.hp, maxHp: def.hp, oh: 0, dmg: def.dmg, armor: def.armor,
          atkCd: 0, bannerTimer: 0, slowTimer: 0, burnTimer: 0, burnDps: 0, burnTick: 0, burnOwner: 0,
          charmTimer: 0, charmOrigOwner: 0, inWater: false, onRoad: false,
          facing: Math.random()<0.5?1:-1, walkPhase: Math.random()*6, order: null, fleeTimer: 0, aggroId: null, wanderTimer: Math.random()*3
        });
        return;
      }
    }
  }

  function makePlayerState() {
    const deck = STARTER_DECK.length ? shuffle(STARTER_DECK) : Object.keys(CARDS).slice(0, 12);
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

  function initGame(mode = null) {
    state = null;
    pvpMode = mode;
    myId = pvpMode === 'guest' ? 2 : 1;
    opId = myId === 1 ? 2 : 1;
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

    let land, rocks, water, roads, veins, rawTowers, p1Start, p2Start;
    if (MAP_DATA) {
      COLS = MAP_DATA.cols; ROWS = MAP_DATA.rows; WW = COLS * TILE; WH = ROWS * TILE;
      land = MAP_DATA.land.map(r => [...r]);
      rocks = MAP_DATA.rocks.map(r => [...r]);
      water = MAP_DATA.water.map(r => [...r]);
      roads = MAP_DATA.roads.map(r => [...r]);
      veins = MAP_DATA.veins.map(v => ({ ...v }));
      rawTowers = MAP_DATA.towers;
      p1Start = MAP_DATA.p1; p2Start = MAP_DATA.p2;
    } else {
      COLS = 370; ROWS = 244; WW = COLS * TILE; WH = ROWS * TILE;
      ({ land, rocks, water, roads } = buildMapLayout());
      veins = [
        { gx:36,gy:50,w:3,h:3 },  { gx:36,gy:190,w:3,h:3 }, { gx:60,gy:120,w:3,h:3 },
        { gx:84,gy:50,w:3,h:3 },  { gx:84,gy:190,w:3,h:3 }, { gx:116,gy:50,w:3,h:3 }, { gx:116,gy:190,w:3,h:3 },
        { gx:140,gy:120,w:3,h:3 },{ gx:184,gy:120,w:3,h:3 },{ gx:228,gy:120,w:3,h:3 },
        { gx:250,gy:50,w:3,h:3 }, { gx:250,gy:190,w:3,h:3 },{ gx:284,gy:50,w:3,h:3 }, { gx:284,gy:190,w:3,h:3 },
        { gx:308,gy:120,w:3,h:3 },{ gx:330,gy:50,w:3,h:3 }, { gx:330,gy:190,w:3,h:3 }
      ];
      rawTowers = TOWER_SLOTS.map(([gx, gy]) => ({ gx, gy, w:4, h:4 }));
      p1Start = { gx:75, gy:120 }; p2Start = { gx:295, gy:120 };
    }

    const shuffledBonuses = shuffle(Object.keys(TOWER_DEFS));
    const mapTowers = rawTowers.map((t, i) => {
      const bKey = shuffledBonuses[i % shuffledBonuses.length], td = TOWER_DEFS[bKey];
      return { id:i+1, gx:t.gx, gy:t.gy, w:t.w||4, h:t.h||4, rad:4, p1:false, p2:false, bonus:bKey, name:td.name, desc:td.desc };
    });

    state = {
      time: 0, over: false, diff, land, rocks, water, roads,
      terrainProps: ART.buildProps(COLS, ROWS, land, rocks),
      gold: { 1: 75, 2: pvpMode ? 75 : prof.startGold },
      income: { 1: 0.6, 2: pvpMode ? 0.6 : prof.baseInc },
      wheat: { 1: 0, 2: 0 },
      wheatInc: { 1: 0, 2: 0 },
      stone: { 1: 0, 2: 0 },
      stoneInc: { 1: 0, 2: 0 },
      stoneTick: 0,
      towerBonus: { 1: 0, 2: 0 },
      peaceful: { 1: false, 2: false },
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
    }

    worldSz = ART.getWorldSize(COLS, ROWS);
    terrainCvs = ART.buildTerrain(COLS, ROWS, land, rocks, water, state.veins, roads);
    resizeCanvas();
    cam.zoom = 1.85;
    const anchor = myId === 1 ? p1Start : p2Start;
    const p0 = ART.gridToIso(anchor.gx + 2, anchor.gy + 2);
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
    if (ps.hand.length >= MAX_HAND) {
      ps.discardPile.push(cid);
      if (owner === myId) sfxUI('draw');
      return false;
    }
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
    requestAnimationFrame(() => {
      el.style.transform = `translate(${tx - side.left}px, ${rowEl.top - (side.top - 30) + 20}px) scale(0.95)`;
      el.style.opacity = '0.2';
    });
    setTimeout(() => el.remove(), 560);
  }

  const isBlocked = (gx, gy) => gx < 0 || gx >= COLS || gy < 0 || gy >= ROWS || !state.land[gy][gx] || state.rocks[gy][gx];
  const isWater = (gx, gy) => gx >= 0 && gx < COLS && gy >= 0 && gy < ROWS && state.water[gy][gx];
  const isRoad = (gx, gy) => gx >= 0 && gx < COLS && gy >= 0 && gy < ROWS && !!state.roads?.[gy]?.[gx];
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
    const hit = getBldgAt(gx, gy) || getBldgAt(gx + Math.floor(w/2), gy + Math.floor(h/2));
    if (hit && hit.owner === owner && hit.cardId === structId) return { ok:true, upg:true, target:hit };
    for (let y = gy; y < gy + h; y++) for (let x = gx; x < gx + w; x++) {
      if (isBlocked(x, y) || isWater(x, y) || getTowerAt(x, y) || getBldgAt(x, y)) return { ok:false };
      if (!c.veinHalf && structId !== 'mine' && isVein(x, y)) return { ok:false };
    }
    if (state.buildings.some(b => b.owner !== owner && rectsNear(foot, b, 4))) return { ok:false };
    return { ok:true };
  }

  function placeBuilding(owner, structId, gx, gy, free = false) {
    const c = getStructDef(structId); if (!c) return false;
    const chk = canPlace(owner, structId, gx, gy);
    if (!chk.ok) return false;
    if (chk.upg) {
      const b = chk.target, add = Math.round((c.hp || 200) * 0.45);
      b.lvl++; b.maxHp += add; b.hp = Math.min(b.maxHp, b.hp + add + 60);
      addText(b.x, b.y, `LVL ${b.lvl}!`, '#f5c451');
      if (!free) sfxAt('levelup', b.x, b.y);
      return true;
    }
    const w = c.w || 2, h = c.h || 2, cx = (gx+w/2)*TILE, cy = (gy+h/2)*TILE, hp = c.hp || 200;
    const bObj = { id: state.nextId++, owner, cardId: structId, gx, gy, w, h, x: cx, y: cy, lvl: 1, hp, maxHp: hp, oh: 0, timer: c.interval ? c.interval*0.35 : 0, atkCd: 0 };
    state.buildings.push(bObj);
    const wUnit = c.workerUnit || (structId === 'forge' ? 'blacksmith' : (structId === 'quarry' ? 'miner' : ((structId === 'farm' || structId === 'estate') ? 'farmer' : '')));
    const wCount = c.workerUnit ? (c.workerCount || 1) : (structId === 'forge' ? 1 : (structId === 'quarry' ? 2 : 3));
    if (wUnit && UNITS[wUnit]) {
      const sx = cx + (wCount === 1 ? (owner === 1 ? 28 : -28) : 0);
      for (let i = 0; i < wCount; i++) spawnUnit(owner, wUnit, sx, cy, { dmgMult:1, armor:0 }, bObj);
    }
    if (!free) { addRing(cx, cy, Math.max(w, h)*0.75, owner === 1 ? '#5eead4' : '#fb7185'); sfxAt('place', cx, cy); }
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
      const idx = q[head++], d = dist[idx], x = idx % COLS, y = (idx / COLS) | 0;
      if (x+1 < COLS && state.land[y][x+1] && !state.rocks[y][x+1] && dist[idx+1] === -1) { dist[idx+1] = d+1; q[tail++] = idx+1; }
      if (x-1 >= 0   && state.land[y][x-1] && !state.rocks[y][x-1] && dist[idx-1] === -1) { dist[idx-1] = d+1; q[tail++] = idx-1; }
      if (y+1 < ROWS && state.land[y+1][x] && !state.rocks[y+1][x] && dist[idx+COLS] === -1) { dist[idx+COLS] = d+1; q[tail++] = idx+COLS; }
      if (y-1 >= 0   && state.land[y-1][x] && !state.rocks[y-1][x] && dist[idx-COLS] === -1) { dist[idx-COLS] = d+1; q[tail++] = idx-COLS; }
    }
    return dist;
  }
  function recomputeFlow() { flow[1] = buildFlow(2); flow[2] = buildFlow(1); }

  const adjBldgs = (b, fn) => state.buildings.filter(o => o.owner === b.owner && o.id !== b.id && rectsNear(b, o, 2) && (!fn || fn(o)));

  function spawnUnit(owner, unitId, x, y, bonus = { dmgMult:1, armor:0 }, homeBldg = null) {
    const def = UNITS[unitId]; if (!def) return;
    const bns = state.bonuses[owner] || { hpMult:1, armor:0, overheal:0 };
    let ux = Math.max(TILE*2, Math.min(WW - TILE*2, x + (Math.random()-0.5)*22));
    let uy = Math.max(TILE*2, Math.min(WH - TILE*2, y + (Math.random()-0.5)*22));
    if (!def.flying && isBlocked(Math.floor(ux/TILE), Math.floor(uy/TILE))) { ux = x; uy = y; }
    const maxHp = Math.round(def.hp * (def.worker ? 1 : bns.hpMult));
    state.units.push({
      id: state.nextId++, owner, unitId, x: ux, y: uy, hp: maxHp, maxHp,
      oh: def.worker ? 0 : bns.overheal,
      dmg: Math.round(def.dmg * bonus.dmgMult), armor: def.armor + bonus.armor + (def.worker ? 0 : bns.armor),
      atkCd: Math.random()*0.2, bannerTimer: 0, slowTimer: 0, burnTimer: 0, burnDps: 0, burnTick: 0, burnOwner: 0,
      charmTimer: 0, charmOrigOwner: 0, workCd: 0, inWater: false, onRoad: false,
      facing: owner === 1 ? 1 : -1, walkPhase: Math.random()*6, order: null,
      homeId: homeBldg ? homeBldg.id : null, homeX: homeBldg ? homeBldg.x : ux, homeY: homeBldg ? homeBldg.y : uy,
      wanderX: ux, wanderY: uy, wanderTimer: Math.random()*2
    });
  }

  function addDmgNum(t, dmg, isB, netEv = true) {
    const v = Math.round(dmg);
    if (v <= 0 || state.effects.length > 150) return;
    if (netEv && pvpMode === 'host' && netEvents.length < 24) netEvents.push({ t:'dmg', x:Math.round(t.x), y:Math.round(t.y), v, isB, own:t.owner });
    const scary = t.owner === myId;
    state.effects.push({
      type:'dmg', x: t.x + (Math.random()-0.5)*14, y: t.y + (Math.random()-0.5)*10, z: isB ? 22 : 10,
      vx: (Math.random()-0.5)*12, text: scary ? `-${v}` : `${v}`, color: scary ? '#ff2a43' : '#ffffff',
      scary, big: v >= 24, t: 0, dur: 0.65
    });
  }

  function spawnDust(x, y, netEv = true) {
    if (netEv && pvpMode === 'host') netEvents.push({ t:'dust', x:Math.round(x), y:Math.round(y) });
    for (let i = 0; i < 7; i++) {
      state.effects.push({
        type:'dust', x: x + (Math.random()-0.5)*34, y: y + (Math.random()-0.5)*24,
        vx: (Math.random()-0.5)*22, vy: -14 - Math.random()*18,
        r: 7 + Math.random()*8, t: 0, dur: 0.85 + Math.random()*0.3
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

  function deployCard(owner, cardId, wx, wy, exactGx = null, exactGy = null) {
    const c = CARDS[cardId]; if (!c) return false;
    if (c.kind === 'building') {
      const sId = c.structure || cardId;
      const sc = getStructDef(sId) || c;
      const gx = exactGx !== null ? exactGx : Math.floor(wx / TILE - ((sc.w || 2) - 1) / 2);
      const gy = exactGy !== null ? exactGy : Math.floor(wy / TILE - ((sc.h || 2) - 1) / 2);
      return placeBuilding(owner, sId, gx, gy);
    }
    if (c.kind === 'unit') {
      if (!UNITS[c.unit]) return false;
      let sx = wx, sy = wy;
      if (!UNITS[c.unit].flying) {
        const open = findOpenSpot(wx, wy);
        if (!open) return false;
        sx = open.x; sy = open.y;
      }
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
        addRing(wx, wy, rad / TILE, c.freeze ? '#67e8f9' : (c.burnDps ? '#fb923c' : '#fb7185'));
        sfxAt(c.freeze ? 'frost' : 'boom', wx, wy);
        for (const u of state.units) if (u.owner !== owner && Math.hypot(u.x-wx, u.y-wy) <= rad) {
          applyDmg(u, c.dmg || 80, 'siege', true, false, owner, false);
          if (c.freeze) u.slowTimer = Math.max(u.slowTimer, c.freeze);
          if (c.burnDps > 0) applyBurn(u, c.burnDps, c.burnDur || 4, owner);
        }
        for (const b of state.buildings) if (b.owner !== owner && Math.hypot(b.x-wx, b.y-wy) <= rad) applyDmg(b, (c.dmg || 80)*0.5, 'siege', true, true, owner, false);
      }
      if (effs.has('freeze') && !effs.has('damage')) {
        addRing(wx, wy, rad / TILE, '#67e8f9'); sfxAt('frost', wx, wy);
        for (const u of state.units) if (u.owner !== owner && Math.hypot(u.x-wx, u.y-wy) <= rad) u.slowTimer = Math.max(u.slowTimer, c.freeze || c.dur || 4);
      }
      if (effs.has('burn') && !(effs.has('damage') && c.burnDps > 0)) {
        if (!effs.has('damage')) { addRing(wx, wy, rad / TILE, '#fb923c'); sfxAt('boom', wx, wy); }
        for (const u of state.units) if (u.owner !== owner && Math.hypot(u.x-wx, u.y-wy) <= rad) applyBurn(u, c.burnDps || 12, c.burnDur || c.dur || 5, owner);
      }
      if (effs.has('convert')) {
        addRing(wx, wy, rad / TILE, '#c084fc'); sfxAt('levelup', wx, wy);
        let cnt = 0;
        for (const u of state.units) if (u.owner !== owner && Math.hypot(u.x-wx, u.y-wy) <= rad) {
          if (!(u.charmTimer > 0)) u.charmOrigOwner = u.owner;
          u.owner = owner;
          u.charmTimer = c.dur ? c.dur : 0;
          u.order = null; u.aggroId = null; u.stallT = 0;
          u.facing = owner === 1 ? 1 : -1;
          state.selectedUnits.delete(u.id);
          cnt++;
        }
        if (cnt > 0) addText(wx, wy, `CONVERTED ${cnt}!`, '#c084fc');
      }
      if (effs.has('buff') || effs.has('chrono')) {
        addRing(wx, wy, rad / TILE, effs.has('chrono') ? '#c4b5fd' : '#f5c451'); sfxAt('levelup', wx, wy);
        for (const u of state.units) if (u.owner === owner && Math.hypot(u.x-wx, u.y-wy) <= rad) u.bannerTimer = Math.max(u.bannerTimer, c.dur || 8);
        if (effs.has('chrono')) for (const b of state.buildings) if (b.owner === owner) {
          const sd = getStructDef(b.cardId);
          if (sd?.bType === 'barracks') b.timer = sd.interval || 8;
        }
      }
      if (effs.has('repair')) {
        addRing(wx, wy, rad / TILE, '#4ade80'); sfxAt('heal', wx, wy);
        for (const b of state.buildings) if (b.owner === owner && Math.hypot(b.x-wx, b.y-wy) <= rad) b.hp = Math.min(b.maxHp, b.hp + (c.heal || 150));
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
        if (pvpMode === 'guest') NET.send({ type:'CHEST_PICK', id });
        else giveCardToHand(1, id);
        chestOpen = false; document.getElementById('chest-modal').style.display = 'none';
      };
      row.appendChild(div);
    }
    document.getElementById('chest-modal').style.display = 'flex';
  }

  const addRing = (x, y, r, color, netEv = true) => {
    state.effects.push({ type:'ring', x, y, r, color, t:0, dur:0.45 });
    if (netEv && pvpMode === 'host' && netEvents.length < 32) netEvents.push({ t:'ring', x:Math.round(x), y:Math.round(y), r, col:color });
  };
  const addText = (x, y, text, color, netEv = true) => {
    state.effects.push({ type:'text', x, y, text, color, t:0, dur:1.0 });
    if (netEv && pvpMode === 'host') netEvents.push({ t:'txt', x:Math.round(x), y:Math.round(y), s:text, col:color });
  };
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
    dealRaw(t, d);
    addDmgNum(t, d, isB);
    if (!isB) {
      if (attUnit && burnDps <= 0) {
        const aDef = UNITS[attUnit.unitId];
        if (aDef && aDef.burnDps > 0) { burnDps = aDef.burnDps; burnDur = aDef.burnDur || 4; }
      }
      if (burnDps > 0) applyBurn(t, burnDps, burnDur || 4, attOwner);
    }
    if (!isB && t.owner === 3) {
      if (attOwner === 1 || attOwner === 2) t.lastHitOwner = attOwner;
      if (attUnit) {
        if (t.unitId === 'deer') t.fleeTimer = 3.5;
        else t.aggroId = attUnit.id;
      }
    }
    if (isB && attUnit && state.bonuses[t.owner]?.thorns > 0 && (UNITS[attUnit.unitId]?.range || 0) <= 40) {
      const refl = d * state.bonuses[t.owner].thorns;
      dealRaw(attUnit, refl); addDmgNum(attUnit, refl, false);
    }
    if (playSfx) sfxAt(cls === 'siege' || cls === 'titan' ? 'boom' : 'hit', t.x, t.y);
  }
  function clampGroundUnit(u, def, prevX = u.x, prevY = u.y) {
    if (def.flying) return;
    const gx0 = Math.floor(u.x / TILE), gy0 = Math.floor(u.y / TILE);
    if (isBlocked(gx0, gy0)) {
      const pgx = Math.floor(prevX / TILE), pgy = Math.floor(prevY / TILE);
      if (!isBlocked(gx0, pgy)) u.y = prevY;
      else if (!isBlocked(pgx, gy0)) u.x = prevX;
      else if (!isBlocked(pgx, pgy)) { u.x = prevX; u.y = prevY; }
      else {
        const open = findOpenSpot(u.x, u.y);
        if (open) { u.x = open.x; u.y = open.y; }
      }
    }
    const gx = Math.floor(u.x / TILE), gy = Math.floor(u.y / TILE);
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const rx = gx + ox, ry = gy + oy;
      if (isBlocked(rx, ry)) {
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
      const sId = c.structure || cardId;
      const sc = getStructDef(sId) || c;
      if (sc.veinHalf || sId === 'mine') {
        const veins = state.veins.filter(v => v.gx >= minX && canPlace(2, sId, v.gx, v.gy).ok);
        if (veins.length) { const v = veins[Math.floor(Math.random()*veins.length)]; return placeBuilding(2, sId, v.gx, v.gy); }
      }
      const anchors = [...aiB];
      if (state.diff !== 'chill') {
        const openT = state.mapTowers.filter(mt => !mt.p2 && mt.gx >= minX);
        if (openT.length && Math.random() < 0.45) anchors.unshift(openT[Math.floor(Math.random()*openT.length)]);
      }
      for (let i = 0; i < 28; i++) {
        const anc = anchors[Math.floor(Math.random()*anchors.length)];
        const gx = anc.gx + Math.floor(Math.random()*16) - 8, gy = anc.gy + Math.floor(Math.random()*16) - 8;
        if (gx < minX) continue;
        const chk = canPlace(2, sId, gx, gy);
        if (chk.ok && (!chk.upg || i > 18)) return placeBuilding(2, sId, gx, gy);
      }
      return false;
    }
    if (c.kind === 'unit') {
      const front = aiB.reduce((a, b) => a.gx < b.gx ? a : b);
      const threat = state.units.find(u => u.owner === 1 && u.x > front.x - 280);
      if (threat) return deployCard(2, cardId, Math.min(WW - TILE*8, threat.x + 80), threat.y);
      const laneY = [0.21, 0.50, 0.79][Math.floor(Math.random()*3)] * ROWS * TILE;
      return deployCard(2, cardId, Math.max(front.x - 140, minX*TILE), laneY + (Math.random()-0.5)*40);
    }
    if (c.kind === 'spell') {
      const rawEff = c.spellEffect || (cardId === 'pot_of_greed' ? 'draw' : (cardId === 'repair' ? 'repair' : (cardId === 'chronomancer' ? 'chrono' : (cardId === 'banner' ? 'buff' : 'damage'))));
      const effs = new Set(String(rawEff).toLowerCase().split(/[+|]/).map(s => s.trim()).filter(Boolean));
      if (effs.has('damage') || effs.has('burn') || effs.has('convert') || effs.has('freeze')) {
        const pu = state.units.filter(u => u.owner === 1);
        const tgt = pu.length ? pu[Math.floor(Math.random()*pu.length)] : (effs.has('damage') ? state.buildings.find(b => b.owner === 1) : null);
        return tgt ? deployCard(2, cardId, tgt.x, tgt.y) : false;
      }
      if (effs.has('buff') || effs.has('chrono')) { const au = state.units.find(u => u.owner === 2 && !UNITS[u.unitId]?.worker); return au ? deployCard(2, cardId, au.x, au.y) : false; }
      if (effs.has('repair')) { const h = aiB.find(b => b.hp < b.maxHp*0.85); return h ? deployCard(2, cardId, h.x, h.y) : false; }
      if (effs.has('draw')) return deployCard(2, cardId, aiB[0].x, aiB[0].y);
    }
    return false;
  }

  function updateAI(dt) {
    const prof = AI_PROFILES[state.diff], aiB = state.buildings.filter(b => b.owner === 2), ps = state.p[2];
    if (!aiB.length) return;
    if (ps.hand.length < SOFT_HAND && (ps.drawTimer += dt) >= prof.drawInt) { ps.drawTimer -= prof.drawInt; drawCardToHand(2, false); }
    if ((state.aiPlayTimer -= dt) <= 0 && ps.hand.length > 0) {
      state.aiPlayTimer = prof.playInt * (0.8 + Math.random()*0.4);
      let played = false;
      for (let i = 0; i < ps.hand.length; i++) if (aiTryPlayCard(ps.hand[i], prof)) { ps.discardPile.push(ps.hand.splice(i, 1)[0]); played = true; break; }
      if (!played) ps.discardPile.push(ps.hand.shift());
    }
    if ((state.aiShopTimer -= dt) <= 0) {
      state.aiShopTimer = prof.shopInt * (0.8 + Math.random()*0.4);
      const aff = SHOP_WEIGHTS.map(([id]) => id).filter(id => CARDS[id] && state.gold[2] >= CARDS[id].cost && (state.time >= 60 || CARDS[id].kind !== 'unit'));
      if (aff.length) { const pick = aff[Math.floor(Math.random()*aff.length)]; state.gold[2] -= CARDS[pick].cost; giveCardToHand(2, pick); }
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

  function sendHostSnapshot(forceReliable = false) {
    const p2 = state.p[2];
    const hasCrit = forceReliable || netEvents.some(e => e.t === 'draw' || e.t === 'chest' || e.t === 'dust');
    NET.send({
      type:'SNAP', time:state.time, bns:state.bonuses, p2Peace:state.peaceful[2],
      b: state.buildings.map(b => [b.id, b.owner, b.cardId, b.gx, b.gy, b.w, b.h, b.lvl, Math.round(b.hp), b.maxHp, Math.round(b.oh||0), +(b.timer.toFixed(2))]),
      u: state.units.map(u => [u.id, u.owner, u.unitId, Math.round(u.x), Math.round(u.y), Math.round(u.hp), u.maxHp, Math.round(u.oh||0), u.facing, u.inWater?1:0, u.order?.type==='patrol'?1:0, u.dmg, u.armor, u.bannerTimer>0?1:0, u.slowTimer>0?1:0, u.burnTimer>0?1:0, u.charmTimer>0?1:0, u.onRoad?1:0]),
      pr: state.projectiles.map(p => [Math.round(p.x), Math.round(p.y), p.splash?1:0, p.color, p.pw||5, p.ph||3]),
      ch: state.chests.map(c => [c.id, Math.round(c.x), Math.round(c.y)]),
      tw: state.mapTowers.map(t => [t.p1?1:0, t.p2?1:0, t.bonus]),
      g: state.gold[2], inc: state.income[2],
      wh: state.wheat[2], whi: state.wheatInc[2],
      st: state.stone[2], sti: state.stoneInc[2],
      tb: state.towerBonus[2],
      p2: { h:p2.hand, dc:p2.drawPile.length, ds:p2.discardPile.length, dt:p2.drawTimer, sh:p2.shop },
      ev: netEvents,
      over: state.over ? (state.buildings.some(b => b.owner === 1) ? 1 : 2) : 0
    }, !hasCrit);
    netEvents = [];
  }

  function applyGuestSnapshot(m) {
    state.time = m.time;
    if (m.bns) state.bonuses = m.bns;
    if (m.p2Peace !== undefined) state.peaceful[2] = m.p2Peace;
    state.buildings = m.b.map(([id, owner, cardId, gx, gy, w, h, lvl, hp, maxHp, oh, timer]) => ({ id, owner, cardId, gx, gy, w, h, x:(gx+w/2)*TILE, y:(gy+h/2)*TILE, lvl, hp, maxHp, oh, timer }));
    const oldMap = new Map(state.units.map(u => [u.id, u]));
    state.units = m.u.map(([id, owner, unitId, x, y, hp, maxHp, oh, facing, inWater, patrol, dmg, armor, ban, slw, brn, chm, rd]) => {
      const prev = oldMap.get(id);
      return { id, owner, unitId, x: prev ? prev.x + (x - prev.x)*0.45 : x, y: prev ? prev.y + (y - prev.y)*0.45 : y, tx:x, ty:y, hp, maxHp, oh, facing, inWater:!!inWater, dmg, armor, bannerTimer:ban?1:0, slowTimer:slw?1:0, burnTimer:brn?1:0, charmTimer:chm?1:0, onRoad:!!rd, order: patrol ? { type:'patrol' } : null, walkPhase: prev ? prev.walkPhase : Math.random()*6 };
    });
    state.projectiles = m.pr.map(([x, y, splash, color, pw, ph]) => ({ x, y, splash, color, pw: pw||5, ph: ph||3 }));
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
      else if (ev.t === 'ring') addRing(ev.x, ev.y, ev.r, ev.col, false);
      else if (ev.t === 'txt') addText(ev.x, ev.y, ev.s, ev.col, false);
      else if (ev.t === 'dust') spawnDust(ev.x, ev.y, false);
      else if (ev.t === 'sfx') sfxAt(ev.k, ev.x, ev.y, false);
      else if (ev.t === 'draw') { flyDrawAnim(ev.id); sfxUI('draw'); }
      else if (ev.t === 'chest') openChestModal(ev.choices);
    }
    if (m.over && !state.over) {
      state.over = true; shopOpen = false; chestOpen = false;
      document.getElementById('shop-modal').style.display = 'none';
      document.getElementById('chest-modal').style.display = 'none';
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
      if (msg.idx >= 0 && msg.idx < p2.hand.length) p2.discardPile.push(p2.hand.splice(msg.idx, 1)[0]);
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
        if (msg.patrolId) { u.order = { type:'patrol', bldgId:msg.patrolId, angle:(idx++ / total)*Math.PI*2 }; if (!UNITS[u.unitId]?.worker) u.oh = Math.max(u.oh, 25); }
        else u.order = msg.tgtId ? { type:'attack', id:msg.tgtId } : { type:'move', x:msg.x + (Math.random()-0.5)*16, y:msg.y + (Math.random()-0.5)*16 };
      }
    } else if (msg.type === 'CHEST_PICK') {
      if (msg.id && p2.pendingChest?.includes(msg.id)) giveCardToHand(2, msg.id);
      p2.pendingChest = null;
      sendHostSnapshot(true);
    } else if (msg.type === 'PEACE') {
      state.peaceful[2] = !!msg.val;
    }
  }

  function update(rawDt) {
    stepCam(rawDt);
    if (pvpMode === 'host' && state.over && (pingT += rawDt) >= 3.0) { pingT = 0; NET.send({ type:'PING' }); }
    if (chestOpen && pvpMode && (chestAutoTimer -= rawDt) <= 0) { chestOpen = false; document.getElementById('chest-modal').style.display = 'none'; }
    if (paused || (!pvpMode && chestOpen) || state.over) return;

    if (pvpMode === 'guest') {
      for (const u of state.units) { u.walkPhase += rawDt * (u.inWater ? 6 : 11); if (u.tx !== undefined) { u.x += (u.tx - u.x)*0.25; u.y += (u.ty - u.y)*0.25; } }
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

    for (const ow of (pvpMode ? [1, 2] : [1])) {
      const ps = state.p[ow];
      if (ps.hand.length < SOFT_HAND) {
        if ((ps.drawTimer += dt * bns[ow].drawSpd) >= DRAW_INT) { ps.drawTimer -= DRAW_INT; drawCardToHand(ow, true); }
      } else ps.drawTimer = 0;
    }

    if ((state.chestTimer -= dt) <= 0) { state.chestTimer = 60; spawnChest(false); }
    if ((state.wildTimer -= dt) <= 0) {
      state.wildTimer = 35;
      const wildCount = state.units.filter(u => u.owner === 3).length;
      const wildKinds = ['deer','deer','bear','dryad'].filter(k => UNITS[k]);
      if (wildCount < 16 && wildKinds.length) spawnWildlife(wildKinds[Math.floor(Math.random()*wildKinds.length)]);
    }

    const prof = AI_PROFILES[state.diff], inc = { 1:0.6, 2: pvpMode ? 0.6 : prof.baseInc };
    const whInc = { 1:0, 2:0 }, stInc = { 1:0, 2:0 };
    for (const b of state.buildings) {
      if (bns[b.owner].regen > 0 && b.hp < b.maxHp) b.hp = Math.min(b.maxHp, b.hp + bns[b.owner].regen * dt);
      const c = getStructDef(b.cardId); if (!c) continue;
      if (c.bType === 'econ') {
        const wm = adjBldgs(b, o => (getStructDef(o.cardId)?.adjGold || 0) > 0);
        const m = 1 + (b.lvl - 1)*0.45 + wm.reduce((s, w) => s + (getStructDef(w.cardId).adjGold * w.lvl), 0);
        const veinMult = ((c.veinHalf || b.cardId === 'mine') && !mineOnVein(b)) ? 0.5 : 1.0;
        const aiMult = !pvpMode && b.owner === 2 ? prof.econMult : 1;
        inc[b.owner] += (c.income || 0) * veinMult * m * aiMult;
        whInc[b.owner] += (c.wheatIncome || 0) * m * aiMult;
        stInc[b.owner] += (c.stoneIncome || 0) * m * aiMult;
      }
      if (c.bType === 'barracks' && c.unit && UNITS[c.unit]) {
        const cl = adjBldgs(b, o => (getStructDef(o.cardId)?.adjSpawn || 0) > 0);
        const iv = c.interval || 9.0;
        b.timer += dt * (1 + (b.lvl - 1)*0.22 + cl.reduce((s, x) => s + (getStructDef(x.cardId).adjSpawn * x.lvl), 0)) * bns[b.owner].spawn;
        if (b.timer >= iv) {
          b.timer -= iv;
          const fg = adjBldgs(b, o => { const sd = getStructDef(o.cardId); return (sd?.adjDmg || 0) > 0 || (sd?.adjArmor || 0) > 0; });
          const dmgM = 1 + (b.lvl - 1)*0.22 + fg.reduce((s, f) => s + (getStructDef(f.cardId).adjDmg || 0) * f.lvl, 0);
          const armB = fg.reduce((s, f) => s + (getStructDef(f.cardId).adjArmor || 0) * f.lvl, 0);
          const sx = b.x + (b.owner === 1 ? (b.w*TILE/2 + 12) : -(b.w*TILE/2 + 12));
          for (let i = 0; i < (c.count || 1); i++) spawnUnit(b.owner, c.unit, sx, b.y, { dmgMult:dmgM, armor:armB });
          if (state.wheat[b.owner] >= 6) {
            state.wheat[b.owner] -= 6;
            b.timer = Math.min(iv * 0.9, b.timer + iv * 0.35);
            addRing(b.x, b.y, Math.max(b.w, b.h)*0.75, '#fde047');
          } else {
            addRing(b.x, b.y, Math.max(b.w, b.h)*0.6, b.owner === 1 ? '#5eead4' : '#fb7185');
          }
          sfxAt('spawn', b.x, b.y);
        }
      }
      if (c.range && (b.atkCd -= dt * bns[b.owner].atkSpd) <= 0) {
        const fg = adjBldgs(b, o => (getStructDef(o.cardId)?.adjDmg || 0) > 0);
        const dmg = ((c.dmg || 15) + (b.lvl - 1)*8) * (1 + fg.reduce((s, f) => s + (getStructDef(f.cardId).adjDmg || 0) * f.lvl, 0));
        let best = null, bd = c.range * bns[b.owner].range;
        for (const u of state.units) if (u.owner !== b.owner && u.owner !== 3) { const d = Math.hypot(u.x-b.x, u.y-b.y); if (d <= bd) { bd = d; best = u; } }
        if (best) {
          b.atkCd = c.cd || 1.0; sfxAt('bow', b.x, b.y);
          const pSz = c.projSize || (c.splash ? 7 : 5);
          const pCol = c.projColor || (c.splash ? '#fb923c' : (b.owner === 1 ? '#67e8f9' : '#fda4af'));
          const pSpd = c.projSpd || 390;
          state.projectiles.push({
            owner:b.owner, x:b.x, y:b.y, target:best, tx:best.x, ty:best.y,
            isB:false, spd:pSpd, dmg, cls:'ranged', ap:true, splash:c.splash||0,
            color:pCol, pw:pSz, ph:c.splash ? pSz : Math.max(2, Math.round(pSz * 0.6)),
            burnDps: c.burnDps || 0, burnDur: c.burnDur || 0
          });
        }
      }
      if ((c.healPerSec || 0) > 0 && (b.timer += dt) >= 1) {
        b.timer -= 1;
        const h = c.healPerSec + (b.lvl - 1)*(c.healLvlBonus || 6), rad = c.healRadius || 120; let ok = false;
        for (const u of state.units) if (u.owner === b.owner && u.hp < u.maxHp && Math.hypot(u.x-b.x, u.y-b.y) <= rad) { u.hp = Math.min(u.maxHp, u.hp+h); ok = true; }
        if (ok) { addRing(b.x, b.y, rad/TILE, 'rgba(74,222,128,0.45)'); sfxAt('heal', b.x, b.y); }
      }
    }
    inc[1] *= bns[1].gold; inc[2] *= bns[2].gold;
    state.income = inc; state.gold[1] += inc[1]*dt; state.gold[2] += inc[2]*dt;
    state.wheatInc = whInc; state.wheat[1] += whInc[1]*dt; state.wheat[2] += whInc[2]*dt;
    state.stoneInc = stInc; state.stone[1] += stInc[1]*dt; state.stone[2] += stInc[2]*dt;

    if ((state.stoneTick += dt) >= 0.5) {
      state.stoneTick -= 0.5;
      for (const ow of [1, 2]) if (state.stone[ow] >= 2) {
        let tgtB = null, lowPct = 1;
        for (const b of state.buildings) if (b.owner === ow && b.hp < b.maxHp) {
          const pct = b.hp / b.maxHp;
          if (pct < lowPct) { lowPct = pct; tgtB = b; }
        }
        if (tgtB) {
          state.stone[ow] -= 2;
          tgtB.hp = Math.min(tgtB.maxHp, tgtB.hp + 18);
          addRing(tgtB.x, tgtB.y, Math.max(tgtB.w, tgtB.h)*0.5, '#cbd5e1');
        }
      }
    }

    for (const u of state.units) {
      const def = UNITS[u.unitId]; if (!def) continue;
      const prevX = u.x, prevY = u.y;
      const myBns = bns[u.owner] || { move:1, atkSpd:1, range:1, regen:0 };
      if (myBns.regen > 0 && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + myBns.regen * dt);
      if (u.bannerTimer > 0) u.bannerTimer -= dt;
      if (u.slowTimer > 0) u.slowTimer -= dt;

      if (u.charmTimer > 0) {
        u.charmTimer -= dt;
        if (u.charmTimer <= 0) {
          u.charmTimer = 0;
          if (u.charmOrigOwner) {
            u.owner = u.charmOrigOwner;
            u.charmOrigOwner = 0;
            u.order = null; u.aggroId = null; u.stallT = 0;
            u.facing = u.owner === 1 ? 1 : -1;
            state.selectedUnits.delete(u.id);
            addRing(u.x, u.y, 1.0, '#c084fc');
          }
        }
      }

      const ugx = Math.floor(u.x/TILE), ugy = Math.floor(u.y/TILE);
      u.inWater = !def.flying && isWater(ugx, ugy);
      u.onRoad = !def.flying && !u.inWater && isRoad(ugx, ugy);

      if (u.burnTimer > 0) {
        if (u.inWater) {
          u.burnTimer = 0; u.burnDps = 0; u.burnTick = 0;
          addRing(u.x, u.y, 1.0, '#67e8f9');
        } else {
          u.burnTimer -= dt;
          u.burnTick = (u.burnTick || 0) + dt;
          if (u.burnTick >= 0.5) {
            u.burnTick -= 0.5;
            const bDmg = u.burnDps * 0.5;
            dealRaw(u, bDmg);
            addDmgNum(u, bDmg, false);
            if (u.owner === 3 && (u.burnOwner === 1 || u.burnOwner === 2)) u.lastHitOwner = u.burnOwner;
          }
          if (u.burnTimer <= 0) { u.burnTimer = 0; u.burnDps = 0; u.burnTick = 0; }
        }
      }

      const haste = (u.bannerTimer>0?1.5:1.0) * (u.slowTimer>0?0.35:1.0);
      const moveSpd = def.spd * haste * myBns.move * (u.inWater ? 0.5 : (u.onRoad ? 1.12 : 1.0));
      u.atkCd -= dt * haste * myBns.atkSpd;

      if (u.owner === 1 || u.owner === 2) {
        for (let ci = state.chests.length - 1; ci >= 0; ci--) {
          const ch = state.chests[ci];
          if (Math.hypot(u.x - ch.x, u.y - ch.y) <= 28) {
            state.chests.splice(ci, 1); addRing(ch.x, ch.y, 2.2, '#f5c451');
            let cPool = state.time < 60 ? CHEST_POOL.filter(id => CARDS[id] && CARDS[id].kind !== 'unit') : CHEST_POOL.filter(id => !!CARDS[id]);
            if (!cPool.length) cPool = CHEST_POOL.filter(id => !!CARDS[id]);
            if (!cPool.length) {
              state.gold[u.owner] += 45; addText(ch.x, ch.y, '+45g!', '#f5c451');
            } else {
              const choices = shuffle(cPool).slice(0, Math.min(3, cPool.length));
              if (u.owner === 1) openChestModal(choices);
              else if (pvpMode === 'host') { state.p[2].pendingChest = choices; netEvents.push({ t:'chest', choices }); }
              else giveCardToHand(2, choices[0]);
            }
          }
        }
      }

      if (u.owner === 3) {
        if (u.unitId === 'deer') {
          if (u.fleeTimer > 0) u.fleeTimer -= dt;
          const scare = state.units.find(e => e.owner !== 3 && Math.hypot(e.x-u.x, e.y-u.y) <= 85);
          if (scare || u.fleeTimer > 0) {
            const src = scare || { x:u.homeX, y:u.homeY };
            const dx = u.x - src.x, dy = u.y - src.y, d = Math.hypot(dx, dy) || 1;
            u.x += (dx/d)*moveSpd*dt; u.y += (dy/d)*moveSpd*dt; u.facing = dx>=0?1:-1; u.walkPhase += dt*12;
          } else {
            if ((u.wanderTimer -= dt) <= 0) { u.wanderTimer = 2 + Math.random()*3; u.wanderX = u.homeX + (Math.random()-0.5)*140; u.wanderY = u.homeY + (Math.random()-0.5)*140; }
            const dx = u.wanderX - u.x, dy = u.wanderY - u.y, d = Math.hypot(dx, dy);
            if (d > 8) { u.x += (dx/d)*moveSpd*0.4*dt; u.y += (dy/d)*moveSpd*0.4*dt; u.facing=(dx-dy)>=0?1:-1; u.walkPhase += dt*6; }
          }
          clampGroundUnit(u, def, prevX, prevY); u._px = u.x; u._py = u.y;
          continue;
        }
        let wTgt = null;
        if (u.unitId === 'bear') {
          let bestD = 155;
          for (const e of state.units) {
            if (e.owner === 3 || Math.hypot(e.x - u.homeX, e.y - u.homeY) > 260) continue;
            const d = Math.hypot(e.x - u.x, e.y - u.y);
            if (d < bestD) { bestD = d; wTgt = e; }
          }
          if (!wTgt && u.aggroId) {
            const ag = state.units.find(e => e.id === u.aggroId);
            if (ag && Math.hypot(ag.x - u.homeX, ag.y - u.homeY) <= 260) wTgt = ag;
            else u.aggroId = null;
          }
        } else {
          wTgt = u.aggroId ? state.units.find(e => e.id === u.aggroId) : null;
          if (wTgt && Math.hypot(wTgt.x - u.homeX, wTgt.y - u.homeY) > 220) { wTgt = null; u.aggroId = null; }
        }
        if (wTgt) {
          const dx = wTgt.x - u.x, dy = wTgt.y - u.y, dist = Math.hypot(dx, dy);
          if (Math.abs(dx-dy) > 1) u.facing = (dx-dy)>=0?1:-1;
          if (dist <= def.range + (UNITS[wTgt.unitId]?.r || 9)) {
            if (u.atkCd <= 0) {
              u.atkCd = def.cd;
              if (def.range > 40) {
                sfxAt('bow', u.x, u.y);
                const pSz = def.projSize || (def.splash ? 7 : 5);
                const pCol = def.projColor || (def.splash ? '#fb923c' : '#4ade80');
                const pSpd = def.projSpd || 320;
                state.projectiles.push({
                  owner:3, x:u.x, y:u.y, target:wTgt, tx:wTgt.x, ty:wTgt.y,
                  isB:false, spd:pSpd, dmg:u.dmg, cls:def.cls, ap:def.ap, splash:def.splash||0,
                  color:pCol, pw:pSz, ph:def.splash ? pSz : Math.max(2, Math.round(pSz * 0.6)),
                  burnDps: def.burnDps || 0, burnDur: def.burnDur || 0
                });
              } else applyDmg(wTgt, u.dmg, def.cls, def.ap, false, 3, true, u);
            }
          } else { u.x += (dx/dist)*moveSpd*dt; u.y += (dy/dist)*moveSpd*dt; u.walkPhase += dt*10; }
        } else {
          if ((u.wanderTimer -= dt) <= 0) { u.wanderTimer = 2.5 + Math.random()*3; u.wanderX = u.homeX + (Math.random()-0.5)*110; u.wanderY = u.homeY + (Math.random()-0.5)*110; }
          const dx = u.wanderX - u.x, dy = u.wanderY - u.y, d = Math.hypot(dx, dy);
          if (d > 8) { u.x += (dx/d)*moveSpd*0.45*dt; u.y += (dy/d)*moveSpd*0.45*dt; u.facing=(dx-dy)>=0?1:-1; u.walkPhase += dt*6; }
        }
        clampGroundUnit(u, def, prevX, prevY); u._px = u.x; u._py = u.y;
        continue;
      }

      let bsBusy = false;
      if (u.unitId === 'blacksmith') {
        const anchorB = u.order?.type === 'patrol' ? state.buildings.find(b => b.id === u.order.bldgId) : null;
        const centerX = anchorB ? anchorB.x : u.x, centerY = anchorB ? anchorB.y : u.y;
        if ((u.workCd -= dt) <= 0) {
          const need = state.buildings.find(b => b.owner === u.owner && Math.hypot(b.x - centerX, b.y - centerY) <= 155 && (b.hp < b.maxHp || b.oh < 50));
          if (need) {
            const dist = Math.hypot(need.x - u.x, need.y - u.y);
            if (dist <= Math.max(need.w, need.h)*TILE*0.5 + 32) {
              u.workCd = 0.85;
              if (need.hp < need.maxHp) need.hp = Math.min(need.maxHp, need.hp + 16);
              if (need.oh < 50) need.oh = Math.min(50, (need.oh || 0) + 15);
              addRing(need.x, need.y, Math.max(need.w, need.h)*0.55, '#f5c451'); sfxAt('place', need.x, need.y);
            } else {
              const dx = need.x - u.x, dy = need.y - u.y;
              u.x += (dx/dist)*moveSpd*dt; u.y += (dy/dist)*moveSpd*dt; u.facing=(dx-dy)>=0?1:-1; u.walkPhase += dt*9;
              bsBusy = true;
            }
          }
        }
      }

      const isIdleWorker = u.unitId === 'farmer' || u.unitId === 'miner' || u.unitId === 'blacksmith';
      if (!bsBusy) {
        let tgt = null, isB = false, patrolGoal = null, movedByOrder = false;
        if (u.order && u.order.type === 'move') {
          const dx = u.order.x - u.x, dy = u.order.y - u.y, d = Math.hypot(dx, dy);
          if (d < 12) { u.order = null; u.stallT = 0; u.wanderX = u.x; u.wanderY = u.y; }
          else {
            u.x += (dx/d)*moveSpd*dt; u.y += (dy/d)*moveSpd*dt;
            if (Math.abs(dx-dy)>1) u.facing=(dx-dy)>=0?1:-1;
            u.walkPhase += dt*(u.inWater?6:11);
            clampGroundUnit(u, def, prevX, prevY);
            if (!def.flying && Math.hypot(u.x - prevX, u.y - prevY) < moveSpd * dt * 0.15) {
              u.stallT = (u.stallT || 0) + dt;
              if (u.stallT > 0.35) { u.order = null; u.stallT = 0; }
            } else u.stallT = 0;
            movedByOrder = true;
          }
        } else if (u.order && u.order.type === 'attack') {
          const f = state.units.find(e => e.id === u.order.id) || state.buildings.find(e => e.id === u.order.id);
          if (!f) u.order = null; else { tgt = f; isB = !!f.cardId; }
        } else if (u.order && u.order.type === 'patrol') {
          const pb = state.buildings.find(b => b.id === u.order.bldgId);
          if (!pb) u.order = null;
          else {
            const pRad = (Math.max(pb.w, pb.h) * 0.5 + 2.4) * TILE;
            if (u.unitId !== 'blacksmith') {
              let best = 240;
              for (const e of state.units) if (e.owner !== u.owner && e.owner !== 3) {
                const du = Math.hypot(e.x-u.x, e.y-u.y), db = Math.hypot(e.x-pb.x, e.y-pb.y);
                if (db <= 320 && (du < best || db < 220)) { best = Math.min(best, du); tgt = e; isB = false; }
              }
            }
            if (!tgt) {
              const gx = pb.x + Math.cos(u.order.angle)*pRad, gy = pb.y + Math.sin(u.order.angle)*pRad;
              if (!def.flying && isBlocked(Math.floor(gx/TILE), Math.floor(gy/TILE))) u.order.angle += dt*3.5;
              else if (Math.hypot(gx-u.x, gy-u.y) < 42) u.order.angle += dt*(moveSpd/pRad);
              patrolGoal = { x: Math.max(TILE*2, Math.min(WW-TILE*2, pb.x+Math.cos(u.order.angle)*pRad)), y: Math.max(TILE*2, Math.min(WH-TILE*2, pb.y+Math.sin(u.order.angle)*pRad)) };
            }
          }
        }

        const isFieldWorker = u.unitId === 'farmer' || u.unitId === 'miner';
        if (!movedByOrder && !tgt && !patrolGoal && u.unitId !== 'blacksmith') {
          const scanR = isFieldWorker ? 95 : (state.peaceful[u.owner] ? 150 : 240);
          if (!isFieldWorker) {
            let wallBest = Infinity;
            for (const b of state.buildings) {
              const sd = getStructDef(b.cardId);
              const tr = sd?.tauntRadius || (b.cardId === 'wall' ? 135 : 0);
              if (b.owner !== u.owner && tr > 0) {
                const d = Math.hypot(b.x-u.x, b.y-u.y);
                if (d <= tr && d < wallBest) { wallBest = d; tgt = b; isB = true; }
              }
            }
          }
          if (!tgt) {
            let best = scanR;
            for (const e of state.units) if (e.owner !== u.owner && e.owner !== 3) { const d = Math.hypot(e.x-u.x, e.y-u.y); if (d < best) { best=d; tgt=e; isB=false; } }
          }
          if (!tgt && !isFieldWorker && !state.peaceful[u.owner]) {
            let bb = 195;
            for (const b of state.buildings) if (b.owner !== u.owner) { const d = Math.hypot(b.x-u.x, b.y-u.y); if (d < bb) { bb=d; tgt=b; isB=true; } }
          }
        }

        if (!movedByOrder) {
          if (tgt) {
            const dx = tgt.x - u.x, dy = tgt.y - u.y, dist = Math.hypot(dx, dy);
            if (Math.abs(dx-dy) > 1) u.facing = (dx-dy)>=0?1:-1;
            const pad = isB ? (Math.max(tgt.w, tgt.h)*TILE*0.45) : (UNITS[tgt.unitId]?.r || 9);
            const effRng = def.range * (def.range > 40 ? myBns.range : 1);
            if (dist <= effRng + pad) {
              if (u.atkCd <= 0) {
                u.atkCd = def.cd; const dmg = u.dmg * (u.bannerTimer>0?1.45:1.0);
                if (def.range > 40) {
                  sfxAt(def.splash ? 'boom' : 'bow', u.x, u.y);
                  const pSz = def.projSize || (def.splash ? 7 : 5);
                  const pCol = def.projColor || (u.unitId==='wyvern' ? '#fb923c' : (u.unitId==='airship' ? '#f5c451' : (def.splash ? '#fb923c' : (u.owner===1?'#67e8f9':'#fda4af'))));
                  const pSpd = def.projSpd || (def.splash ? 245 : 350);
                  state.projectiles.push({
                    owner:u.owner, x:u.x, y:u.y, target:tgt, tx:tgt.x, ty:tgt.y, isB,
                    spd:pSpd, dmg, cls:def.cls, ap:def.ap, splash:def.splash,
                    color:pCol, pw:pSz, ph:def.splash ? pSz : Math.max(2, Math.round(pSz * 0.6)),
                    attUnit:u, burnDps: def.burnDps || 0, burnDur: def.burnDur || 0
                  });
                } else if (def.splash > 0) {
                  addRing(tgt.x, tgt.y, def.splash/TILE, '#fb923c'); sfxAt('boom', tgt.x, tgt.y);
                  for (const e of state.units) if (e.owner!==u.owner && e.owner!==3 && Math.hypot(e.x-tgt.x,e.y-tgt.y)<=def.splash) applyDmg(e,dmg,def.cls,def.ap,false,u.owner,false,u);
                  for (const b of state.buildings) if (b.owner!==u.owner && Math.hypot(b.x-tgt.x,b.y-tgt.y)<=def.splash) applyDmg(b,dmg,def.cls,def.ap,true,u.owner,false,u);
                } else applyDmg(tgt, dmg, def.cls, def.ap, isB, u.owner, true, u);
              }
            } else { u.x += (dx/dist)*moveSpd*dt; u.y += (dy/dist)*moveSpd*dt; u.walkPhase += dt*(u.inWater?6:11); }
          } else if (patrolGoal) {
            const dx = patrolGoal.x - u.x, dy = patrolGoal.y - u.y, d = Math.hypot(dx, dy);
            if (d > 4) { u.x += (dx/d)*moveSpd*dt; u.y += (dy/d)*moveSpd*dt; if (Math.abs(dx-dy)>0.5) u.facing=(dx-dy)>=0?1:-1; u.walkPhase += dt*(u.inWater?6:11); }
          } else if (isIdleWorker || state.peaceful[u.owner]) {
            const ax = isIdleWorker ? u.homeX : u.wanderX;
            const ay = isIdleWorker ? u.homeY : u.wanderY;
            if ((u.wanderTimer -= dt) <= 0) {
              u.wanderTimer = 2 + Math.random()*3;
              const rSpan = isFieldWorker ? 95 : 70;
              u.wanderX = ax + (Math.random()-0.5)*rSpan; u.wanderY = ay + (Math.random()-0.5)*rSpan;
            }
            const dx = u.wanderX - u.x, dy = u.wanderY - u.y, d = Math.hypot(dx, dy);
            if (d > 8) { u.x += (dx/d)*moveSpd*0.55*dt; u.y += (dy/d)*moveSpd*0.55*dt; if (Math.abs(dx-dy)>0.5) u.facing=(dx-dy)>=0?1:-1; u.walkPhase += dt*6; }
          } else if (def.flying) {
            let bestB = null, bestBD = Infinity;
            for (const b of state.buildings) if (b.owner !== u.owner) {
              const d = Math.hypot(b.x - u.x, b.y - u.y);
              if (d < bestBD) { bestBD = d; bestB = b; }
            }
            if (bestB) {
              const dx = bestB.x - u.x, dy = bestB.y - u.y, d = Math.hypot(dx, dy);
              if (d > 1) { u.x += (dx/d)*moveSpd*dt; u.y += (dy/d)*moveSpd*dt; if (Math.abs(dx-dy)>0.5) u.facing=(dx-dy)>=0?1:-1; u.walkPhase += dt*11; }
            }
          } else {
            const fg = flow[u.owner], gx = Math.max(0, Math.min(COLS-1, ugx)), gy = Math.max(0, Math.min(ROWS-1, ugy));
            const curD = fg ? fg[gy*COLS+gx] : -1;
            if (curD > 0) {
              let bestD = curD, bx = gx, by = gy;
              for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
                const nx = gx+dx, ny = gy+dy;
                if (nx>=0 && nx<COLS && ny>=0 && ny<ROWS && state.land[ny][nx] && !state.rocks[ny][nx]) {
                  const nd = fg[ny*COLS+nx];
                  if (nd >= 0 && nd < bestD && !(dx && dy && (state.rocks[gy][nx]||state.rocks[ny][gx]))) { bestD=nd; bx=nx; by=ny; }
                }
              }
              const tx = (bx+0.5)*TILE, ty = (by+0.5)*TILE;
              const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy);
              if (d > 1) { u.x += (dx/d)*moveSpd*dt; u.y += (dy/d)*moveSpd*dt; if (Math.abs(dx-dy)>0.5) u.facing=(dx-dy)>=0?1:-1; u.walkPhase += dt*(u.inWater?6:11); }
              u.wanderX = u.x; u.wanderY = u.y;
            }
          }
        }
      }

      clampGroundUnit(u, def, prevX, prevY);
      u._px = u.x; u._py = u.y;
    }

    for (let i = 0; i < state.units.length; i++) {
      const a = state.units[i], defA = UNITS[a.unitId] || { r:9 };
      for (let j = i+1; j < state.units.length; j++) {
        const b = state.units[j], defB = UNITS[b.unitId] || { r:9 };
        if (!!defA.flying !== !!defB.flying) continue;
        const dx = b.x-a.x, dy = b.y-a.y, d2 = dx*dx+dy*dy, m = defA.r + defB.r + 1;
        if (d2 > 0 && d2 < m*m) { const d = Math.sqrt(d2), p = (m-d)*0.35, nx = dx/d, ny = dy/d; a.x -= nx*p; a.y -= ny*p; b.x += nx*p; b.y += ny*p; }
      }
      clampGroundUnit(a, defA, a._px ?? a.x, a._py ?? a.y);
      a.x = Math.max(TILE, Math.min(WW - TILE, a.x)); a.y = Math.max(TILE, Math.min(WH - TILE, a.y));
    }

    for (let i = state.projectiles.length - 1; i >= 0; i--) {
      const p = state.projectiles[i];
      if (p.target && p.target.hp > 0) { p.tx = p.target.x; p.ty = p.target.y; }
      const dx = p.tx-p.x, dy = p.ty-p.y, d = Math.hypot(dx, dy);
      if (d <= p.spd*dt + 4) {
        if (p.splash > 0) {
          addRing(p.tx, p.ty, p.splash/TILE, '#fb923c'); sfxAt('boom', p.tx, p.ty);
          for (const e of state.units) if (e.owner!==3 && e.owner!==p.owner && Math.hypot(e.x-p.tx,e.y-p.ty)<=p.splash) applyDmg(e,p.dmg,p.cls,p.ap,false,p.owner,false,p.attUnit,p.burnDps||0,p.burnDur||0);
          for (const b of state.buildings) if (b.owner!==p.owner && Math.hypot(b.x-p.tx,b.y-p.ty)<=p.splash) applyDmg(b,p.dmg,p.cls,p.ap,true,p.owner,false,p.attUnit);
        } else if (p.target && p.target.hp > 0 && p.target.owner !== p.owner) {
          applyDmg(p.target, p.dmg, p.cls, p.ap, p.isB, p.owner, true, p.attUnit, p.burnDps||0, p.burnDur||0);
        }
        state.projectiles.splice(i, 1);
      } else { p.x += (dx/d)*p.spd*dt; p.y += (dy/d)*p.spd*dt; }
    }

    let deathPasses = 0;
    while (deathPasses++ < 6) {
      const dead = [];
      for (let i = state.units.length - 1; i >= 0; i--) {
        if (state.units[i].hp <= 0) {
          const u = state.units.splice(i, 1)[0];
          state.selectedUnits.delete(u.id);
          dead.push(u);
        }
      }
      if (!dead.length) break;
      for (const u of dead) {
        const def = UNITS[u.unitId];
        if (u.owner === 3) {
          const killer = u.lastHitOwner || (u.aggroId ? (state.units.find(x => x.id === u.aggroId)?.owner || 1) : 1);
          if (killer === 1 || killer === 2) state.gold[killer] += (u.unitId === 'deer' ? 12 : 25) * (bns[killer]?.bounty || 1);
          if (def?.onDeath === 'heal_killer' && (killer === 1 || killer === 2)) {
            const rad = def.onDeathRad || 130, hv = def.onDeathVal || 40;
            for (const f of state.units) if (f.owner === killer && Math.hypot(f.x-u.x, f.y-u.y) <= rad) f.hp = Math.min(f.maxHp, f.hp + hv);
            addRing(u.x, u.y, rad / TILE, '#4ade80');
          }
        } else {
          const k = u.owner === 1 ? 2 : 1;
          state.gold[k] += (def?.titan ? 3.5 : 0.4) * (bns[k]?.bounty || 1);
        }
        const od = def?.onDeath || '';
        if (od === 'explode') {
          const rad = def.onDeathRad || 85, dmg = def.onDeathVal || 75;
          addRing(u.x, u.y, rad / TILE, '#fb923c'); sfxAt('boom', u.x, u.y);
          for (const e of state.units) if (e.owner !== u.owner && Math.hypot(e.x - u.x, e.y - u.y) <= rad) {
            applyDmg(e, dmg, 'siege', true, false, u.owner, false, null, def.burnDps || 0, def.burnDur || 0);
          }
          for (const b of state.buildings) if (b.owner !== u.owner && Math.hypot(b.x - u.x, b.y - u.y) <= rad) {
            applyDmg(b, dmg, 'siege', true, true, u.owner, false);
          }
        } else if (od === 'heal_allies') {
          const rad = def.onDeathRad || 120, hv = def.onDeathVal || 40;
          addRing(u.x, u.y, rad / TILE, '#4ade80'); sfxAt('heal', u.x, u.y);
          for (const f of state.units) if (f.owner === u.owner && Math.hypot(f.x - u.x, f.y - u.y) <= rad) f.hp = Math.min(f.maxHp, f.hp + hv);
        } else if (od === 'freeze') {
          const rad = def.onDeathRad || 100, dur = def.onDeathVal || 3.5;
          addRing(u.x, u.y, rad / TILE, '#67e8f9'); sfxAt('frost', u.x, u.y);
          for (const e of state.units) if (e.owner !== u.owner && Math.hypot(e.x - u.x, e.y - u.y) <= rad) e.slowTimer = Math.max(e.slowTimer, dur);
        } else if (od === 'burn') {
          const rad = def.onDeathRad || 100, dps = def.onDeathVal || def.burnDps || 12, dur = def.burnDur || 4;
          addRing(u.x, u.y, rad / TILE, '#fb923c'); sfxAt('boom', u.x, u.y);
          for (const e of state.units) if (e.owner !== u.owner && Math.hypot(e.x - u.x, e.y - u.y) <= rad) applyBurn(e, dps, dur, u.owner);
        } else if (od.startsWith('spawn:') && (u.owner === 1 || u.owner === 2)) {
          const spId = od.slice(6).trim(), cnt = Math.max(1, Math.round(def.onDeathVal || 1));
          if (UNITS[spId]) {
            for (let n = 0; n < cnt; n++) spawnUnit(u.owner, spId, u.x, u.y);
            addRing(u.x, u.y, 1.4, '#c4b5fd'); sfxAt('spawn', u.x, u.y);
          }
        }
      }
    }

    for (let i = state.buildings.length - 1; i >= 0; i--) if (state.buildings[i].hp <= 0) {
      const b = state.buildings[i]; state.gold[b.owner===1?2:1] += 4;
      addRing(b.x, b.y, 2.0, '#fb7185'); spawnDust(b.x, b.y); sfxAt('destroy', b.x, b.y);
      state.buildings.splice(i, 1); flow.timer = 0;
    }
    for (let i = state.effects.length - 1; i >= 0; i--) if ((state.effects[i].t += dt) >= state.effects[i].dur) state.effects.splice(i, 1);

    if (!pvpMode) updateAI(dt);
    const p1C = state.buildings.filter(b => b.owner === 1).length, p2C = state.buildings.filter(b => b.owner === 2).length;
    if (p1C === 0 || p2C === 0) {
      state.over = true; shopOpen = false; chestOpen = false;
      document.getElementById('shop-modal').style.display = 'none';
      document.getElementById('chest-modal').style.display = 'none';
      const won = (myId === 1 ? p2C === 0 : p1C === 0); sfxUI(won ? 'win' : 'lose');
      document.getElementById('otitle').textContent = won ? 'VICTORY!' : 'DEFEAT';
      document.getElementById('otitle').style.color = won ? '#4ade80' : '#fb7185';
      document.getElementById('omsg').textContent = won ? 'All enemy buildings destroyed!' : 'Your buildings were destroyed.';
      document.getElementById('overlay').style.display = 'flex';
      if (pvpMode === 'host') { sendHostSnapshot(true); return; }
    }
    if (pvpMode === 'host' && (snapTimer -= rawDt) <= 0) { snapTimer = 0.09; sendHostSnapshot(false); }
  }

  function isoSort(items) {
    items.sort((a, b) => {
      const da = (a.cx + a.cy) - (b.cx + b.cy);
      return Math.abs(da) > 0.01 ? da : (a.cy - a.cx) - (b.cy - b.cx);
    });
    const n = items.length, vis = new Uint8Array(n), out = [];
    function visit(i) {
      if (vis[i]) return; vis[i] = 1; const a = items[i], ad = a.cx + a.cy;
      for (let j = i - 1; j >= 0 && ad - (items[j].cx + items[j].cy) <= 12; j--) {
        if (vis[j]) continue; const b = items[j];
        if ((b.x2 <= a.x1 + 0.02 && b.y1 < a.y2 - 0.02) || (b.y2 <= a.y1 + 0.02 && b.x1 < a.x2 - 0.02)) visit(j);
      }
      for (let j = i + 1; j < n && (items[j].cx + items[j].cy) - ad <= 12; j++) {
        if (vis[j]) continue; const b = items[j];
        if ((b.x2 <= a.x1 + 0.02 && b.y1 < a.y2 - 0.02) || (b.y2 <= a.y1 + 0.02 && b.x1 < a.x2 - 0.02)) visit(j);
      }
      out.push(a);
    }
    for (let i = 0; i < n; i++) visit(i);
    return out;
  }

  const PX_FONT = {
    '0':['.##.','#..#','#..#','#..#','.##.'], '1':['.##.','#.#.','..#.','..#.','####'],
    '2':['###.','...#','.##.','#...','####'], '3':['###.','...#','.##.','...#','###.'],
    '4':['#..#','#..#','####','...#','...#'], '5':['####','#...','###.','...#','###.'],
    '6':['.###','#...','###.','#..#','.##.'], '7':['####','...#','..#.','.#..','.#..'],
    '8':['.##.','#..#','.##.','#..#','.##.'], '9':['.##.','#..#','.###','...#','###.'],
    '-':['....','....','###.','....','....']
  };
  function drawPixelNum(g, str, cx, cy, sz, col) {
    const totalW = str.length * 5 * sz - sz, x0 = cx - totalW / 2, y0 = cy - 2.5 * sz, pad = sz * 0.75;
    g.fillStyle = '#09050a';
    for (let i = 0; i < str.length; i++) {
      const gl = PX_FONT[str[i]]; if (!gl) continue;
      for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) if (gl[r][c] === '#') g.fillRect(x0+(i*5+c)*sz-pad, y0+r*sz-pad, sz+pad*2, sz+pad*2);
    }
    g.fillStyle = col;
    for (let i = 0; i < str.length; i++) {
      const gl = PX_FONT[str[i]]; if (!gl) continue;
      for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) if (gl[r][c] === '#') g.fillRect(x0+(i*5+c)*sz, y0+r*sz, sz, sz);
    }
  }

  const MM = { w:212, h:116, pad:12 };
  const mmRect = () => ({ x:viewW - MM.w - MM.pad, y:12, w:MM.w, h:MM.h });

  function draw() {
    if (resizeCanvas()) clampCam();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const vw = viewW / cam.zoom, vh = viewH / cam.zoom;
    const effZoom = cam.zoom * dpr;
    if (window.SFX) SFX.setCamera(cam.x + vw/2, cam.y + vh/2, vw, vh);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#091116'; ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);
    ART.drawTerrain(ctx, cam.x, cam.y, vw, vh);

    if (dragCard && CARDS[dragCard.id] && mouse.gx >= 0 && mouse.gx < COLS && mouse.gy >= 0 && mouse.gy < ROWS) {
      const c = CARDS[dragCard.id];
      if (c.kind === 'building') {
        for (const b of state.buildings) if (b.owner !== myId) ART.drawIsoPoly(ctx, b.gx - 4, b.gy - 4, b.w + 8, b.h + 8, 'rgba(251,113,133,0.10)', null);
        const sId = c.structure || dragCard.id;
        const sc = getStructDef(sId) || c;
        const w = sc.w || 2, h = sc.h || 2;
        const gx = Math.floor(mouse.wx / TILE - (w - 1) / 2), gy = Math.floor(mouse.wy / TILE - (h - 1) / 2);
        const chk = canPlace(myId, sId, gx, gy);
        const offVeinMine = chk.ok && !chk.upg && (sc.veinHalf || sId === 'mine') && !mineOnVein({ gx, gy, w, h });
        ART.drawIsoPoly(ctx, gx, gy, w, h, !chk.ok ? 'rgba(251,113,133,0.34)' : (offVeinMine ? 'rgba(245,196,81,0.28)' : 'rgba(103,232,249,0.28)'), !chk.ok ? '#fb7185' : (offVeinMine ? '#f5c451' : '#67e8f9'), 2);
        if ((sc.adjGold || sc.adjDmg || sc.adjArmor || sc.adjSpawn) > 0 || ['forge','clockwork','windmill','sanctum'].includes(sId)) {
          ART.drawIsoPoly(ctx, gx - 2, gy - 2, w + 4, h + 4, null, 'rgba(74,222,128,0.65)', 1.5);
        }
      } else {
        const badUnit = c.kind === 'unit' && !UNITS[c.unit]?.flying && !findOpenSpot(mouse.wx, mouse.wy);
        ART.drawIsoEllipse(ctx, mouse.wx/TILE, mouse.wy/TILE, (c.radius || 28)/TILE,
          badUnit || c.kind==='spell' ? 'rgba(251,113,133,0.18)' : 'rgba(103,232,249,0.16)',
          badUnit || c.kind==='spell' ? '#fb7185' : '#67e8f9');
      }
    }

    const visProps = [];
    if (state.terrainProps) {
      const x0 = cam.x - 95, x1 = cam.x + vw + 95, y0 = cam.y - 60, y1 = cam.y + vh + 120;
      for (const pr of state.terrainProps) {
        if (pr.ix >= x0 && pr.ix <= x1 && pr.iy >= y0 && pr.iy <= y1) {
          visProps.push({ kind:'pr', x1:pr.col, y1:pr.r, x2:pr.col+2, y2:pr.r+2, cx:pr.col+1, cy:pr.r+1, obj:pr });
        }
      }
    }

    const items = [
      ...visProps,
      ...state.mapTowers.map(mt => ({ kind:'mt', x1:mt.gx, y1:mt.gy, x2:mt.gx+mt.w, y2:mt.gy+mt.h, cx:mt.gx+mt.w/2, cy:mt.gy+mt.h/2, obj:mt })),
      ...state.chests.map(ch => { const gx = ch.x/TILE, gy = ch.y/TILE; return { kind:'ch', x1:gx, y1:gy, x2:gx, y2:gy, cx:gx, cy:gy, obj:ch }; }),
      ...state.buildings.map(b => ({ kind:'b', x1:b.gx, y1:b.gy, x2:b.gx+b.w, y2:b.gy+b.h, cx:b.gx+b.w/2, cy:b.gy+b.h/2, obj:b })),
      ...state.units.map(u => {
        const gx = u.x/TILE, gy = u.y/TILE, fly = UNITS[u.unitId]?.flying ? 1.5 : 0;
        return { kind:'u', x1:gx, y1:gy, x2:gx, y2:gy, cx:gx+fly, cy:gy+fly, obj:u };
      })
    ];
    for (const it of isoSort(items)) {
      if (it.kind === 'pr') ART.drawProp(ctx, it.obj, effZoom);
      else if (it.kind === 'mt') ART.drawMapTower(ctx, it.obj, effZoom);
      else if (it.kind === 'ch') ART.drawChest(ctx, it.obj, state.time, TILE, effZoom);
      else if (it.kind === 'b') {
        const b = it.obj, c = getStructDef(b.cardId); ART.drawBuilding(ctx, b, c, effZoom);
        const top = ART.gridToIso(b.gx + b.w/2, b.gy + b.h/2), zOff = b.w >= 5 ? 46 : (b.w >= 4 ? 36 : 28), bw = 34;
        if (b.lvl > 1) { ctx.fillStyle = '#0b1216'; ctx.fillRect(top.x+12, top.y-zOff-8, 18, 11); ctx.fillStyle = '#f5c451'; ctx.font = 'bold 9px system-ui'; ctx.textAlign = 'center'; ctx.fillText('L'+b.lvl, top.x+21, top.y-zOff+1); }
        ctx.fillStyle = '#090d14'; ctx.fillRect(top.x-bw/2, top.y-zOff-6, bw, 3);
        ctx.fillStyle = b.owner === myId ? '#4ade80' : '#fb7185'; ctx.fillRect(top.x-bw/2, top.y-zOff-6, bw*Math.max(0, b.hp/b.maxHp), 3);
        if (b.oh > 0) { ctx.fillStyle = '#67e8f9'; ctx.fillRect(top.x-bw/2, top.y-zOff-9, bw*Math.min(1, b.oh/50), 2); }
        if (c && c.bType === 'barracks') { ctx.fillStyle = '#090d14'; ctx.fillRect(top.x-bw/2, top.y-zOff-2, bw, 2.5); ctx.fillStyle = '#f5c451'; ctx.fillRect(top.x-bw/2, top.y-zOff-2, bw*Math.min(1, b.timer/(c.interval||9)), 2.5); }
      } else {
        const u = it.obj, def = UNITS[u.unitId] || { r:9, sz:22 }, p = ART.gridToIso(u.x/TILE, u.y/TILE);
        if (state.selectedUnits.has(u.id)) {
          ctx.strokeStyle = u.order?.type === 'patrol' ? '#38bdf8' : '#4ade80'; ctx.lineWidth = 1.8;
          ctx.beginPath(); ctx.ellipse(p.x, p.y+2, def.r+3, (def.r+3)*0.5, 0, 0, Math.PI*2); ctx.stroke();
        }
        ART.drawUnit(ctx, u, def, p.x, p.y);
        if (u.hp < u.maxHp || u.oh > 0 || def.titan || def.flying) {
          const w = def.r*2+2, hpY = p.y - (u.unitId === 'airship' ? def.sz * 1.06 : def.sz * 0.95);
          ctx.fillStyle = '#090d14'; ctx.fillRect(p.x-w/2, hpY, w, 3);
          ctx.fillStyle = u.owner === 3 ? '#f5c451' : (u.owner === myId ? '#4ade80' : '#fb7185');
          ctx.fillRect(p.x-w/2, hpY, w*Math.max(0, u.hp/u.maxHp), 3);
          if (u.oh > 0) { ctx.fillStyle = '#67e8f9'; ctx.fillRect(p.x-w/2, hpY-2.5, w*Math.min(1, u.oh/25), 2); }
        }
      }
    }

    for (const p of state.projectiles) {
      const pt = ART.gridToIso(p.x/TILE, p.y/TILE);
      const pw = p.pw || (p.splash ? 7 : 5), ph = p.ph || (p.splash ? 7 : 3);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(pt.x - pw / 2), Math.round(pt.y - 10 - ph / 2), pw, ph);
    }
    for (const ef of state.effects) {
      const p = ef.t / ef.dur;
      ctx.save(); ctx.globalAlpha = ef.type === 'dmg' ? Math.min(1, (1 - p)*1.6) : (1 - p);
      if (ef.type === 'ring') ART.drawIsoEllipse(ctx, ef.x/TILE, ef.y/TILE, ef.r*(0.4+0.6*p), null, ef.color);
      else if (ef.type === 'dust') {
        const pt = ART.gridToIso(ef.x/TILE, ef.y/TILE);
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath(); ctx.arc(pt.x + ef.vx*ef.t, pt.y + ef.vy*ef.t, ef.r*(0.6 + p*0.9), 0, Math.PI*2); ctx.fill();
      } else if (ef.type === 'dmg') {
        const pt = ART.gridToIso(ef.x/TILE, ef.y/TILE);
        drawPixelNum(ctx, ef.text, pt.x + ef.vx*ef.t + ((ef.scary&&ef.big)?Math.sin(ef.t*60)*1.1:0), pt.y - ef.z - (Math.sin(p*Math.PI)*14 + p*8), ef.big?(ef.scary?1.55:1.45):(ef.scary?1.25:1.1), ef.color);
      } else {
        const pt = ART.gridToIso(ef.x/TILE, ef.y/TILE);
        ctx.fillStyle = ef.color; ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'center'; ctx.fillText(ef.text, pt.x, pt.y - 24 - ef.t*20);
      }
      ctx.restore();
    }

    if (mouse.dragging && mouse.dragStart) {
      const x = Math.min(mouse.dragStart.ix, mouse.ix), y = Math.min(mouse.dragStart.iy, mouse.iy);
      ctx.fillStyle = 'rgba(74,222,128,0.14)'; ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 1.5/cam.zoom;
      ctx.fillRect(x, y, Math.abs(mouse.ix-mouse.dragStart.ix), Math.abs(mouse.iy-mouse.dragStart.iy));
      ctx.strokeRect(x, y, Math.abs(mouse.ix-mouse.dragStart.ix), Math.abs(mouse.iy-mouse.dragStart.iy));
    }
    ctx.restore();

    const m = mmRect(), sx = m.w / worldSz.w, sy = m.h / worldSz.h;
    ctx.fillStyle = 'rgba(10,17,22,0.92)'; ctx.fillRect(m.x, m.y, m.w, m.h);
    ctx.strokeStyle = '#3d5663'; ctx.lineWidth = 1.5; ctx.strokeRect(m.x, m.y, m.w, m.h);
    ctx.drawImage(terrainCvs, m.x, m.y, m.w, m.h);
    for (const ch of state.chests) { const pt = ART.gridToIso(ch.x/TILE, ch.y/TILE); ctx.fillStyle = '#fde047'; ctx.fillRect(m.x+pt.x*sx-2, m.y+pt.y*sy-2, 4, 4); }
    for (const mt of state.mapTowers) {
      const pt = ART.gridToIso(mt.gx+2, mt.gy+2), me = myId===1?mt.p1:mt.p2, op = myId===1?mt.p2:mt.p1;
      ctx.fillStyle = me && op ? '#c4b5fd' : (me ? '#67e8f9' : (op ? '#fb7185' : '#fff'));
      ctx.fillRect(m.x+pt.x*sx-2, m.y+pt.y*sy-2, 4, 4);
    }
    for (const b of state.buildings) { const pt = ART.gridToIso(b.gx+b.w/2, b.gy+b.h/2); ctx.fillStyle = b.owner===myId?'#5eead4':'#fb7185'; ctx.fillRect(m.x+pt.x*sx-2, m.y+pt.y*sy-2, 4, 4); }
    for (const u of state.units) { const pt = ART.gridToIso(u.x/TILE, u.y/TILE); ctx.fillStyle = u.owner===3?'#f5c451':(u.owner===myId?'#a5f3fc':'#fecdd3'); ctx.fillRect(m.x+pt.x*sx-1, m.y+pt.y*sy-1, 2, 2); }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
    ctx.strokeRect(m.x + cam.x*sx, m.y + cam.y*sy, (viewW/cam.zoom)*sx, (viewH/cam.zoom)*sy);

    if (paused) {
      ctx.fillStyle = 'rgba(10,17,22,0.72)'; ctx.fillRect(viewW/2 - 90, 18, 180, 34);
      ctx.fillStyle = '#f5c451'; ctx.font = 'bold 16px system-ui'; ctx.textAlign = 'center'; ctx.fillText('PAUSED (Space)', viewW/2, 40);
    }
    if (lastErr) {
      ctx.fillStyle = 'rgba(127,29,29,0.9)'; ctx.fillRect(16, 16, 480, 28);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'left'; ctx.fillText('ERR: ' + lastErr, 24, 34);
    }
  }

  function renderHUD() {
    const hr = document.getElementById('hand-row'), sr = document.getElementById('shop-row'), ps = state.p[myId];
    hr.innerHTML = ''; sr.innerHTML = '';
    document.getElementById('u-hc').textContent = `Hand ${ps.hand.length}/${MAX_HAND}`;
    const dc = pvpMode === 'guest' ? (ps.drawCount ?? 20) : ps.drawPile.length;
    const ds = pvpMode === 'guest' ? (ps.discCount ?? 0) : ps.discardPile.length;
    document.getElementById('u-deck').textContent = `${dc} | ${ds}`;
    document.getElementById('shop-gold').textContent = `(${Math.floor(state.gold[myId])}g)`;

    ps.hand.forEach((id, idx) => {
      const c = CARDS[id]; if (!c) return;
      const div = document.createElement('div');
      div.className = `card t-${c.bType}${c.rare ? ' t-rare' : ''}`;
      div.innerHTML = `<div class="ctop"><span class="cname">${c.name}</span></div>`;
      const art = document.createElement('canvas'); art.className = 'art'; art.width = 124; art.height = 76; ART.paintCardArt(art, c);
      const tag = document.createElement('div'); tag.className = 'ctag'; tag.textContent = c.kind==='building'?`${c.w}×${c.h} Bldg`:(c.rare?'Rare':c.kind);
      const desc = document.createElement('div'); desc.className = 'cdesc'; desc.textContent = c.desc;
      div.append(art, tag, desc);
      div.onmousedown = (e) => {
        if (e.button !== 0) return;
        dragCard = { idx, id }; div.classList.add('src');
        const g = document.getElementById('ghost'); g.innerHTML = `<div>${c.name}</div><div style="color:var(--mut);font-size:9px">Drop on map</div>`;
        g.style.display = 'block'; moveGhost(e.clientX, e.clientY);
      };
      div.oncontextmenu = (e) => {
        e.preventDefault(); sfxUI('draw');
        if (pvpMode === 'guest') NET.send({ type:'CYCLE', idx });
        else { ps.discardPile.push(ps.hand.splice(idx, 1)[0]); renderHUD(); }
      };
      hr.appendChild(div);
    });

    ps.shop.forEach((id, idx) => {
      const c = CARDS[id]; if (!c) return;
      const ok = state.gold[myId] >= c.cost, div = document.createElement('div');
      div.className = `card t-${c.bType}${ok ? '' : ' dim'}`;
      div.innerHTML = `<div class="ctop"><span class="cname">${c.name}</span><span class="ccost">${c.cost}g</span></div>`;
      const art = document.createElement('canvas'); art.className = 'art'; art.width = 124; art.height = 76; ART.paintCardArt(art, c);
      const tag = document.createElement('div'); tag.className = 'ctag'; tag.textContent = c.kind==='building'?`${c.w}×${c.h} Bldg`:c.kind;
      const desc = document.createElement('div'); desc.className = 'cdesc'; desc.textContent = c.desc;
      div.append(art, tag, desc);
      div.onclick = () => {
        if (state.gold[myId] < c.cost) return;
        sfxUI('buy');
        if (pvpMode === 'guest') NET.send({ type:'BUY', idx });
        else { state.gold[myId] -= c.cost; giveCardToHand(myId, id); ps.shop[idx] = rollShop(); renderHUD(); }
      };
      sr.appendChild(div);
    });
  }

  function moveGhost(cx, cy) {
    const g = document.getElementById('ghost'); g.style.left = (cx-62)+'px'; g.style.top = (cy-24)+'px';
    const r = cvs.getBoundingClientRect();
    g.classList.toggle('map', cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom);
  }

  function updateCoords(e) {
    const r = cvs.getBoundingClientRect();
    mouse.sx = e.clientX - r.left; mouse.sy = e.clientY - r.top;
    mouse.ix = mouse.sx / cam.zoom + cam.x; mouse.iy = mouse.sy / cam.zoom + cam.y;
    const g = ART.isoToGrid(mouse.ix, mouse.iy);
    mouse.wx = g.gx * TILE; mouse.wy = g.gy * TILE; mouse.gx = Math.floor(g.gx); mouse.gy = Math.floor(g.gy);
  }

  function panToMinimap(sx, sy) {
    const m = mmRect();
    cam.x = ((sx-m.x)/m.w)*worldSz.w - (viewW/cam.zoom)/2;
    cam.y = ((sy-m.y)/m.h)*worldSz.h - (viewH/cam.zoom)/2;
    clampCam();
  }

  function showTooltip(e) {
    const tip = document.getElementById('tip');
    if (!state || e.target !== cvs || dragCard || mouse.dragging || rightDrag?.moved || shopOpen || chestOpen) { tip.style.display = 'none'; return; }

    let hovU = null, bestUD = 18;
    for (const u of state.units) {
      const def = UNITS[u.unitId]; if (!def) continue;
      const pt = ART.gridToIso(u.x / TILE, u.y / TILE);
      const cy = pt.y - (def.flying ? def.sz * 0.42 : def.sz * 0.25);
      const d = Math.hypot(pt.x - mouse.ix, cy - mouse.iy);
      if (d <= Math.max(14, def.r + 6) && d < bestUD) { bestUD = d; hovU = u; }
    }
    if (hovU) {
      const def = UNITS[hovU.unitId], bns = state.bonuses[hovU.owner] || { dmg:1, move:1 };
      const own = hovU.owner === 3 ? '<span style="color:var(--gold)">Neutral</span>' : (hovU.owner === myId ? '<span style="color:var(--blue)">Yours</span>' : '<span style="color:var(--red)">Enemy</span>');
      const dmg = Math.round((hovU.dmg ?? def.dmg) * bns.dmg * (hovU.bannerTimer > 0 ? 1.45 : 1));
      const arm = hovU.armor ?? def.armor;
      const spd = Math.round(def.spd * bns.move * (hovU.inWater ? 0.5 : (hovU.onRoad ? 1.12 : 1)) * (hovU.slowTimer > 0 ? 0.35 : 1) * (hovU.bannerTimer > 0 ? 1.5 : 1));
      const tags = [];
      if (def.ap) tags.push('AP'); if (def.splash > 0) tags.push('Splash');
      if (def.flying) tags.push('<span style="color:var(--cyn)">Flying</span>');
      if (hovU.unitId === 'blacksmith') tags.push('<span style="color:var(--gold)">Repairs & +50 OH</span>');
      if (hovU.order?.type === 'patrol') tags.push('<span style="color:var(--cyn)">Patrolling</span>');
      if (hovU.bannerTimer > 0) tags.push('<span style="color:var(--gold)">Banner!</span>');
      if (hovU.charmTimer > 0) tags.push('<span style="color:var(--pur)">Charmed</span>');
      if (hovU.burnTimer > 0) tags.push('<span style="color:#fb923c">Burning</span>');
      if (hovU.slowTimer > 0) tags.push('<span style="color:var(--cyn)">Frozen</span>');
      if (hovU.inWater) tags.push('<span style="color:var(--cyn)">Water -50% Spd</span>');
      else if (hovU.onRoad) tags.push('<span style="color:#d6b37c">Road +12% Spd</span>');
      const ohStr = hovU.oh > 0 ? ` <span style="color:var(--cyn)">(+${Math.ceil(hovU.oh)} OH)</span>` : '';

      tip.style.display = 'block'; tip.style.left = (e.clientX + 12) + 'px'; tip.style.top = (e.clientY - 10) + 'px';
      tip.innerHTML = `<b>${UNIT_NAMES[hovU.unitId] || hovU.unitId}</b> — ${own}<br><span style="color:var(--mut);font-size:10.5px">${CLS_TAG[def.cls] || def.cls}</span><br>HP: <b>${Math.ceil(hovU.hp)}/${hovU.maxHp}</b>${ohStr} • DMG: <b>${dmg}</b><br>Armor: <b>${arm}</b> • Spd: <b>${spd}</b>` + (tags.length ? `<br><span style="font-size:10.5px">${tags.join(' • ')}</span>` : '');
      return;
    }

    const mt = getTowerAt(mouse.gx, mouse.gy);
    if (mt) {
      const me = myId===1?mt.p1:mt.p2, op = myId===1?mt.p2:mt.p1;
      const st = (me && op) ? '<span style="color:var(--pur)">Both Active</span>' : (me ? '<span style="color:var(--blue)">You Active</span>' : (op ? '<span style="color:var(--red)">Enemy Active</span>' : '<span style="color:var(--gold)">Neutral</span>'));
      tip.style.display = 'block'; tip.style.left = (e.clientX+12)+'px'; tip.style.top = (e.clientY-10)+'px';
      tip.innerHTML = `<b>${mt.name}</b> (${st})<br><span style="color:var(--cyn)">${mt.desc}</span><br><span style="color:var(--mut);font-size:10px">Neutral monument—both sides can share its 4-tile ring.</span>`;
      return;
    }

    const b = getBldgAt(mouse.gx, mouse.gy);
    if (b) {
      const sDef = STRUCTURES[b.cardId], cDef = CARDS[b.cardId];
      const name = sDef?.name || cDef?.name || b.cardId;
      const desc = cDef?.desc || '';
      const own = b.owner === myId ? '<span style="color:var(--blue)">Yours</span>' : '<span style="color:var(--red)">Enemy</span>';
      const ohStr = b.oh > 0 ? ` <span style="color:var(--cyn)">(+${Math.ceil(b.oh)} OH)</span>` : '';
      let extra = '';
      if (sDef?.veinHalf || b.cardId === 'mine') extra = mineOnVein(b) ? '<br><span style="color:var(--gold)">On Vein (100% yield)</span>' : '<br><span style="color:var(--mut)">Off Vein (50% yield)</span>';
      tip.style.display = 'block'; tip.style.left = (e.clientX+12)+'px'; tip.style.top = (e.clientY-10)+'px';
      tip.innerHTML = `<b>${name} (L${b.lvl})</b> — ${own}<br>HP: ${Math.ceil(b.hp)}/${b.maxHp}${ohStr}` + (desc ? `<br><span style="color:#d0e0da">${desc}</span>` : '') + extra;
      return;
    }
    tip.style.display = 'none';
  }

  cvs.addEventListener('wheel', e => {
    if (!state) return;
    e.preventDefault(); updateCoords(e);
    const ixB = mouse.ix, iyB = mouse.iy;
    cam.zoom = Math.max(1, Math.min(3.8, cam.zoom * (e.deltaY < 0 ? 1.12 : 0.89)));
    cam.x = ixB - mouse.sx / cam.zoom; cam.y = iyB - mouse.sy / cam.zoom; clampCam();
  }, { passive: false });

  window.addEventListener('mousemove', e => {
    if (!state) return;
    updateCoords(e);
    if (dragCard) moveGhost(e.clientX, e.clientY);
    if (rightDrag) {
      const dx = e.clientX - rightDrag.mx, dy = e.clientY - rightDrag.my;
      if (Math.hypot(dx, dy) > 5) rightDrag.moved = true;
      cam.x = rightDrag.cx - dx/cam.zoom; cam.y = rightDrag.cy - dy/cam.zoom; clampCam();
    }
    if (miniDrag) panToMinimap(mouse.sx, mouse.sy);
    if (mouse.down && mouse.dragStart && Math.hypot(mouse.ix-mouse.dragStart.ix, mouse.iy-mouse.dragStart.iy) > 6/cam.zoom) mouse.dragging = true;
    showTooltip(e);
  });

  cvs.addEventListener('mousedown', e => {
    if (!state || shopOpen || (!pvpMode && chestOpen)) return;
    updateCoords(e); const m = mmRect();
    if (e.button === 0 && mouse.sx>=m.x && mouse.sx<=m.x+m.w && mouse.sy>=m.y && mouse.sy<=m.y+m.h) { miniDrag = true; panToMinimap(mouse.sx, mouse.sy); return; }
    if (e.button === 2) { rightDrag = { mx:e.clientX, my:e.clientY, cx:cam.x, cy:cam.y, moved:false }; return; }
    if (e.button === 0 && !dragCard) { mouse.down = true; mouse.dragStart = { ix:mouse.ix, iy:mouse.iy }; mouse.dragging = false; }
  });

  window.addEventListener('mouseup', e => {
    if (!state) return;
    if (e.button === 2 && rightDrag) { if (!rightDrag.moved) state.selectedUnits.clear(); rightDrag = null; return; }
    miniDrag = false;
    if (dragCard && e.button === 0) {
      const onHud = e.target.closest && e.target.closest('#hud-float');
      const r = cvs.getBoundingClientRect();
      const onMap = !onHud && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (onMap) {
        updateCoords(e);
        const c = CARDS[dragCard.id];
        if (c && pvpMode === 'guest') {
          const sId = c.structure || dragCard.id;
          const sc = getStructDef(sId) || c;
          const gx = Math.floor(mouse.wx/TILE - ((sc.w||2)-1)/2), gy = Math.floor(mouse.wy/TILE - ((sc.h||2)-1)/2);
          const ok = c.kind === 'building' ? canPlace(2, sId, gx, gy).ok : (c.kind !== 'unit' || !!UNITS[c.unit]?.flying || !!findOpenSpot(mouse.wx, mouse.wy));
          if (ok) {
            NET.send({ type:'DEPLOY', idx:dragCard.idx, id:dragCard.id, gx, gy, wx:Math.round(mouse.wx), wy:Math.round(mouse.wy) });
            state.p[2].hand.splice(dragCard.idx, 1);
          }
        } else if (c) {
          const playedCard = state.p[1].hand.splice(dragCard.idx, 1)[0];
          if (deployCard(1, dragCard.id, mouse.wx, mouse.wy)) state.p[1].discardPile.push(playedCard);
          else state.p[1].hand.splice(dragCard.idx, 0, playedCard);
        }
      }
      dragCard = null; document.getElementById('ghost').style.display = 'none'; renderHUD(); return;
    }
    if (e.button === 0 && mouse.down) {
      const hitUnit = (u) => {
        const pt = ART.gridToIso(u.x/TILE, u.y/TILE), def = UNITS[u.unitId] || { r:9, sz:22 };
        const lift = def.flying ? def.sz * 0.42 : 4;
        return Math.min(Math.hypot(pt.x-mouse.ix, pt.y-mouse.iy), Math.hypot(pt.x-mouse.ix, (pt.y-lift)-mouse.iy)) <= def.r + 12;
      };
      if (mouse.dragging && mouse.dragStart) {
        const x1 = Math.min(mouse.dragStart.ix, mouse.ix), x2 = Math.max(mouse.dragStart.ix, mouse.ix);
        const y1 = Math.min(mouse.dragStart.iy, mouse.iy), y2 = Math.max(mouse.dragStart.iy, mouse.iy);
        state.selectedUnits.clear();
        for (const u of state.units) if (u.owner === myId) {
          const pt = ART.gridToIso(u.x/TILE, u.y/TILE), def = UNITS[u.unitId] || { sz:22 };
          const cy = pt.y - (def.flying ? def.sz * 0.42 : 0);
          if (pt.x>=x1 && pt.x<=x2 && ((pt.y>=y1 && pt.y<=y2) || (cy>=y1 && cy<=y2))) state.selectedUnits.add(u.id);
        }
      } else if (e.target === cvs) {
        if (state.selectedUnits.size > 0) {
          const eu = state.units.find(u => (u.owner === opId || u.owner === 3) && hitUnit(u));
          const eb = !eu ? getBldgAt(mouse.gx, mouse.gy) : null;
          const tgt = eu || (eb && eb.owner === opId ? eb : null);
          const patrol = (!eu && eb && eb.owner === myId) ? eb : null;
          if (pvpMode === 'guest') {
            NET.send({ type:'ORDER', ids:[...state.selectedUnits], tgtId:tgt?tgt.id:null, patrolId:patrol?patrol.id:null, x:Math.round(mouse.wx), y:Math.round(mouse.wy) });
          } else {
            let idx = 0, total = state.selectedUnits.size || 1;
            for (const u of state.units) if (state.selectedUnits.has(u.id)) {
              if (patrol) { u.order = { type:'patrol', bldgId:patrol.id, angle:(idx++ / total)*Math.PI*2 }; if (!UNITS[u.unitId]?.worker) u.oh = Math.max(u.oh, 25); }
              else u.order = tgt ? { type:'attack', id:tgt.id } : { type:'move', x:mouse.wx+(Math.random()-0.5)*16, y:mouse.wy+(Math.random()-0.5)*16 };
            }
          }
          if (patrol) addRing(patrol.x, patrol.y, Math.max(patrol.w, patrol.h)*0.75, '#38bdf8', false);
          else addRing(mouse.wx, mouse.wy, 0.8, tgt ? '#fb7185' : '#4ade80', false);
          sfxUI('order');
        } else {
          for (const u of state.units) if (u.owner === myId && hitUnit(u)) { state.selectedUnits.add(u.id); break; }
        }
      }
      mouse.down = false; mouse.dragging = false; mouse.dragStart = null;
    }
  });

  cvs.addEventListener('contextmenu', e => e.preventDefault());

  function startPvpRematch() { initGame('host'); NET.send({ type:'REMATCH_START' }); sendHostSnapshot(true); }

  if (window.NET) {
    NET.setHandlers({
      onCode: (code) => { document.getElementById('pvp-code-box').style.display = 'block'; document.getElementById('pvp-code').textContent = code; },
      onStatus: (s) => { document.getElementById('pvp-status').textContent = s; },
      onConnected: (role) => { document.getElementById('pvp-modal').style.display = 'none'; initGame(role); },
      onData: (msg) => {
        if (msg.type === 'REMATCH_REQ') {
          rematch.op = true;
          if (rematch.me && pvpMode === 'host') startPvpRematch();
          else document.getElementById('omsg').textContent = 'Opponent wants a rematch! Click Play Again to continue.';
          return;
        }
        if (msg.type === 'REMATCH_START' && pvpMode === 'guest') { initGame('guest'); return; }
        if (pvpMode === 'host') handleHostAction(msg);
        else if (pvpMode === 'guest' && msg.type === 'SNAP') applyGuestSnapshot(msg);
      },
      onClose: (reason) => {
        document.getElementById('pvp-status').textContent = reason;
        document.getElementById('pvp-code-box').style.display = 'none';
        if (pvpMode) { alert(reason); initGame(null); }
      }
    });
  }

  const togglePvp = (force) => { const m = document.getElementById('pvp-modal'); m.style.display = (force !== undefined ? force : m.style.display !== 'flex') ? 'flex' : 'none'; };
  document.getElementById('b-pvp').onclick = () => togglePvp();
  document.getElementById('b-pvp-close').onclick = () => togglePvp(false);
  document.getElementById('b-pvp-host').onclick = () => NET.host();
  document.getElementById('b-pvp-join').onclick = () => NET.join(document.getElementById('pvp-join-in').value);
  document.getElementById('pvp-join-in').onkeydown = (e) => { if (e.key === 'Enter') NET.join(e.target.value); };
  document.getElementById('b-pvp-leave').onclick = () => { NET.close(); togglePvp(false); initGame(null); };

  const toggleShop = (force) => { shopOpen = force !== undefined ? force : !shopOpen; document.getElementById('shop-modal').style.display = shopOpen ? 'flex' : 'none'; if (shopOpen && state) renderHUD(); };
  const toggleMute = () => { if (!window.SFX) return; const m = SFX.toggleMute(), b = document.getElementById('b-sfx'); if (b) { b.textContent = m ? '🔇 Muted' : '🔊 SFX'; b.classList.toggle('active', !m); } };

  function rerollShop() {
    if (!state || state.gold[myId] < 8) return;
    sfxUI('reroll');
    if (pvpMode === 'guest') NET.send({ type:'REROLL' });
    else { state.gold[myId] -= 8; state.p[myId].shop = [rollShop(), rollShop(), rollShop(), rollShop()].filter(Boolean); renderHUD(); }
  }

  document.getElementById('b-shop').onclick = () => toggleShop();
  document.getElementById('b-shop-close').onclick = () => toggleShop(false);
  document.getElementById('shop-modal').onclick = e => { if (e.target.id === 'shop-modal') toggleShop(false); };
  document.getElementById('b-chest-skip').onclick = () => {
    if (pvpMode === 'guest') NET.send({ type:'CHEST_PICK', id:null });
    else if (pvpMode === 'host') state.p[1].pendingChest = null;
    chestOpen = false; document.getElementById('chest-modal').style.display = 'none';
  };
  document.getElementById('b-sfx').onclick = toggleMute;

  window.addEventListener('keydown', e => {
    if (document.activeElement?.tagName === 'INPUT') return;
    keys[e.code] = true;
    if ((e.code === 'AltLeft' || e.code === 'AltRight') && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      if (!e.repeat && state) {
        state.selectedUnits.clear();
        for (const u of state.units) if (u.owner === myId && !UNITS[u.unitId]?.worker) state.selectedUnits.add(u.id);
        sfxUI('order');
      }
    }
    if (e.code === 'KeyR' && !e.repeat && shopOpen) rerollShop();
    if (e.code === 'KeyP' && !e.repeat && state) {
      state.peaceful[myId] = !state.peaceful[myId];
      if (pvpMode === 'guest') NET.send({ type:'PEACE', val: state.peaceful[myId] });
      sfxUI('order');
    }
    if (e.code === 'Space' && !pvpMode) { e.preventDefault(); paused = !paused; document.getElementById('b-pause').classList.toggle('active', paused); }
    if ((e.code === 'Tab' && !e.altKey) || e.code === 'KeyB') { e.preventDefault(); if (!chestOpen) toggleShop(); }
    if (e.code === 'KeyM') toggleMute();
    if (e.code === 'Escape') { if (shopOpen) toggleShop(false); else if (state) state.selectedUnits.clear(); }
  });
  window.addEventListener('keyup', e => {
    keys[e.code] = false;
    if (e.code === 'AltLeft' || e.code === 'AltRight') e.preventDefault();
  });
  window.addEventListener('blur', () => { keys = {}; });

  document.getElementById('b-reroll').onclick = rerollShop;
  document.getElementById('b-pause').onclick = () => { if (!pvpMode) { paused = !paused; document.getElementById('b-pause').classList.toggle('active', paused); } };
  document.getElementById('b-1x').onclick = () => { if (!pvpMode) { speedMult = 1; document.getElementById('b-1x').classList.add('active'); document.getElementById('b-2x').classList.remove('active'); } };
  document.getElementById('b-2x').onclick = () => { if (!pvpMode) { speedMult = 2; document.getElementById('b-2x').classList.add('active'); document.getElementById('b-1x').classList.remove('active'); } };
  document.getElementById('b-guide').onclick = () => { const g = document.getElementById('guide'); g.style.display = g.style.display === 'block' ? 'none' : 'block'; };
  document.getElementById('ai-diff').onchange = () => { if (!pvpMode) initGame(null); };
  document.getElementById('b-reset').onclick = () => { if (pvpMode) NET.close(); initGame(null); };
  document.getElementById('b-again').onclick = () => {
    if (!pvpMode) { initGame(null); return; }
    rematch.me = true; document.getElementById('b-again').disabled = true;
    if (pvpMode === 'host' && rematch.op) startPvpRematch();
    else { NET.send({ type:'REMATCH_REQ' }); document.getElementById('omsg').textContent = 'Rematch requested — waiting for opponent...'; }
  };

  let last = performance.now(), uiT = 0, lastErr = '';
  function tickFrame(dt) {
    try { update(dt); } catch (err) {
      if (!lastErr) { lastErr = String(err?.message || err); console.error(err); }
    }
  }
  function loop(now) {
    requestAnimationFrame(loop);
    if (!state) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    tickFrame(dt); draw();
    if ((uiT += dt) > 0.12) {
      uiT = 0;
      const ps = state.p[myId];
      document.getElementById('u-g').textContent = Math.floor(state.gold[myId]);
      document.getElementById('u-inc').textContent = `(+${state.income[myId].toFixed(1)}/s)`;

      const wh = state.wheat[myId], whi = state.wheatInc[myId];
      const pwEl = document.getElementById('pill-wheat');
      if (pwEl) {
        pwEl.style.display = (wh > 0 || whi > 0) ? '' : 'none';
        document.getElementById('u-wh').textContent = Math.floor(wh);
        document.getElementById('u-wh-inc').textContent = `(+${whi.toFixed(1)}/s)`;
      }

      const st = state.stone[myId], sti = state.stoneInc[myId];
      const psEl = document.getElementById('pill-stone');
      if (psEl) {
        psEl.style.display = (st > 0 || sti > 0) ? '' : 'none';
        document.getElementById('u-st').textContent = Math.floor(st);
        document.getElementById('u-st-inc').textContent = `(+${sti.toFixed(1)}/s)`;
      }

      document.getElementById('u-pb').textContent = state.buildings.filter(b => b.owner === myId).length;
      document.getElementById('u-eb').textContent = state.buildings.filter(b => b.owner === opId).length;
      document.getElementById('u-tw').textContent = `${state.towerBonus[myId]}/${state.mapTowers.length}${state.peaceful[myId] ? ' 🕊' : ''}`;
      document.getElementById('shop-gold').textContent = `(${Math.floor(state.gold[myId])}g)`;
      document.getElementById('draw-bar').style.width = ps.hand.length >= SOFT_HAND ? '100%' : `${Math.min(100, (ps.drawTimer / DRAW_INT) * 100)}%`;
      const sc = document.getElementById('shop-row').children;
      ps.shop.forEach((id, i) => { if (sc[i] && CARDS[id]) sc[i].classList.toggle('dim', state.gold[myId] < CARDS[id].cost); });
    }
  }

  setInterval(() => {
    if (document.hidden && pvpMode === 'host' && state && !state.over) {
      const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
      last = now; tickFrame(dt);
    }
  }, 50);

  loadGameData()
    .then(() => {
      initGame(null);
      last = performance.now();
      requestAnimationFrame(loop);
    })
    .catch((err) => {
      console.error(err);
      document.getElementById('otitle').textContent = 'DATA LOAD ERROR';
      document.getElementById('otitle').style.color = '#fb7185';
      document.getElementById('omsg').textContent = 'Could not load data/units.csv or data/cards.csv. Make sure you are running via node server.js.';
      document.getElementById('overlay').style.display = 'flex';
    });
})();