// game.js — +100/+250 Bldg HP, Sanctum Rework, Airship Yard & Airship, Stone Quarry & Miner, Wheat/Stone, Alt Select-All & WASD Pan
(() => {
  const COLS = 370, ROWS = 244, TILE = 20, WW = COLS * TILE, WH = ROWS * TILE;
  const SOFT_HAND = 5, MAX_HAND = 15, DRAW_INT = 4.0;
  const cvs = document.getElementById('game'), ctx = cvs.getContext('2d');

  const sfxAt = (k, wx, wy, netEv = true) => {
    if (window.SFX) { const p = ART.gridToIso(wx / TILE, wy / TILE); SFX.playAt(k, p.x, p.y); }
    if (netEv && pvpMode === 'host' && netEvents.length < 18) netEvents.push({ t:'sfx', k, x:Math.round(wx), y:Math.round(wy) });
  };
  const sfxUI = (k) => { if (window.SFX) SFX.playUI(k); };

  const UNITS = {
    militia:    { cls:'swarm',   hp:64,   dmg:10, armor:0, ap:false, spd:68, range:24, cd:0.75, splash:0,  r:9,  sz:22 },
    crossbow:   { cls:'ranged',  hp:50,   dmg:13, armor:0, ap:true,  spd:52, range:152,cd:1.05, splash:0,  r:9,  sz:22 },
    knight:     { cls:'armored', hp:165,  dmg:18, armor:4, ap:false, spd:58, range:26, cd:1.0,  splash:0,  r:11, sz:25 },
    catapult:   { cls:'siege',   hp:120,  dmg:30, armor:1, ap:false, spd:35, range:190,cd:2.2,  splash:36, r:12, sz:27 },
    airship:    { cls:'siege',   hp:260,  dmg:32, armor:2, ap:false, spd:58, range:145,cd:1.5,  splash:34, r:13, sz:30 },
    assassin:   { cls:'swarm',   hp:315,  dmg:25, armor:0, ap:true,  spd:92, range:24, cd:0.55, splash:0,  r:10, sz:23, titan:true },
    colossus:   { cls:'armored', hp:2520, dmg:48, armor:7, ap:false, spd:38, range:32, cd:1.25, splash:40, r:16, sz:36, titan:true },
    wyvern:     { cls:'siege',   hp:1540, dmg:38, armor:2, ap:false, spd:74, range:120,cd:1.15, splash:44, r:15, sz:36, titan:true },
    paladin:    { cls:'armored', hp:840,  dmg:24, armor:6, ap:false, spd:62, range:28, cd:0.9,  splash:22, r:12, sz:26, titan:true },
    ranger:     { cls:'ranged',  hp:265,  dmg:19, armor:1, ap:true,  spd:66, range:195,cd:0.75, splash:0,  r:9,  sz:23, titan:true },
    eclipse:    { cls:'armored', hp:3220, dmg:62, armor:9, ap:true,  spd:44, range:34, cd:1.15, splash:48, r:17, sz:38, titan:true },
    blacksmith: { cls:'armored', hp:180,  dmg:7,  armor:3, ap:false, spd:54, range:22, cd:1.0,  splash:0,  r:9,  sz:22, worker:true },
    farmer:     { cls:'swarm',   hp:38,   dmg:4,  armor:0, ap:false, spd:28, range:20, cd:1.1,  splash:0,  r:8,  sz:20, worker:true },
    miner:      { cls:'armored', hp:52,   dmg:6,  armor:1, ap:false, spd:28, range:20, cd:1.1,  splash:0,  r:8,  sz:20, worker:true },
    deer:       { cls:'swarm',   hp:70,   dmg:0,  armor:0, ap:false, spd:76, range:0,  cd:1.0,  splash:0,  r:9,  sz:22, wild:true },
    bear:       { cls:'armored', hp:340,  dmg:22, armor:3, ap:false, spd:54, range:26, cd:1.05, splash:0,  r:12, sz:26, wild:true },
    dryad:      { cls:'ranged',  hp:190,  dmg:18, armor:0, ap:true,  spd:58, range:130,cd:1.0,  splash:0,  r:10, sz:24, wild:true }
  };
  const UNIT_KEYS = Object.keys(UNITS), UNIT_IDX = Object.fromEntries(UNIT_KEYS.map((k, i) => [k, i]));
  const isFlyer = (id) => id === 'wyvern' || id === 'airship', isGatherer = (id) => id === 'farmer' || id === 'miner';

  const UNIT_NAMES = {
    militia:'Militia', crossbow:'Crossbowman', knight:'Knight', catapult:'Catapult', airship:'Sky Airship',
    assassin:'Shadow Assassin', colossus:'Iron Colossus', wyvern:'Crimson Wyvern',
    paladin:'Sunbound Paladin', ranger:'Astral Ranger', eclipse:'Eclipse Colossus',
    blacksmith:'Blacksmith', farmer:'Farmer', miner:'Miner', deer:'Wild Deer', bear:'Wild Bear', dryad:'Forest Dryad'
  };
  const CLS_TAG = { swarm:'Swarm (1.35× vs Ranged/Siege)', ranged:'Ranged AP (1.35× vs Armored)', armored:'Armored (1.35× vs Swarm)', siege:'Siege (1.65× vs Buildings)' };

  const CARDS = {
    farm:          { id:'farm',          name:'Farm',          kind:'building', bType:'econ',     w:4, h:4, cost:55,  hp:320, income:0.9, wheat:1.0, desc:'4×4: +0.9g/s, +1 Wheat/s & 3 Farmers.' },
    mine:          { id:'mine',          name:'Gold Mine',     kind:'building', bType:'econ',     w:3, h:3, cost:65,  hp:290, income:2.0, desc:'3×3: +2.0g/s on Vein (+1.0g/s off).' },
    quarry:        { id:'quarry',        name:'Stone Quarry',  kind:'building', bType:'econ',     w:3, h:3, cost:60,  hp:310, income:0.5, stone:1.2, desc:'3×3: +1.2 Stone/s, +0.5g/s & 3 Miners.' },
    barracks:      { id:'barracks',      name:'Barracks',      kind:'building', bType:'barracks', w:4, h:4, cost:75,  hp:390, unit:'militia', count:2, interval:8.5, desc:'4×4: Spawns 2 Militia.' },
    watchtower:    { id:'watchtower',    name:'Watchtower',    kind:'building', bType:'support',  w:2, h:2, cost:65,  hp:500, range:170, dmg:16, cd:0.95, desc:'2×2: Fires AP bolts.' },
    wall:          { id:'wall',          name:'Stone Wall',    kind:'building', bType:'support',  w:4, h:2, cost:40,  hp:620, desc:'4×2: Taunts nearby enemy troops.' },
    drop_militia:  { id:'drop_militia',  name:'Militia Squad', kind:'unit',     bType:'unit',     cost:45,  unit:'militia',  count:3, desc:'Deploy 3 Militia anywhere.' },
    drop_crossbow: { id:'drop_crossbow', name:'Crossbowmen',   kind:'unit',     bType:'unit',     cost:55,  unit:'crossbow', count:2, desc:'Deploy 2 AP Crossbows.' },

    estate:       { id:'estate',       name:'Grand Estate',   kind:'building', bType:'econ',     w:6, h:6, cost:130, hp:520, income:2.4, wheat:2.5, desc:'6×6: +2.4g/s, +2.5 Wheat/s & 3 Farmers.' },
    windmill:     { id:'windmill',     name:'Windmill',       kind:'building', bType:'support',  w:4, h:4, cost:90,  hp:360, desc:'4×4: Adj. Econ +45% Output.' },
    range:        { id:'range',        name:'Archery Range',  kind:'building', bType:'barracks', w:4, h:4, cost:95,  hp:360, unit:'crossbow', count:2, interval:9.2, desc:'4×4: Spawns 2 AP Crossbows.' },
    stable:       { id:'stable',       name:'Knight Stable',  kind:'building', bType:'barracks', w:5, h:4, cost:125, hp:460, unit:'knight',   count:1, interval:9.5, desc:'5×4: Spawns Armored Knights.' },
    siegeworks:   { id:'siegeworks',   name:'Siege Works',    kind:'building', bType:'barracks', w:5, h:4, cost:145, hp:440, unit:'catapult', count:1, interval:12.0,desc:'5×4: Builds Siege Catapults.' },
    airship_yard: { id:'airship_yard', name:'Airship Yard',   kind:'building', bType:'barracks', w:5, h:4, cost:165, hp:440, unit:'airship',  count:1, interval:15.0,desc:'5×4: Builds flying Splash Airships.' },
    forge:        { id:'forge',        name:'Rune Forge',     kind:'building', bType:'support',  w:3, h:3, cost:85,  hp:330, desc:'3×3: Adj. +30% Dmg & spawns Blacksmith.' },
    clockwork:    { id:'clockwork',    name:'Clockwork',      kind:'building', bType:'support',  w:2, h:2, cost:90,  hp:320, desc:'2×2: Adj. Unit Producers +35% speed.' },
    shrine:       { id:'shrine',       name:'Healing Shrine', kind:'building', bType:'support',  w:3, h:3, cost:80,  hp:320, desc:'3×3: Pulses heal to units.' },
    spire:        { id:'spire',        name:'Arcane Spire',   kind:'building', bType:'support',  w:4, h:4, cost:140, hp:630, range:220, dmg:34, cd:1.1, splash:32, desc:'4×4: Long-range splash AP tower.' },
    drop_knight:  { id:'drop_knight',  name:'Knight Vanguard',kind:'unit',     bType:'unit',     cost:95,  unit:'knight',   count:2, desc:'Deploy 2 Armored Knights.' },
    barrage:      { id:'barrage',      name:'Meteor Strike',  kind:'spell',    bType:'spell',    cost:85,  radius:95, dmg:120, desc:'120 AoE damage anywhere.' },
    banner:       { id:'banner',       name:'War Banner',     kind:'spell',    bType:'spell',    cost:70,  radius:98, dur:9,   desc:'+45% Atk & Speed in area.' },
    repair:       { id:'repair',       name:'Field Repair',   kind:'spell',    bType:'spell',    cost:65,  radius:98, heal:190,desc:'Heal 190 HP to buildings.' },
    pot_of_greed: { id:'pot_of_greed', name:'Pot of Greed',   kind:'spell',    bType:'spell',    cost:110, radius:36, desc:'Draw 2 cards immediately!' },
    assassins:    { id:'assassins',    name:'Shadow Blades',  kind:'unit',     bType:'titan',    cost:155, unit:'assassin', count:3, titan:true, desc:'ELITE: Deploy 3 AP Assassins.' },
    wyvern:       { id:'wyvern',       name:'Crimson Wyvern', kind:'unit',     bType:'titan',    cost:195, unit:'wyvern',   count:1, titan:true, desc:'TITAN: Flying splash drake.' },
    colossus:     { id:'colossus',     name:'Iron Colossus',  kind:'unit',     bType:'titan',    cost:215, unit:'colossus', count:1, titan:true, desc:'TITAN: Heavy cleave tank.' },

    sun_paladins:  { id:'sun_paladins',  name:'Sunbound Paladins', kind:'unit',     bType:'titan',   rare:true, unit:'paladin', count:3, titan:true, desc:'RARE: 3 Golden cleave Paladins!' },
    astral_rangers:{ id:'astral_rangers',name:'Astral Rangers',    kind:'unit',     bType:'unit',    rare:true, unit:'ranger',  count:4, titan:true, desc:'RARE: 4 rapid-fire long-range AP Rangers!' },
    eclipse_titan: { id:'eclipse_titan', name:'Eclipse Colossus',  kind:'unit',     bType:'titan',   rare:true, unit:'eclipse', count:1, titan:true, desc:'MYTHIC: AP cleave juggernaut!' },
    frost_nova:    { id:'frost_nova',    name:'Glacial Cataclysm', kind:'spell',    bType:'spell',   rare:true, radius:135, dmg:95, freeze:5.5, desc:'RARE: 95 AoE dmg & freezes foes 5.5s!' },
    chronomancer:  { id:'chronomancer',  name:'Time Weaver',       kind:'spell',    bType:'spell',   rare:true, radius:150, dur:8, desc:'RARE: Resets Producers & +60% haste in area!' },
    sanctum:       { id:'sanctum',       name:'Blossom Sanctum',   kind:'building', bType:'support', rare:true, w:4, h:4, hp:480, desc:'RARE 4×4: Huge AoE +25 HP/s, +10 Shield (units & bldgs) + adj. +35% Dmg!' },
    monolith:      { id:'monolith',      name:'Void Monolith',     kind:'building', bType:'support', rare:true, w:4, h:4, hp:670, range:250, dmg:42, cd:0.65, splash:24, desc:'RARE 4×4: Rapid arcane splash obelisk!' },
    midas:         { id:'midas',         name:'Midas Vault',       kind:'building', bType:'econ',    rare:true, w:3, h:3, hp:400, income:3.8, desc:'RARE 3×3: Generates +3.8g/s anywhere!' }
  };

  const TOWER_DEFS = {
    dmg:      { name:'War Obelisk',     desc:'+15% Damage for all troops.' },
    gold:     { name:'Gilded Monolith', desc:'+20% Gold Production.' },
    siege:    { name:'Siege Pillar',    desc:'+25% Damage vs Enemy Structures.' },
    speed:    { name:'Chrono Spire',    desc:'+20% Spawn Speed & +15% Move Speed.' },
    armor:    { name:'Iron Bastion',    desc:'+2 Armor & +15% Max HP for new troops.' },
    atkspd:   { name:'Astral Beacon',   desc:'+15% Attack Speed & +15% Ranged/Tower Range.' },
    regen:    { name:'Vitality Shrine', desc:'Regenerates +10 HP/s on all your units & buildings.' },
    draw:     { name:'Scholar Altar',   desc:'+10% Faster Timed Card Draw.' },
    overheal: { name:'Aegis Totem',     desc:'New troops spawn with +15 Overhealth.' },
    bounty:   { name:'Fortune Pillar',  desc:'+50% Gold from unit & wildlife kills.' },
    thorns:   { name:'Bramble Stone',   desc:'Buildings reflect 20% melee damage.' },
    valor:    { name:'Valor Monument',  desc:'+12% Damage & +10% Move Speed.' }
  };
  const TOWER_SLOTS = [[36,84],[36,156],[183,24],[183,216],[150,50],[216,50],[150,120],[216,120],[150,190],[216,190],[330,84],[330,156]];
  const CHEST_POOL = ['sun_paladins','astral_rangers','eclipse_titan','frost_nova','chronomancer','sanctum','monolith','midas'];
  const STARTER_DECK = ['drop_militia','drop_militia','drop_militia','drop_militia','drop_militia','drop_crossbow','drop_crossbow','drop_crossbow','drop_crossbow','farm','farm','farm','mine','mine','quarry','barracks','barracks','watchtower','watchtower','wall'];
  const SHOP_WEIGHTS = [['estate',6],['quarry',7],['windmill',7],['range',8],['stable',7],['siegeworks',6],['airship_yard',4.5],['forge',8],['clockwork',7],['shrine',7],['spire',5],['drop_knight',8],['barrage',7],['banner',6],['repair',6],['pot_of_greed',7],['assassins',4.5],['wyvern',3.5],['colossus',3.5]];
  const AI_PROFILES = {
    chill:  { startGold:50, baseInc:0.45, econMult:0.75, drawInt:6.4, playInt:2.6, shopInt:7.0, startTower:false, minX:215 },
    normal: { startGold:75, baseInc:0.60, econMult:0.95, drawInt:4.8, playInt:1.8, shopInt:5.0, startTower:false, minX:170 },
    hard:   { startGold:95, baseInc:0.75, econMult:1.15, drawInt:3.8, playInt:1.3, shopInt:3.5, startTower:true,  minX:120 }
  };

  let state, terrainCvs, cam = { x:0, y:0, zoom:1.85 }, speedMult = 1, paused = false;
  let pvpMode = null, myId = 1, opId = 2, netEvents = [], snapTimer = 0, chestAutoTimer = 0, guestUnitMap = new Map();
  let rematch = { me:false, op:false }, pingT = 0, keys = {}, dragCard = null, rightDrag = null, miniDrag = false, shopOpen = false, chestOpen = false;
  let mouse = { sx:0, sy:0, ix:0, iy:0, wx:0, wy:0, gx:-1, gy:-1, down:false, dragStart:null, dragging:false }, flow = { 1:null, 2:null, timer:0 };

  const GRID_CELL = 80, GRID_COLS = Math.ceil(WW / GRID_CELL), GRID_ROWS = Math.ceil(WH / GRID_CELL);
  const unitGrid = Array.from({ length: GRID_COLS * GRID_ROWS }, () => []);
  function rebuildUnitGrid() {
    for (let i = 0; i < unitGrid.length; i++) unitGrid[i].length = 0;
    for (let i = 0; i < state.units.length; i++) {
      const u = state.units[i], cx = Math.max(0, Math.min(GRID_COLS-1, (u.x/GRID_CELL)|0)), cy = Math.max(0, Math.min(GRID_ROWS-1, (u.y/GRID_CELL)|0));
      unitGrid[cy * GRID_COLS + cx].push(u);
    }
  }
  function queryUnits(x, y, rad, fn) {
    const x0 = Math.max(0, ((x-rad)/GRID_CELL)|0), x1 = Math.min(GRID_COLS-1, ((x+rad)/GRID_CELL)|0);
    const y0 = Math.max(0, ((y-rad)/GRID_CELL)|0), y1 = Math.min(GRID_ROWS-1, ((y+rad)/GRID_CELL)|0);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0, off = cy * GRID_COLS; cx <= x1; cx++) {
      const cell = unitGrid[off + cx]; for (let i = 0; i < cell.length; i++) fn(cell[i]);
    }
  }

  function shuffle(arr) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random()*(i+1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function rollShop(allowUnits = (state ? state.time >= 60 : false)) {
    const pool = allowUnits ? SHOP_WEIGHTS : SHOP_WEIGHTS.filter(([id]) => CARDS[id].kind !== 'unit');
    let r = Math.random() * pool.reduce((s, [,w]) => s + w, 0);
    for (const [id, w] of pool) { r -= w; if (r <= 0) return id; }
    return pool[0][0];
  }

  function buildMapLayout() {
    const land = Array.from({ length: ROWS }, () => Array(COLS).fill(false)), rocks = Array.from({ length: ROWS }, () => Array(COLS).fill(false)), water = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    for (let y = 5; y < ROWS - 5; y++) for (let x = 5; x < COLS - 5; x++) {
      const nx = Math.abs(x - COLS/2) / (COLS*0.48), ny = Math.abs(y - ROWS/2) / (ROWS*0.48);
      if (nx**2.4 + ny**2.4 <= 1.02 + 0.08*Math.sin(x*0.05) + 0.08*Math.cos(y*0.06) + 0.05*Math.sin((x-y)*0.04)) land[y][x] = true;
    }
    const addRock = (x1,y1,x2,y2) => { for (let y=y1;y<=y2;y++) for (let x=x1;x<=x2;x++) if (land[y]?.[x]) rocks[y][x]=true; };
    const addWater = (cx,cy,rx,ry) => { for (let y=Math.floor(cy-ry);y<=Math.ceil(cy+ry);y++) for (let x=Math.floor(cx-rx);x<=Math.ceil(cx+rx);x++) if (land[y]?.[x] && !rocks[y][x] && ((x-cx)/rx)**2 + ((y-cy)/ry)**2 <= 1 + 0.18*Math.sin(x*0.35+y*0.28)) water[y][x] = true; };
    for (const [x1, x2] of [[50,62],[90,104],[130,140],[164,174],[196,206],[230,240],[266,280],[308,320]]) { addRock(x1, 66, x2, 106); addRock(x1, 138, x2, 178); }
    addWater(140,52,6,6); addWater(230,192,6,6); addWater(185,96,6,5); addWater(185,148,6,5); addWater(118,122,5,5); addWater(252,122,5,5); addWater(56,52,5,5); addWater(314,192,5,5); addWater(104,190,5,5); addWater(266,54,5,5);
    return { land, rocks, water };
  }

  function clampCam() {
    if (!terrainCvs) return;
    const vw = cvs.width / cam.zoom, vh = cvs.height / cam.zoom;
    cam.x = Math.max(-120, Math.min(Math.max(0, terrainCvs.width - vw + 120), cam.x));
    cam.y = Math.max(-100, Math.min(Math.max(0, terrainCvs.height - vh + 100), cam.y));
  }

  function spawnChest(central = false) {
    if (state.chests.length >= 2) return;
    for (let i = 0; i < 40; i++) {
      const gx = central ? (168 + Math.floor(Math.random()*34)) : (95 + Math.floor(Math.random()*180)), gy = central ? (98 + Math.floor(Math.random()*48)) : (30 + Math.floor(Math.random()*184));
      if (state.land[gy]?.[gx] && !state.rocks[gy][gx] && !state.water[gy][gx] && !getBldgAt(gx,gy) && !getTowerAt(gx,gy)) {
        const cx = (gx+0.5)*TILE, cy = (gy+0.5)*TILE; state.chests.push({ id: state.nextId++, x: cx, y: cy }); addRing(cx, cy, 2.2, '#f5c451'); return;
      }
    }
  }

  function spawnWildlife(kind) {
    for (let i = 0; i < 35; i++) {
      const gx = 20 + Math.floor(Math.random()*(COLS-40)), gy = 20 + Math.floor(Math.random()*(ROWS-40));
      if (state.land[gy]?.[gx] && !state.rocks[gy][gx] && !state.water[gy][gx] && !getBldgAt(gx,gy) && !getTowerAt(gx,gy)) {
        const wx = (gx+0.5)*TILE, wy = (gy+0.5)*TILE, def = UNITS[kind];
        state.units.push({ id: state.nextId++, owner: 3, unitId: kind, x: wx, y: wy, homeX: wx, homeY: wy, hp: def.hp, maxHp: def.hp, oh: 0, dmg: def.dmg, armor: def.armor, atkCd: 0, bannerTimer: 0, slowTimer: 0, inWater: false, facing: Math.random()<0.5?1:-1, walkPhase: Math.random()*6, order: null, fleeTimer: 0, aggroId: null, wanderTimer: Math.random()*3 });
        return;
      }
    }
  }

  function makePlayerState() {
    return { drawPile: shuffle(STARTER_DECK), discardPile: [], hand: [], drawTimer: 0, shop: [rollShop(false), rollShop(false), rollShop(false), rollShop(false)], drawCount: 20, discCount: 0, pendingChest: null };
  }

  function initGame(mode = null) {
    pvpMode = mode; myId = pvpMode === 'guest' ? 2 : 1; opId = myId === 1 ? 2 : 1;
    if (ART.setLocalOwner) ART.setLocalOwner(myId);
    const diff = document.getElementById('ai-diff').value || 'chill', prof = AI_PROFILES[diff];
    dragCard = null; shopOpen = false; chestOpen = false; netEvents = []; paused = false; speedMult = 1; guestUnitMap.clear(); rematch = { me:false, op:false };
    const againBtn = document.getElementById('b-again'); againBtn.disabled = false; againBtn.textContent = pvpMode ? 'Play Again (Rematch)' : 'Play Again';
    ['b-pause','b-1x','b-2x','ai-diff'].forEach(id => { const el = document.getElementById(id); if (el) el.disabled = !!pvpMode; });
    document.getElementById('b-pause').classList.remove('active'); document.getElementById('b-1x').classList.add('active'); document.getElementById('b-2x').classList.remove('active');
    document.getElementById('b-pvp').textContent = pvpMode ? `⚔ PvP (${NET.getCode()})` : '⚔ PvP';
    document.getElementById('b-pvp-leave').style.display = pvpMode ? 'inline-block' : 'none';
    document.getElementById('pill-wheat').style.display = 'none'; document.getElementById('pill-stone').style.display = 'none';
    ['ghost','shop-modal','chest-modal','overlay'].forEach(id => document.getElementById(id).style.display = 'none');

    const { land, rocks, water } = buildMapLayout(), shuffledBonuses = shuffle(Object.keys(TOWER_DEFS));
    const mapTowers = TOWER_SLOTS.map(([gx, gy], i) => { const bKey = shuffledBonuses[i], td = TOWER_DEFS[bKey]; return { id:i+1, gx, gy, w:4, h:4, rad:4, p1:false, p2:false, bonus:bKey, name:td.name, desc:td.desc }; });

    state = {
      time: 0, over: false, diff, land, rocks, water,
      gold: { 1: 75, 2: pvpMode ? 75 : prof.startGold }, income: { 1: 0.6, 2: pvpMode ? 0.6 : prof.baseInc },
      res: { 1:{ wheat:0, stone:0 }, 2:{ wheat:0, stone:0 } }, resRate: { 1:{ wheat:0, stone:0 }, 2:{ wheat:0, stone:0 } },
      resSeen: { 1:{ wheat:false, stone:false }, 2:{ wheat:false, stone:false } }, stoneRepairTimer: 2.0,
      towerBonus: { 1: 0, 2: 0 }, peaceful: { 1: false, 2: false },
      bonuses: {
        1:{ dmg:1, gold:1, siege:1, spawn:1, move:1, armor:0, hpMult:1, atkSpd:1, range:1, regen:0, drawSpd:1, overheal:0, bounty:1, thorns:0 },
        2:{ dmg:1, gold:1, siege:1, spawn:1, move:1, armor:0, hpMult:1, atkSpd:1, range:1, regen:0, drawSpd:1, overheal:0, bounty:1, thorns:0 }
      },
      veins: [
        { gx:36,gy:50,w:3,h:3 },{ gx:36,gy:190,w:3,h:3 },{ gx:60,gy:120,w:3,h:3 },{ gx:84,gy:50,w:3,h:3 },{ gx:84,gy:190,w:3,h:3 },{ gx:116,gy:50,w:3,h:3 },
        { gx:116,gy:190,w:3,h:3 },{ gx:140,gy:120,w:3,h:3 },{ gx:184,gy:120,w:3,h:3 },{ gx:228,gy:120,w:3,h:3 },{ gx:250,gy:50,w:3,h:3 },{ gx:250,gy:190,w:3,h:3 },
        { gx:284,gy:50,w:3,h:3 },{ gx:284,gy:190,w:3,h:3 },{ gx:308,gy:120,w:3,h:3 },{ gx:330,gy:50,w:3,h:3 },{ gx:330,gy:190,w:3,h:3 }
      ],
      mapTowers, chests: [], chestTimer: 55, wildTimer: 25, buildings: [], units: [], projectiles: [], effects: [],
      p: { 1: makePlayerState(), 2: makePlayerState() }, aiPlayTimer: 2.0, aiShopTimer: prof.shopInt, selectedUnits: new Set(), nextId: 1
    };

    if (pvpMode !== 'guest') {
      for (let i = 0; i < 4; i++) { drawCardToHand(1, false); drawCardToHand(2, false); }
      placeBuilding(1, 'barracks', 75, 120, true); placeBuilding(1, 'farm', 70, 112, true); placeBuilding(1, 'watchtower', 83, 121, true);
      placeBuilding(2, 'barracks', 295, 120, true); placeBuilding(2, 'farm', 300, 112, true);
      if (pvpMode === 'host' || prof.startTower) placeBuilding(2, 'watchtower', 289, 121, true);
      spawnChest(true);
      for (let i = 0; i < 8; i++) spawnWildlife('deer');
      for (let i = 0; i < 5; i++) spawnWildlife('bear');
      for (let i = 0; i < 4; i++) spawnWildlife('dryad');
    }

    terrainCvs = ART.buildTerrain(COLS, ROWS, land, rocks, water, state.veins);
    const wrap = document.getElementById('wrap'); cvs.width = wrap.clientWidth || 1200; cvs.height = wrap.clientHeight || 600; cam.zoom = 1.85;
    const p0 = ART.gridToIso(myId === 1 ? 80 : 290, 122);
    cam.x = p0.x - (cvs.width / cam.zoom) * (myId === 1 ? 0.35 : 0.65); cam.y = p0.y - (cvs.height / cam.zoom) * 0.5; clampCam();
    flow.timer = 0; if (pvpMode !== 'guest') recomputeFlow(); renderHUD();
  }

  function giveCardToHand(owner, id) {
    const ps = state.p[owner];
    if (ps.hand.length >= MAX_HAND) {
      ps.discardPile.push(id);
      if (owner === myId) addText(state.buildings.find(b=>b.owner===myId)?.x || WW/2, state.buildings.find(b=>b.owner===myId)?.y || WH/2, 'HAND 15 - BURNED!', '#fb7185');
      return;
    }
    ps.hand.push(id); if (owner === myId) renderHUD();
  }

  function drawCardToHand(owner, animate = true, ignoreSoftCap = false) {
    const ps = state.p[owner];
    if (!ignoreSoftCap && ps.hand.length >= SOFT_HAND) return false;
    if (ps.drawPile.length === 0) { if (ps.discardPile.length === 0) return false; ps.drawPile = shuffle(ps.discardPile); ps.discardPile = []; }
    const cid = ps.drawPile.pop();
    if (ps.hand.length >= MAX_HAND) { ps.discardPile.push(cid); if (owner === myId) sfxUI('draw'); return false; }
    ps.hand.push(cid);
    if (animate) {
      if (owner === myId) { flyDrawAnim(cid); sfxUI('draw'); }
      else if (pvpMode === 'host' && owner === 2) NET.send({ type:'EV', ev:[{ t:'draw', id:cid }] }, false);
    }
    if (owner === myId) renderHUD();
    return true;
  }

  function flyDrawAnim(cid) {
    const side = document.getElementById('hud-side').getBoundingClientRect(), rowEl = document.getElementById('hand-row').getBoundingClientRect();
    const tx = Math.min(window.innerWidth - 150, rowEl.left + (state.p[myId].hand.length - 1) * 144), el = document.createElement('div');
    el.className = 'fly-card'; el.innerHTML = `<div style="color:var(--cyn)">DRAW</div><div>${CARDS[cid].name}</div>`;
    el.style.left = side.left + 'px'; el.style.top = (side.top - 30) + 'px'; document.body.appendChild(el);
    requestAnimationFrame(() => { el.style.transform = `translate(${tx - side.left}px, ${rowEl.top - (side.top - 30) + 20}px) scale(0.95)`; el.style.opacity = '0.2'; });
    setTimeout(() => el.remove(), 560);
  }

  const isBlocked = (gx, gy) => gx < 0 || gx >= COLS || gy < 0 || gy >= ROWS || !state.land[gy][gx] || state.rocks[gy][gx];
  const isWater = (gx, gy) => gx >= 0 && gx < COLS && gy >= 0 && gy < ROWS && state.water[gy][gx];
  const inRect = (gx, gy, r) => gx >= r.gx && gx < r.gx + r.w && gy >= r.gy && gy < r.gy + r.h;
  const isVein = (gx, gy) => state.veins.some(v => inRect(gx, gy, v));
  const getBldgAt = (gx, gy) => state.buildings.find(b => inRect(gx, gy, b));
  const getTowerAt = (gx, gy) => state.mapTowers.find(t => inRect(gx, gy, t));
  const rectsNear = (a, b, pad) => a.gx <= b.gx + b.w - 1 + pad && a.gx + a.w - 1 >= b.gx - pad && a.gy <= b.gy + b.h - 1 + pad && a.gy + a.h - 1 >= b.gy - pad;
  const mineOnVein = (foot) => state.veins.some(v => rectsNear(foot, v, 0));

  function canPlace(owner, cardId, gx, gy) {
    const c = CARDS[cardId], w = c.w || 2, h = c.h || 2, foot = { gx, gy, w, h };
    const hit = getBldgAt(gx, gy) || getBldgAt(gx + Math.floor(w/2), gy + Math.floor(h/2));
    if (hit && hit.owner === owner && hit.cardId === cardId) return { ok:true, upg:true, target:hit };
    for (let y = gy; y < gy + h; y++) for (let x = gx; x < gx + w; x++) {
      if (isBlocked(x, y) || isWater(x, y) || getTowerAt(x, y) || getBldgAt(x, y)) return { ok:false };
      if (cardId !== 'mine' && isVein(x, y)) return { ok:false };
    }
    if (state.buildings.some(b => b.owner !== owner && rectsNear(foot, b, 4))) return { ok:false };
    return { ok:true };
  }

  function placeBuilding(owner, cardId, gx, gy, free = false) {
    const chk = canPlace(owner, cardId, gx, gy); if (!chk.ok) return false;
    const c = CARDS[cardId];
    if (chk.upg) {
      const b = chk.target, add = Math.round(c.hp * 0.45);
      b.lvl++; b.maxHp += add; b.hp = Math.min(b.maxHp, b.hp + add + 60);
      addText(b.x, b.y, `LVL ${b.lvl}!`, '#f5c451'); if (!free) sfxAt('levelup', b.x, b.y); return true;
    }
    const w = c.w || 2, h = c.h || 2, cx = (gx+w/2)*TILE, cy = (gy+h/2)*TILE;
    const bObj = { id: state.nextId++, owner, cardId, gx, gy, w, h, x: cx, y: cy, lvl: 1, hp: c.hp, maxHp: c.hp, oh: 0, timer: c.interval ? c.interval*0.35 : 0, atkCd: 0 };
    state.buildings.push(bObj);
    if (cardId === 'forge') spawnUnit(owner, 'blacksmith', cx + (owner===1?28:-28), cy, { dmgMult:1, armor:0 }, bObj);
    if (cardId === 'farm' || cardId === 'estate') for (let i = 0; i < 3; i++) spawnUnit(owner, 'farmer', cx, cy, { dmgMult:1, armor:0 }, bObj);
    if (cardId === 'quarry') for (let i = 0; i < 3; i++) spawnUnit(owner, 'miner', cx, cy, { dmgMult:1, armor:0 }, bObj);
    if (!free) { addRing(cx, cy, Math.max(w, h)*0.75, owner === 1 ? '#5eead4' : '#fb7185'); sfxAt('place', cx, cy); }
    flow.timer = 0; return true;
  }

  function buildFlow(targetOwner) {
    const dist = new Int16Array(COLS * ROWS).fill(-1), q = new Int32Array(COLS * ROWS); let head = 0, tail = 0;
    for (const b of state.buildings) if (b.owner === targetOwner)
      for (let y = b.gy; y < b.gy + b.h; y++) for (let x = b.gx; x < b.gx + b.w; x++) { const idx = y * COLS + x; if (dist[idx] === -1) { dist[idx] = 0; q[tail++] = idx; } }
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
    const def = UNITS[unitId], bns = state.bonuses[owner] || { hpMult:1, armor:0, overheal:0 };
    let ux = Math.max(TILE*5, Math.min(WW - TILE*5, x + (Math.random()-0.5)*22)), uy = Math.max(TILE*5, Math.min(WH - TILE*5, y + (Math.random()-0.5)*22));
    if (!isFlyer(unitId) && isBlocked(Math.floor(ux/TILE), Math.floor(uy/TILE))) { ux = x; uy = y; }
    const maxHp = Math.round(def.hp * (def.worker ? 1 : bns.hpMult));
    state.units.push({
      id: state.nextId++, owner, unitId, x: ux, y: uy, hp: maxHp, maxHp, oh: def.worker ? 0 : bns.overheal,
      dmg: Math.round(def.dmg * bonus.dmgMult), armor: def.armor + bonus.armor + (def.worker ? 0 : bns.armor),
      atkCd: Math.random()*0.2, bannerTimer: 0, slowTimer: 0, workCd: 0, inWater: false, facing: owner === 1 ? 1 : -1, walkPhase: Math.random()*6, order: null,
      homeId: homeBldg ? homeBldg.id : null, homeX: homeBldg ? homeBldg.x : ux, homeY: homeBldg ? homeBldg.y : uy, wanderX: ux, wanderY: uy, wanderTimer: Math.random()*2
    });
  }

  function addDmgNum(t, dmg, isB, netEv = true) {
    const v = Math.round(dmg); if (v <= 0 || state.effects.length > 140) return;
    if (netEv && pvpMode === 'host' && netEvents.length < 14) netEvents.push({ t:'dmg', x:Math.round(t.x), y:Math.round(t.y), v, isB, own:t.owner });
    const scary = t.owner === myId;
    state.effects.push({ type:'dmg', x: t.x+(Math.random()-0.5)*14, y: t.y+(Math.random()-0.5)*10, z: isB?22:10, vx:(Math.random()-0.5)*12, text: scary?`-${v}`:`${v}`, color: scary?'#ff2a43':'#ffffff', scary, big: v>=24, t:0, dur:0.65 });
  }
  function spawnDust(x, y, netEv = true) {
    if (netEv && pvpMode === 'host' && netEvents.length < 24) netEvents.push({ t:'dust', x:Math.round(x), y:Math.round(y) });
    for (let i = 0; i < 7; i++) state.effects.push({ type:'dust', x:x+(Math.random()-0.5)*34, y:y+(Math.random()-0.5)*24, vx:(Math.random()-0.5)*22, vy:-14-Math.random()*18, r:7+Math.random()*8, t:0, dur:0.85+Math.random()*0.3 });
  }

  function deployCard(owner, cardId, wx, wy) {
    const c = CARDS[cardId];
    if (c.kind === 'building') return placeBuilding(owner, cardId, Math.floor(wx/TILE - ((c.w||2)-1)/2), Math.floor(wy/TILE - ((c.h||2)-1)/2));
    if (c.kind === 'unit') {
      if (isBlocked(Math.floor(wx/TILE), Math.floor(wy/TILE)) && !isFlyer(c.unit)) return false;
      for (let i = 0; i < c.count; i++) spawnUnit(owner, c.unit, wx, wy);
      addRing(wx, wy, 1.8, c.rare ? '#f5c451' : (c.titan ? '#c4b5fd' : '#67e8f9')); sfxAt(c.titan ? 'levelup' : 'spawn', wx, wy); return true;
    }
    if (c.kind === 'spell') {
      if (cardId === 'pot_of_greed') {
        addRing(wx, wy, 1.4, '#4ade80'); addText(wx, wy, '+2 CARDS!', '#4ade80'); sfxAt('levelup', wx, wy);
        drawCardToHand(owner, true, true); drawCardToHand(owner, true, true); return true;
      }
      if (cardId === 'barrage' || cardId === 'frost_nova') {
        addRing(wx, wy, c.radius / TILE, cardId === 'frost_nova' ? '#67e8f9' : '#fb7185'); sfxAt(cardId === 'frost_nova' ? 'frost' : 'boom', wx, wy);
        for (const u of state.units) if (u.owner !== owner && Math.hypot(u.x-wx, u.y-wy) <= c.radius) { applyDmg(u, c.dmg, 'siege', true, false, owner, false); if (c.freeze) u.slowTimer = c.freeze; }
        for (const b of state.buildings) if (b.owner !== owner && Math.hypot(b.x-wx, b.y-wy) <= c.radius) applyDmg(b, c.dmg*0.5, 'siege', true, true, owner, false);
      } else if (cardId === 'banner' || cardId === 'chronomancer') {
        addRing(wx, wy, c.radius / TILE, cardId === 'chronomancer' ? '#c4b5fd' : '#f5c451'); sfxAt('levelup', wx, wy);
        for (const u of state.units) if (u.owner === owner && Math.hypot(u.x-wx, u.y-wy) <= c.radius) u.bannerTimer = c.dur;
        if (cardId === 'chronomancer') for (const b of state.buildings) if (b.owner === owner && CARDS[b.cardId].bType === 'barracks') b.timer = CARDS[b.cardId].interval;
      } else if (cardId === 'repair') {
        addRing(wx, wy, c.radius / TILE, '#4ade80'); sfxAt('heal', wx, wy);
        for (const b of state.buildings) if (b.owner === owner && Math.hypot(b.x-wx, b.y-wy) <= c.radius) b.hp = Math.min(b.maxHp, b.hp + c.heal);
      }
      return true;
    }
    return false;
  }

  function openChestModal(choices) {
    chestOpen = true; chestAutoTimer = pvpMode ? 12 : 0; sfxUI('chest');
    const row = document.getElementById('chest-row'); row.innerHTML = '';
    for (const id of choices) {
      const c = CARDS[id], div = document.createElement('div');
      div.className = `card t-${c.bType} t-rare`; div.innerHTML = `<div class="ctop"><span class="cname">${c.name}</span></div>`;
      const art = document.createElement('canvas'); art.className = 'art'; art.width = 124; art.height = 76; ART.paintCardArt(art, c);
      const tag = document.createElement('div'); tag.className = 'ctag'; tag.textContent = c.kind === 'building' ? `${c.w}×${c.h} Rare` : 'Rare Card';
      const desc = document.createElement('div'); desc.className = 'cdesc'; desc.textContent = c.desc;
      div.append(art, tag, desc);
      div.onclick = () => {
        sfxUI('buy'); if (pvpMode === 'guest') NET.send({ type:'CHEST_PICK', id }); else giveCardToHand(1, id);
        chestOpen = false; document.getElementById('chest-modal').style.display = 'none';
      };
      row.appendChild(div);
    }
    document.getElementById('chest-modal').style.display = 'flex';
  }

  const addRing = (x, y, r, color, netEv = true) => {
    if (state.effects.length > 150) return;
    state.effects.push({ type:'ring', x, y, r, color, t:0, dur:0.45 });
    if (netEv && pvpMode === 'host' && netEvents.length < 22) netEvents.push({ t:'ring', x:Math.round(x), y:Math.round(y), r, col:color });
  };
  const addText = (x, y, text, color, netEv = true) => {
    state.effects.push({ type:'text', x, y, text, color, t:0, dur:1.0 });
    if (netEv && pvpMode === 'host' && netEvents.length < 24) netEvents.push({ t:'txt', x:Math.round(x), y:Math.round(y), s:text, col:color });
  };
  const clsMult = (a, d) => ((a==='swarm'&&(d==='ranged'||d==='siege'))||(a==='armored'&&d==='swarm')||(a==='ranged'&&d==='armored')) ? 1.35 : 1.0;

  function dealRaw(t, raw) { let rem = raw; if (t.oh > 0) { const ab = Math.min(t.oh, rem); t.oh -= ab; rem -= ab; } t.hp -= rem; }

  function applyDmg(t, raw, cls, ap, isB, attOwner = 0, playSfx = true, attUnit = null) {
    const bns = state.bonuses[attOwner] || { dmg:1, siege:1 };
    let d;
    if (isB) d = raw * bns.dmg * (cls==='siege'||cls==='titan' ? 1.65 : 1.0) * bns.siege;
    else { d = raw * bns.dmg * clsMult(cls, UNITS[t.unitId].cls); if (!ap) d = Math.max(2, d - t.armor); }
    dealRaw(t, d); addDmgNum(t, d, isB);
    if (!isB && t.owner === 3 && attUnit) { if (t.unitId === 'deer') t.fleeTimer = 3.5; else t.aggroId = attUnit.id; }
    if (isB && attUnit && state.bonuses[t.owner]?.thorns > 0 && UNITS[attUnit.unitId].range <= 40) {
      const refl = d * state.bonuses[t.owner].thorns; dealRaw(attUnit, refl); addDmgNum(attUnit, refl, false);
    }
    if (playSfx) sfxAt(cls === 'siege' || cls === 'titan' ? 'boom' : 'hit', t.x, t.y);
  }

  function aiTryPlayCard(cardId, prof) {
    const c = CARDS[cardId], aiB = state.buildings.filter(b => b.owner === 2);
    if (!aiB.length) return false;
    if (c.kind === 'building') {
      if (cardId === 'mine') {
        const veins = state.veins.filter(v => v.gx >= prof.minX && canPlace(2, cardId, v.gx, v.gy).ok);
        if (veins.length) { const v = veins[Math.floor(Math.random()*veins.length)]; return placeBuilding(2, cardId, v.gx, v.gy); }
      }
      const anchors = [...aiB];
      if (state.diff !== 'chill') { const openT = state.mapTowers.filter(mt => !mt.p2 && mt.gx >= prof.minX); if (openT.length && Math.random() < 0.45) anchors.unshift(openT[Math.floor(Math.random()*openT.length)]); }
      for (let i = 0; i < 28; i++) {
        const anc = anchors[Math.floor(Math.random()*anchors.length)], gx = anc.gx + Math.floor(Math.random()*16) - 8, gy = anc.gy + Math.floor(Math.random()*16) - 8;
        if (gx < prof.minX) continue;
        const chk = canPlace(2, cardId, gx, gy); if (chk.ok && (!chk.upg || i > 18)) return placeBuilding(2, cardId, gx, gy);
      }
      return false;
    }
    if (c.kind === 'unit') {
      const front = aiB.reduce((a, b) => a.gx < b.gx ? a : b), threat = state.units.find(u => u.owner === 1 && u.x > front.x - 280);
      if (threat) return deployCard(2, cardId, Math.min(WW - TILE*8, threat.x + 80), threat.y);
      return deployCard(2, cardId, Math.max(front.x - 140, prof.minX*TILE), [52, 122, 192][Math.floor(Math.random()*3)]*TILE + (Math.random()-0.5)*40);
    }
    if (c.kind === 'spell') {
      if (cardId === 'pot_of_greed') return deployCard(2, cardId, aiB[0].x, aiB[0].y);
      if (cardId === 'barrage' || cardId === 'frost_nova') { const pu = state.units.filter(u => u.owner === 1), tgt = pu.length ? pu[Math.floor(Math.random()*pu.length)] : state.buildings.find(b => b.owner === 1); return tgt ? deployCard(2, cardId, tgt.x, tgt.y) : false; }
      if (cardId === 'banner' || cardId === 'chronomancer') { const au = state.units.find(u => u.owner === 2 && !UNITS[u.unitId].worker); return au ? deployCard(2, cardId, au.x, au.y) : false; }
      if (cardId === 'repair') { const h = aiB.find(b => b.hp < b.maxHp*0.85); return h ? deployCard(2, cardId, h.x, h.y) : false; }
    }
    return false;
  }

  function updateAI(dt) {
    const prof = AI_PROFILES[state.diff], aiB = state.buildings.filter(b => b.owner === 2), ps = state.p[2];
    if (!aiB.length) return;
    if (ps.hand.length < SOFT_HAND && (ps.drawTimer += dt) >= prof.drawInt) { ps.drawTimer -= prof.drawInt; drawCardToHand(2, false); }
    if ((state.aiPlayTimer -= dt) <= 0 && ps.hand.length > 0) {
      state.aiPlayTimer = prof.playInt * (0.8 + Math.random()*0.4); let played = false;
      for (let i = 0; i < ps.hand.length; i++) if (aiTryPlayCard(ps.hand[i], prof)) { ps.discardPile.push(ps.hand.splice(i, 1)[0]); played = true; break; }
      if (!played) ps.discardPile.push(ps.hand.shift());
    }
    if ((state.aiShopTimer -= dt) <= 0) {
      state.aiShopTimer = prof.shopInt * (0.8 + Math.random()*0.4);
      const aff = SHOP_WEIGHTS.map(([id]) => id).filter(id => (state.time >= 60 || CARDS[id].kind !== 'unit') && state.gold[2] >= CARDS[id].cost);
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

  function packUnitsBinary() {
    const n = state.units.length, arr = new Uint32Array(n * 5);
    for (let i = 0, o = 0; i < n; i++, o += 5) {
      const u = state.units[i];
      arr[o] = u.id >>> 0;
      arr[o+1] = (Math.max(0, Math.round(u.x)) & 0xFFFF) | ((Math.max(0, Math.round(u.y)) & 0xFFFF) << 16);
      arr[o+2] = (Math.max(0, Math.round(u.hp)) & 0xFFFF) | ((Math.max(0, Math.round(u.maxHp)) & 0xFFFF) << 16);
      arr[o+3] = (u.owner & 0x3) | (((UNIT_IDX[u.unitId]||0) & 0x1F) << 2) | (u.facing>0?128:0) | (u.inWater?256:0) | (u.order?.type==='patrol'?512:0) | (u.bannerTimer>0?1024:0) | (u.slowTimer>0?2048:0) | ((Math.min(65535, Math.max(0, Math.round(u.oh||0))) & 0xFFFF) << 12);
      arr[o+4] = (Math.max(0, Math.round(u.dmg)) & 0xFFFF) | ((Math.max(0, Math.round(u.armor)) & 0xFFFF) << 16);
    }
    return arr.buffer;
  }

  function sendHostSnapshot(forceReliable = false) {
    const p2 = state.p[2];
    NET.send({
      type:'SNAP', time:state.time, bns:state.bonuses, p2Peace:state.peaceful[2],
      b: state.buildings.map(b => [b.id, b.owner, b.cardId, b.gx, b.gy, b.w, b.h, b.lvl, Math.round(b.hp), b.maxHp, Math.round(b.oh||0), +(b.timer.toFixed(2))]),
      u: packUnitsBinary(),
      pr: state.projectiles.map(p => [Math.round(p.x), Math.round(p.y), p.splash?1:0, p.color]),
      ch: state.chests.map(c => [c.id, Math.round(c.x), Math.round(c.y)]),
      tw: state.mapTowers.map(t => [t.p1?1:0, t.p2?1:0, t.bonus]),
      g: state.gold[2], inc: state.income[2], tb: state.towerBonus[2], r2: state.res[2], rr2: state.resRate[2], rs2: state.resSeen[2],
      p2: { h:p2.hand, dc:p2.drawPile.length, ds:p2.discardPile.length, dt:p2.drawTimer, sh:p2.shop },
      ev: netEvents, over: state.over ? (state.buildings.some(b => b.owner === 1) ? 1 : 2) : 0
    }, !forceReliable);
    netEvents = [];
  }

  function handleGuestEvents(evList) {
    if (!evList) return;
    for (const ev of evList) {
      if (ev.t === 'dmg') addDmgNum({ x:ev.x, y:ev.y, owner:ev.own }, ev.v, ev.isB, false);
      else if (ev.t === 'ring') addRing(ev.x, ev.y, ev.r, ev.col, false);
      else if (ev.t === 'txt') addText(ev.x, ev.y, ev.s, ev.col, false);
      else if (ev.t === 'dust') spawnDust(ev.x, ev.y, false);
      else if (ev.t === 'sfx') sfxAt(ev.k, ev.x, ev.y, false);
      else if (ev.t === 'draw') { flyDrawAnim(ev.id); sfxUI('draw'); }
      else if (ev.t === 'chest') openChestModal(ev.choices);
    }
  }

  function applyGuestSnapshot(m) {
    state.time = m.time; if (m.bns) state.bonuses = m.bns; if (m.p2Peace !== undefined) state.peaceful[2] = m.p2Peace;
    if (m.r2) state.res[2] = m.r2; if (m.rr2) state.resRate[2] = m.rr2; if (m.rs2) state.resSeen[2] = m.rs2;
    state.buildings = m.b.map(([id, owner, cardId, gx, gy, w, h, lvl, hp, maxHp, oh, timer]) => ({ id, owner, cardId, gx, gy, w, h, x:(gx+w/2)*TILE, y:(gy+h/2)*TILE, lvl, hp, maxHp, oh, timer }));

    const nextUnits = [], nextMap = new Map();
    const raw = m.u instanceof ArrayBuffer ? m.u : (ArrayBuffer.isView(m.u) ? m.u.buffer.slice(m.u.byteOffset, m.u.byteOffset + m.u.byteLength) : null);
    if (raw) {
      const uArr = new Uint32Array(raw);
      for (let i = 0; i < uArr.length; i += 5) {
        const id = uArr[i], w1 = uArr[i+1], w2 = uArr[i+2], w3 = uArr[i+3], w4 = uArr[i+4];
        const tx = w1 & 0xFFFF, ty = w1 >>> 16, hp = w2 & 0xFFFF, maxHp = w2 >>> 16;
        const owner = w3 & 0x3, unitId = UNIT_KEYS[(w3 >>> 2) & 0x1F] || 'militia', facing = (w3 & 128) ? 1 : -1, inWater = !!(w3 & 256), patrol = !!(w3 & 512);
        const ban = (w3 & 1024) ? 1 : 0, slw = (w3 & 2048) ? 1 : 0, oh = (w3 >>> 12) & 0xFFFF, dmg = w4 & 0xFFFF, armor = w4 >>> 16;
        let u = guestUnitMap.get(id);
        if (u) {
          u.owner = owner; u.unitId = unitId; u.tx = tx; u.ty = ty; u.hp = hp; u.maxHp = maxHp; u.oh = oh; u.facing = facing; u.inWater = inWater;
          u.dmg = dmg; u.armor = armor; u.bannerTimer = ban; u.slowTimer = slw;
          if (patrol) { if (!u.order || u.order.type !== 'patrol') u.order = { type:'patrol' }; } else u.order = null;
        } else u = { id, owner, unitId, x:tx, y:ty, tx, ty, hp, maxHp, oh, facing, inWater, dmg, armor, bannerTimer:ban, slowTimer:slw, order: patrol?{type:'patrol'}:null, walkPhase: Math.random()*6 };
        nextMap.set(id, u); nextUnits.push(u);
      }
    }
    guestUnitMap = nextMap; state.units = nextUnits;
    state.projectiles = m.pr.map(([x, y, splash, color]) => ({ x, y, splash, color }));
    state.chests = m.ch.map(([id, x, y]) => ({ id, x, y }));
    m.tw.forEach(([p1, p2, bonus], i) => { const mt = state.mapTowers[i]; if (mt) { mt.p1 = !!p1; mt.p2 = !!p2; if (bonus && mt.bonus !== bonus) { mt.bonus = bonus; mt.name = TOWER_DEFS[bonus].name; mt.desc = TOWER_DEFS[bonus].desc; } } });
    state.gold[2] = m.g; state.income[2] = m.inc; state.towerBonus[2] = m.tb;
    const p2 = state.p[2], handChanged = JSON.stringify(p2.hand) !== JSON.stringify(m.p2.h) || JSON.stringify(p2.shop) !== JSON.stringify(m.p2.sh);
    p2.hand = m.p2.h; p2.drawCount = m.p2.dc; p2.discCount = m.p2.ds; p2.drawTimer = m.p2.dt; p2.shop = m.p2.sh;
    if (handChanged) renderHUD();
    handleGuestEvents(m.ev);

    if (m.over && !state.over) {
      state.over = true; shopOpen = false; chestOpen = false;
      document.getElementById('shop-modal').style.display = 'none'; document.getElementById('chest-modal').style.display = 'none';
      const won = m.over === 2; sfxUI(won ? 'win' : 'lose');
      document.getElementById('otitle').textContent = won ? 'VICTORY!' : 'DEFEAT'; document.getElementById('otitle').style.color = won ? '#4ade80' : '#fb7185';
      document.getElementById('omsg').textContent = won ? 'All enemy buildings destroyed!' : 'Your buildings were destroyed.'; document.getElementById('overlay').style.display = 'flex';
    }
  }

  function handleHostAction(msg) {
    const p2 = state.p[2];
    if (msg.type === 'DEPLOY') {
      const idx = p2.hand[msg.idx] === msg.id ? msg.idx : p2.hand.indexOf(msg.id);
      if (idx !== -1) { const playedCard = p2.hand.splice(idx, 1)[0]; if (deployCard(2, msg.id, msg.wx, msg.wy)) p2.discardPile.push(playedCard); else p2.hand.splice(idx, 0, playedCard); }
    } else if (msg.type === 'CYCLE') {
      if (msg.idx >= 0 && msg.idx < p2.hand.length) p2.discardPile.push(p2.hand.splice(msg.idx, 1)[0]);
    } else if (msg.type === 'BUY') {
      const id = p2.shop[msg.idx]; if (id && state.gold[2] >= CARDS[id].cost) { state.gold[2] -= CARDS[id].cost; giveCardToHand(2, id); p2.shop[msg.idx] = rollShop(); }
    } else if (msg.type === 'REROLL') {
      if (state.gold[2] >= 8) { state.gold[2] -= 8; p2.shop = [rollShop(), rollShop(), rollShop(), rollShop()]; }
    } else if (msg.type === 'ORDER') {
      const set = new Set(msg.ids); let idx = 0, total = set.size || 1;
      for (const u of state.units) if (u.owner === 2 && set.has(u.id)) {
        if (msg.patrolId) { u.order = { type:'patrol', bldgId:msg.patrolId, angle:(idx++ / total)*Math.PI*2 }; if (!UNITS[u.unitId].worker) u.oh = Math.max(u.oh, 25); }
        else u.order = msg.tgtId ? { type:'attack', id:msg.tgtId } : { type:'move', x:msg.x + (Math.random()-0.5)*16, y:msg.y + (Math.random()-0.5)*16 };
      }
    } else if (msg.type === 'CHEST_PICK') {
      if (msg.id && p2.pendingChest?.includes(msg.id)) giveCardToHand(2, msg.id); p2.pendingChest = null;
    } else if (msg.type === 'PEACE') state.peaceful[2] = !!msg.val;
  }

  function update(rawDt) {
    stepCam(rawDt);
    if (pvpMode === 'host' && state.over && (pingT += rawDt) >= 3.0) { pingT = 0; NET.send({ type:'PING' }); }
    if (chestOpen && pvpMode && (chestAutoTimer -= rawDt) <= 0) { chestOpen = false; document.getElementById('chest-modal').style.display = 'none'; }
    if (paused || (!pvpMode && chestOpen) || state.over) return;

    if (pvpMode === 'guest') {
      const lerp = Math.min(1, rawDt * 14);
      for (const u of state.units) { u.walkPhase += rawDt * (u.inWater ? 6 : 11); if (u.tx !== undefined) { u.x += (u.tx - u.x)*lerp; u.y += (u.ty - u.y)*lerp; } }
      for (let i = state.effects.length - 1; i >= 0; i--) if ((state.effects[i].t += rawDt) >= state.effects[i].dur) state.effects.splice(i, 1);
      return;
    }

    const dt = rawDt * speedMult; state.time += dt;
    if ((flow.timer -= dt) <= 0) { flow.timer = 2.6; recomputeFlow(); }
    rebuildUnitGrid();

    const tc = { 1:0, 2:0 }, bns = {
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
        else if (mt.bonus === 'regen') o.regen += 10; else if (mt.bonus === 'draw') o.drawSpd += 0.10;
        else if (mt.bonus === 'overheal') o.overheal += 15; else if (mt.bonus === 'bounty') o.bounty += 0.50;
        else if (mt.bonus === 'thorns') o.thorns += 0.20; else if (mt.bonus === 'valor') { o.dmg += 0.12; o.move += 0.10; }
      }
    }
    state.towerBonus = tc; state.bonuses = bns;

    for (const ow of (pvpMode ? [1, 2] : [1])) {
      const ps = state.p[ow];
      if (ps.hand.length < SOFT_HAND) { if ((ps.drawTimer += dt * bns[ow].drawSpd) >= DRAW_INT) { ps.drawTimer -= DRAW_INT; drawCardToHand(ow, true); } }
      else ps.drawTimer = 0;
    }

    if ((state.chestTimer -= dt) <= 0) { state.chestTimer = 60; spawnChest(false); }
    if ((state.wildTimer -= dt) <= 0) {
      state.wildTimer = 35; let wildCount = 0; for (const u of state.units) if (u.owner === 3) wildCount++;
      if (wildCount < 16) spawnWildlife(['deer','deer','bear','dryad'][Math.floor(Math.random()*4)]);
    }

    const prof = AI_PROFILES[state.diff], inc = { 1:0.6, 2: pvpMode ? 0.6 : prof.baseInc }, whRate = { 1:0, 2:0 }, stRate = { 1:0, 2:0 };
    for (const b of state.buildings) {
      if (bns[b.owner].regen > 0 && b.hp < b.maxHp) b.hp = Math.min(b.maxHp, b.hp + bns[b.owner].regen * dt);
      const c = CARDS[b.cardId];
      if (c.bType === 'econ') {
        const wm = adjBldgs(b, o => o.cardId === 'windmill'), m = 1 + (b.lvl - 1)*0.45 + wm.reduce((s, w) => s + 0.45*w.lvl, 0), aiM = (!pvpMode && b.owner === 2 ? prof.econMult : 1);
        inc[b.owner] += c.income * (b.cardId === 'mine' && !mineOnVein(b) ? 0.5 : 1.0) * m * aiM;
        if (c.wheat) whRate[b.owner] += c.wheat * m * aiM; if (c.stone) stRate[b.owner] += c.stone * m * aiM;
      }
      if (c.bType === 'barracks') {
        const cl = adjBldgs(b, o => o.cardId === 'clockwork');
        b.timer += dt * (1 + (b.lvl - 1)*0.22 + cl.reduce((s, x) => s + 0.35*x.lvl, 0)) * bns[b.owner].spawn;
        if (b.timer >= c.interval) {
          b.timer -= c.interval;
          if (state.res[b.owner].wheat >= 5) { state.res[b.owner].wheat -= 5; b.timer = Math.min(c.interval * 0.9, b.timer + c.interval * 0.35); }
          const fg = adjBldgs(b, o => o.cardId === 'forge' || o.cardId === 'sanctum');
          const dmgM = 1 + (b.lvl - 1)*0.22 + fg.reduce((s, f) => s + (f.cardId==='sanctum'?0.35:0.3)*f.lvl, 0), armB = fg.reduce((s, f) => s + (f.cardId==='forge'?2*f.lvl:0), 0);
          const sx = b.x + (b.owner === 1 ? (b.w*TILE/2 + 12) : -(b.w*TILE/2 + 12));
          for (let i = 0; i < c.count; i++) spawnUnit(b.owner, c.unit, sx, b.y, { dmgMult:dmgM, armor:armB });
          addRing(b.x, b.y, Math.max(b.w, b.h)*0.6, b.owner === 1 ? '#5eead4' : '#fb7185'); sfxAt('spawn', b.x, b.y);
        }
      }
      if (c.range && (b.atkCd -= dt * bns[b.owner].atkSpd) <= 0) {
        const fg = adjBldgs(b, o => o.cardId === 'forge' || o.cardId === 'sanctum'), dmg = (c.dmg + (b.lvl - 1)*8) * (1 + fg.reduce((s, f) => s + 0.3*f.lvl, 0));
        let best = null, bd = c.range * bns[b.owner].range;
        queryUnits(b.x, b.y, bd, u => { if (u.owner !== b.owner && u.owner !== 3) { const d = Math.hypot(u.x-b.x, u.y-b.y); if (d <= bd) { bd = d; best = u; } } });
        if (best) { b.atkCd = c.cd; sfxAt('bow', b.x, b.y); state.projectiles.push({ owner:b.owner, x:b.x, y:b.y, target:best, tx:best.x, ty:best.y, isB:false, spd:390, dmg, cls:'ranged', ap:true, splash:c.splash||0, color:b.owner===1?'#67e8f9':'#fda4af' }); }
      }
      if ((b.cardId === 'shrine' || b.cardId === 'sanctum') && (b.timer += dt) >= 1) {
        b.timer -= 1;
        const isSanc = b.cardId === 'sanctum', h = (isSanc ? 25 : 11) + (b.lvl-1)*6, rad = isSanc ? 220 : 120; let ok = false;
        queryUnits(b.x, b.y, rad, u => {
          if (u.owner === b.owner && Math.hypot(u.x-b.x, u.y-b.y) <= rad) {
            if (u.hp < u.maxHp) { u.hp = Math.min(u.maxHp, u.hp + h); ok = true; }
            if (isSanc && (u.oh || 0) < 10) { u.oh = 10; ok = true; }
          }
        });
        if (isSanc) for (const ob of state.buildings) if (ob.owner === b.owner && Math.hypot(ob.x-b.x, ob.y-b.y) <= rad && (ob.oh || 0) < 10) { ob.oh = 10; ok = true; }
        if (ok) { addRing(b.x, b.y, rad/TILE, 'rgba(74,222,128,0.45)'); sfxAt('heal', b.x, b.y); }
      }
    }
    inc[1] *= bns[1].gold; inc[2] *= bns[2].gold; state.income = inc; state.gold[1] += inc[1]*dt; state.gold[2] += inc[2]*dt;
    state.resRate = { 1:{ wheat:whRate[1], stone:stRate[1] }, 2:{ wheat:whRate[2], stone:stRate[2] } };
    for (const ow of [1, 2]) {
      if (whRate[ow] > 0) { state.res[ow].wheat += whRate[ow] * dt; state.resSeen[ow].wheat = true; }
      if (stRate[ow] > 0) { state.res[ow].stone += stRate[ow] * dt; state.resSeen[ow].stone = true; }
    }
    if ((state.stoneRepairTimer -= dt) <= 0) {
      state.stoneRepairTimer += 2.0;
      for (const b of state.buildings) if (b.hp < b.maxHp && state.res[b.owner].stone >= 3) {
        state.res[b.owner].stone -= 3; b.hp = Math.min(b.maxHp, b.hp + 25); addRing(b.x, b.y, Math.max(b.w, b.h)*0.5, 'rgba(203,213,225,0.55)');
      }
    }

    const chestPool = state.time >= 60 ? CHEST_POOL : CHEST_POOL.filter(id => CARDS[id].kind !== 'unit');
    for (const u of state.units) {
      const def = UNITS[u.unitId], myBns = bns[u.owner] || { move:1, atkSpd:1, range:1, regen:0 };
      if (myBns.regen > 0 && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + myBns.regen * dt);
      if (u.bannerTimer > 0) u.bannerTimer -= dt; if (u.slowTimer > 0) u.slowTimer -= dt;
      const ugx = Math.floor(u.x/TILE), ugy = Math.floor(u.y/TILE);
      u.inWater = !isFlyer(u.unitId) && isWater(ugx, ugy);
      const haste = (u.bannerTimer>0?1.5:1.0) * (u.slowTimer>0?0.35:1.0), moveSpd = def.spd * haste * myBns.move * (u.inWater ? 0.5 : 1.0);
      u.atkCd -= dt * haste * myBns.atkSpd;

      if (u.owner === 1 || u.owner === 2) {
        for (let ci = state.chests.length - 1; ci >= 0; ci--) {
          const ch = state.chests[ci];
          if (Math.hypot(u.x - ch.x, u.y - ch.y) <= 28) {
            state.chests.splice(ci, 1); addRing(ch.x, ch.y, 2.2, '#f5c451');
            const choices = shuffle(chestPool).slice(0, 3);
            if (u.owner === 1) openChestModal(choices);
            else if (pvpMode === 'host') { state.p[2].pendingChest = choices; NET.send({ type:'EV', ev:[{ t:'chest', choices }] }, false); }
            else giveCardToHand(2, choices[0]);
          }
        }
      }

      if (u.owner === 3) {
        if (u.unitId === 'deer') {
          if (u.fleeTimer > 0) u.fleeTimer -= dt;
          let scare = null, sd = 85; queryUnits(u.x, u.y, 85, e => { if (e.owner !== 3) { const d = Math.hypot(e.x-u.x, e.y-u.y); if (d <= sd) { sd = d; scare = e; } } });
          if (scare || u.fleeTimer > 0) {
            const src = scare || { x:u.homeX, y:u.homeY }, dx = u.x - src.x, dy = u.y - src.y, d = Math.hypot(dx, dy) || 1;
            u.x += (dx/d)*moveSpd*dt; u.y += (dy/d)*moveSpd*dt; u.facing = dx>=0?1:-1; u.walkPhase += dt*12;
          } else {
            if ((u.wanderTimer -= dt) <= 0) { u.wanderTimer = 2 + Math.random()*3; u.wanderX = u.homeX + (Math.random()-0.5)*140; u.wanderY = u.homeY + (Math.random()-0.5)*140; }
            const dx = u.wanderX - u.x, dy = u.wanderY - u.y, d = Math.hypot(dx, dy);
            if (d > 8) { u.x += (dx/d)*moveSpd*0.4*dt; u.y += (dy/d)*moveSpd*0.4*dt; u.facing=(dx-dy)>=0?1:-1; u.walkPhase += dt*6; }
          }
          continue;
        }
        let wTgt = u.aggroId ? state.units.find(e => e.id === u.aggroId) : null;
        if (wTgt && Math.hypot(wTgt.x - u.homeX, wTgt.y - u.homeY) > 220) { wTgt = null; u.aggroId = null; }
        if (!wTgt && u.unitId === 'bear') { let bd = 80; queryUnits(u.x, u.y, 80, e => { if (e.owner !== 3) { const d = Math.hypot(e.x-u.x, e.y-u.y); if (d <= bd) { bd = d; wTgt = e; } } }); }
        if (wTgt) {
          const dx = wTgt.x - u.x, dy = wTgt.y - u.y, dist = Math.hypot(dx, dy);
          if (Math.abs(dx-dy) > 1) u.facing = (dx-dy)>=0?1:-1;
          if (dist <= def.range + UNITS[wTgt.unitId].r) {
            if (u.atkCd <= 0) {
              u.atkCd = def.cd;
              if (def.range > 40) { sfxAt('bow', u.x, u.y); state.projectiles.push({ owner:3, x:u.x, y:u.y, target:wTgt, tx:wTgt.x, ty:wTgt.y, isB:false, spd:320, dmg:u.dmg, cls:def.cls, ap:def.ap, splash:0, color:'#4ade80' }); }
              else applyDmg(wTgt, u.dmg, def.cls, def.ap, false, 3, true, u);
            }
          } else { u.x += (dx/dist)*moveSpd*dt; u.y += (dy/dist)*moveSpd*dt; u.walkPhase += dt*10; }
        } else {
          if ((u.wanderTimer -= dt) <= 0) { u.wanderTimer = 2.5 + Math.random()*3; u.wanderX = u.homeX + (Math.random()-0.5)*110; u.wanderY = u.homeY + (Math.random()-0.5)*110; }
          const dx = u.wanderX - u.x, dy = u.wanderY - u.y, d = Math.hypot(dx, dy);
          if (d > 8) { u.x += (dx/d)*moveSpd*0.45*dt; u.y += (dy/d)*moveSpd*0.45*dt; u.facing=(dx-dy)>=0?1:-1; u.walkPhase += dt*6; }
        }
        continue;
      }

      if (u.unitId === 'blacksmith') {
        const anchorB = u.order?.type === 'patrol' ? state.buildings.find(b => b.id === u.order.bldgId) : null, centerX = anchorB ? anchorB.x : u.x, centerY = anchorB ? anchorB.y : u.y;
        if ((u.workCd -= dt) <= 0) {
          const need = state.buildings.find(b => b.owner === u.owner && Math.hypot(b.x - centerX, b.y - centerY) <= 155 && (b.hp < b.maxHp || b.oh < 50));
          if (need) {
            const dist = Math.hypot(need.x - u.x, need.y - u.y);
            if (dist <= Math.max(need.w, need.h)*TILE*0.5 + 32) {
              u.workCd = 0.85; if (need.hp < need.maxHp) need.hp = Math.min(need.maxHp, need.hp + 16); if (need.oh < 50) need.oh = Math.min(50, (need.oh || 0) + 15);
              addRing(need.x, need.y, Math.max(need.w, need.h)*0.55, '#f5c451'); sfxAt('place', need.x, need.y);
            } else { const dx = need.x - u.x, dy = need.y - u.y; u.x += (dx/dist)*moveSpd*dt; u.y += (dy/dist)*moveSpd*dt; u.facing=(dx-dy)>=0?1:-1; u.walkPhase += dt*9; continue; }
          }
        }
      }

      let tgt = null, isB = false, patrolGoal = null;
      if (u.order && u.order.type === 'move') {
        const dx = u.order.x - u.x, dy = u.order.y - u.y, d = Math.hypot(dx, dy);
        if (d < 12) { u.order = null; u.wanderX = u.x; u.wanderY = u.y; }
        else { u.x += (dx/d)*moveSpd*dt; u.y += (dy/d)*moveSpd*dt; if (Math.abs(dx-dy)>1) u.facing=(dx-dy)>=0?1:-1; u.walkPhase += dt*(u.inWater?6:11); continue; }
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
            queryUnits(pb.x, pb.y, 320, e => { if (e.owner !== u.owner && e.owner !== 3) { const du = Math.hypot(e.x-u.x, e.y-u.y), db = Math.hypot(e.x-pb.x, e.y-pb.y); if (db <= 320 && (du < best || db < 220)) { best = Math.min(best, du); tgt = e; isB = false; } } });
          }
          if (!tgt) {
            const gx = pb.x + Math.cos(u.order.angle)*pRad, gy = pb.y + Math.sin(u.order.angle)*pRad;
            if (!isFlyer(u.unitId) && isBlocked(Math.floor(gx/TILE), Math.floor(gy/TILE))) u.order.angle += dt*3.5;
            else if (Math.hypot(gx-u.x, gy-u.y) < 42) u.order.angle += dt*(moveSpd/pRad);
            patrolGoal = { x: Math.max(TILE*4, Math.min(WW-TILE*4, pb.x+Math.cos(u.order.angle)*pRad)), y: Math.max(TILE*4, Math.min(WH-TILE*4, pb.y+Math.sin(u.order.angle)*pRad)) };
          }
        }
      }

      if (!tgt && !patrolGoal && u.unitId !== 'blacksmith') {
        const gath = isGatherer(u.unitId), scanR = gath ? 95 : (state.peaceful[u.owner] ? 150 : 240);
        if (!gath && !state.peaceful[u.owner]) {
          let wallBest = 135; for (const b of state.buildings) if (b.owner !== u.owner && b.cardId === 'wall') { const d = Math.hypot(b.x-u.x, b.y-u.y); if (d < wallBest) { wallBest = d; tgt = b; isB = true; } }
        }
        if (!tgt) { let best = scanR; queryUnits(u.x, u.y, scanR, e => { if (e.owner !== u.owner && e.owner !== 3) { const d = Math.hypot(e.x-u.x, e.y-u.y); if (d < best) { best=d; tgt=e; isB=false; } } }); }
        if (!tgt && !gath && !state.peaceful[u.owner]) { let bb = 195; for (const b of state.buildings) if (b.owner !== u.owner) { const d = Math.hypot(b.x-u.x, b.y-u.y); if (d < bb) { bb=d; tgt=b; isB=true; } } }
      }

      if (tgt) {
        const dx = tgt.x - u.x, dy = tgt.y - u.y, dist = Math.hypot(dx, dy);
        if (Math.abs(dx-dy) > 1) u.facing = (dx-dy)>=0?1:-1;
        const pad = isB ? (Math.max(tgt.w, tgt.h)*TILE*0.45) : UNITS[tgt.unitId].r, effRng = def.range * (def.range > 40 ? myBns.range : 1);
        if (dist <= effRng + pad) {
          if (u.atkCd <= 0) {
            u.atkCd = def.cd; const dmg = u.dmg * (u.bannerTimer>0?1.45:1.0);
            if (def.range > 40) {
              sfxAt(def.splash ? 'boom' : 'bow', u.x, u.y);
              state.projectiles.push({ owner:u.owner, x:u.x, y:u.y, target:tgt, tx:tgt.x, ty:tgt.y, isB, spd:def.splash?245:350, dmg, cls:def.cls, ap:def.ap, splash:def.splash, color:(u.unitId==='wyvern'||u.unitId==='airship')?'#fb923c':(u.owner===1?'#67e8f9':'#fda4af'), attUnit:u });
            } else if (def.splash > 0) {
              addRing(tgt.x, tgt.y, def.splash/TILE, '#fb923c'); sfxAt('boom', tgt.x, tgt.y);
              queryUnits(tgt.x, tgt.y, def.splash, e => { if (e.owner!==u.owner && e.owner!==3 && Math.hypot(e.x-tgt.x,e.y-tgt.y)<=def.splash) applyDmg(e,dmg,def.cls,def.ap,false,u.owner,false,u); });
              for (const b of state.buildings) if (b.owner!==u.owner && Math.hypot(b.x-tgt.x,b.y-tgt.y)<=def.splash) applyDmg(b,dmg,def.cls,def.ap,true,u.owner,false,u);
            } else applyDmg(tgt, dmg, def.cls, def.ap, isB, u.owner, true, u);
          }
        } else { u.x += (dx/dist)*moveSpd*dt; u.y += (dy/dist)*moveSpd*dt; u.walkPhase += dt*(u.inWater?6:11); }
      } else if (patrolGoal) {
        const dx = patrolGoal.x - u.x, dy = patrolGoal.y - u.y, d = Math.hypot(dx, dy);
        if (d > 4) { u.x += (dx/d)*moveSpd*dt; u.y += (dy/d)*moveSpd*dt; if (Math.abs(dx-dy)>0.5) u.facing=(dx-dy)>=0?1:-1; u.walkPhase += dt*(u.inWater?6:11); }
      } else if (isGatherer(u.unitId) || u.unitId === 'blacksmith' || state.peaceful[u.owner]) {
        const ax = (isGatherer(u.unitId) || u.unitId === 'blacksmith') ? u.homeX : u.wanderX, ay = (isGatherer(u.unitId) || u.unitId === 'blacksmith') ? u.homeY : u.wanderY;
        if ((u.wanderTimer -= dt) <= 0) { u.wanderTimer = 2 + Math.random()*3; const rSpan = isGatherer(u.unitId) ? 95 : 70; u.wanderX = ax + (Math.random()-0.5)*rSpan; u.wanderY = ay + (Math.random()-0.5)*rSpan; }
        const dx = u.wanderX - u.x, dy = u.wanderY - u.y, d = Math.hypot(dx, dy);
        if (d > 8) { u.x += (dx/d)*moveSpd*0.55*dt; u.y += (dy/d)*moveSpd*0.55*dt; if (Math.abs(dx-dy)>0.5) u.facing=(dx-dy)>=0?1:-1; u.walkPhase += dt*6; }
      } else {
        const fg = flow[u.owner], gx = Math.max(0, Math.min(COLS-1, ugx)), gy = Math.max(0, Math.min(ROWS-1, ugy));
        let tx = u.owner === 1 ? WW - TILE*75 : TILE*75, ty = u.y; const curD = fg ? fg[gy*COLS+gx] : -1;
        if (curD > 0) {
          let bestD = curD, bx = gx, by = gy;
          for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
            const nx = gx+dx, ny = gy+dy;
            if (nx>=0 && nx<COLS && ny>=0 && ny<ROWS && state.land[ny][nx] && !state.rocks[ny][nx]) {
              const nd = fg[ny*COLS+nx]; if (nd >= 0 && nd < bestD && !(dx && dy && (state.rocks[gy][nx]||state.rocks[ny][gx]))) { bestD=nd; bx=nx; by=ny; }
            }
          }
          tx = (bx+0.5)*TILE; ty = (by+0.5)*TILE;
        }
        const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy);
        if (d > 1) { u.x += (dx/d)*moveSpd*dt; u.y += (dy/d)*moveSpd*dt; if (Math.abs(dx-dy)>0.5) u.facing=(dx-dy)>=0?1:-1; u.walkPhase += dt*(u.inWater?6:11); }
        u.wanderX = u.x; u.wanderY = u.y;
      }

      if (!isFlyer(u.unitId)) {
        const gx = Math.floor(u.x/TILE), gy = Math.floor(u.y/TILE);
        for (let oy=-1;oy<=1;oy++) for (let ox=-1;ox<=1;ox++) {
          const rx = gx+ox, ry = gy+oy;
          if (isBlocked(rx, ry)) {
            const cx = Math.max(rx*TILE, Math.min(u.x, (rx+1)*TILE)), cy = Math.max(ry*TILE, Math.min(u.y, (ry+1)*TILE)), dx = u.x-cx, dy = u.y-cy, d = Math.hypot(dx, dy);
            if (d < def.r && d > 0.001) { u.x += (dx/d)*(def.r-d); u.y += (dy/d)*(def.r-d); }
          }
        }
      }
    }

    rebuildUnitGrid();
    for (let i = 0; i < state.units.length; i++) {
      const a = state.units[i], ar = UNITS[a.unitId].r;
      queryUnits(a.x, a.y, ar + 20, b => {
        if (a.id >= b.id) return;
        const dx = b.x-a.x, dy = b.y-a.y, d2 = dx*dx+dy*dy, m = ar + UNITS[b.unitId].r + 1;
        if (d2 > 0 && d2 < m*m) { const d = Math.sqrt(d2), p = (m-d)*0.35, nx = dx/d, ny = dy/d; a.x -= nx*p; a.y -= ny*p; b.x += nx*p; b.y += ny*p; }
      });
      a.x = Math.max(TILE*5, Math.min(WW - TILE*5, a.x)); a.y = Math.max(TILE*5, Math.min(WH - TILE*5, a.y));
    }

    for (let i = state.projectiles.length - 1; i >= 0; i--) {
      const p = state.projectiles[i]; if (p.target && p.target.hp > 0) { p.tx = p.target.x; p.ty = p.target.y; }
      const dx = p.tx-p.x, dy = p.ty-p.y, d = Math.hypot(dx, dy);
      if (d <= p.spd*dt + 4) {
        if (p.splash > 0) {
          addRing(p.tx, p.ty, p.splash/TILE, '#fb923c'); sfxAt('boom', p.tx, p.ty);
          queryUnits(p.tx, p.ty, p.splash, e => { if (e.owner!==3 && Math.hypot(e.x-p.tx,e.y-p.ty)<=p.splash && (!p.target||e.owner===p.target.owner)) applyDmg(e,p.dmg,p.cls,p.ap,false,p.owner,false,p.attUnit); });
          for (const b of state.buildings) if (Math.hypot(b.x-p.tx,b.y-p.ty)<=p.splash && (!p.target||b.owner===p.target.owner)) applyDmg(b,p.dmg,p.cls,p.ap,true,p.owner,false,p.attUnit);
        } else if (p.target && p.target.hp > 0) applyDmg(p.target, p.dmg, p.cls, p.ap, p.isB, p.owner, true, p.attUnit);
        state.projectiles.splice(i, 1);
      } else { p.x += (dx/d)*p.spd*dt; p.y += (dy/d)*p.spd*dt; }
    }

    for (let i = state.units.length - 1; i >= 0; i--) if (state.units[i].hp <= 0) {
      const u = state.units[i];
      if (u.owner === 3) {
        const killer = u.aggroId ? (state.units.find(x => x.id === u.aggroId)?.owner || 1) : 1;
        if (killer === 1 || killer === 2) state.gold[killer] += (u.unitId === 'deer' ? 12 : 25) * (bns[killer]?.bounty || 1);
        if (u.unitId === 'dryad' && (killer === 1 || killer === 2)) { for (const f of state.units) if (f.owner === killer && Math.hypot(f.x-u.x, f.y-u.y) <= 130) f.hp = Math.min(f.maxHp, f.hp + 40); addRing(u.x, u.y, 2.5, '#4ade80'); }
      } else { const k = u.owner === 1 ? 2 : 1; state.gold[k] += (UNITS[u.unitId].titan ? 3.5 : 0.4) * (bns[k]?.bounty || 1); }
      state.selectedUnits.delete(u.id); state.units.splice(i, 1);
    }
    for (let i = state.buildings.length - 1; i >= 0; i--) if (state.buildings[i].hp <= 0) {
      const b = state.buildings[i]; state.gold[b.owner===1?2:1] += 4;
      addRing(b.x, b.y, 2.0, '#fb7185'); spawnDust(b.x, b.y); sfxAt('destroy', b.x, b.y); state.buildings.splice(i, 1); flow.timer = 0;
    }
    for (let i = state.effects.length - 1; i >= 0; i--) if ((state.effects[i].t += dt) >= state.effects[i].dur) state.effects.splice(i, 1);

    if (!pvpMode) updateAI(dt);
    const p1C = state.buildings.filter(b => b.owner === 1).length, p2C = state.buildings.filter(b => b.owner === 2).length;
    if (p1C === 0 || p2C === 0) {
      state.over = true; shopOpen = false; chestOpen = false;
      document.getElementById('shop-modal').style.display = 'none'; document.getElementById('chest-modal').style.display = 'none';
      const won = (myId === 1 ? p2C === 0 : p1C === 0); sfxUI(won ? 'win' : 'lose');
      document.getElementById('otitle').textContent = won ? 'VICTORY!' : 'DEFEAT'; document.getElementById('otitle').style.color = won ? '#4ade80' : '#fb7185';
      document.getElementById('omsg').textContent = won ? 'All enemy buildings destroyed!' : 'Your buildings were destroyed.'; document.getElementById('overlay').style.display = 'flex';
      if (pvpMode === 'host') { sendHostSnapshot(true); return; }
    }
    if (pvpMode === 'host' && (snapTimer -= rawDt) <= 0) {
      const uc = state.units.length; snapTimer = uc > 180 ? 0.14 : (uc > 80 ? 0.11 : 0.085); sendHostSnapshot(false);
    }
  }

  function isoSort(items) {
    items.sort((a, b) => { const da = (a.cx + a.cy) - (b.cx + b.cy); return Math.abs(da) > 0.01 ? da : (a.cy - a.cx) - (b.cy - b.cx); });
    const n = items.length, vis = new Uint8Array(n), out = [];
    function visit(i) {
      if (vis[i]) return; vis[i] = 1; const a = items[i], ad = a.cx + a.cy;
      for (let j = i - 1; j >= 0 && ad - (items[j].cx + items[j].cy) <= 12; j--) { if (!vis[j]) { const b = items[j]; if ((b.x2<=a.x1+0.02&&b.y1<a.y2-0.02)||(b.y2<=a.y1+0.02&&b.x1<a.x2-0.02)) visit(j); } }
      for (let j = i + 1; j < n && (items[j].cx + items[j].cy) - ad <= 12; j++) { if (!vis[j]) { const b = items[j]; if ((b.x2<=a.x1+0.02&&b.y1<a.y2-0.02)||(b.y2<=a.y1+0.02&&b.x1<a.x2-0.02)) visit(j); } }
      out.push(a);
    }
    for (let i = 0; i < n; i++) visit(i); return out;
  }

  const PX_FONT = {
    '0':['.##.','#..#','#..#','#..#','.##.'],'1':['.##.','#.#.','..#.','..#.','####'],'2':['###.','...#','.##.','#...','####'],'3':['###.','...#','.##.','...#','###.'],
    '4':['#..#','#..#','####','...#','...#'],'5':['####','#...','###.','...#','###.'],'6':['.###','#...','###.','#..#','.##.'],'7':['####','...#','..#.','.#..','.#..'],
    '8':['.##.','#..#','.##.','#..#','.##.'],'9':['.##.','#..#','.###','...#','###.'],'-':['....','....','###.','....','....']
  };
  function drawPixelNum(g, str, cx, cy, sz, col) {
    const x0 = cx - (str.length*5*sz - sz)/2, y0 = cy - 2.5*sz, pad = sz*0.75;
    g.fillStyle = '#09050a';
    for (let i = 0; i < str.length; i++) { const gl = PX_FONT[str[i]]; if (gl) for (let r=0;r<5;r++) for (let c=0;c<4;c++) if (gl[r][c]==='#') g.fillRect(x0+(i*5+c)*sz-pad, y0+r*sz-pad, sz+pad*2, sz+pad*2); }
    g.fillStyle = col;
    for (let i = 0; i < str.length; i++) { const gl = PX_FONT[str[i]]; if (gl) for (let r=0;r<5;r++) for (let c=0;c<4;c++) if (gl[r][c]==='#') g.fillRect(x0+(i*5+c)*sz, y0+r*sz, sz, sz); }
  }

  const MM = { w:212, h:116, pad:12 }, mmRect = () => ({ x:cvs.width - MM.w - MM.pad, y:12, w:MM.w, h:MM.h });

  function draw() {
    const wrap = document.getElementById('wrap');
    if (cvs.width !== wrap.clientWidth || cvs.height !== wrap.clientHeight) { cvs.width = wrap.clientWidth; cvs.height = wrap.clientHeight; clampCam(); }
    if (window.SFX) { const vw = cvs.width/cam.zoom, vh = cvs.height/cam.zoom; SFX.setCamera(cam.x + vw/2, cam.y + vh/2, vw, vh); }
    ctx.imageSmoothingEnabled = false; ctx.fillStyle = '#091116'; ctx.fillRect(0, 0, cvs.width, cvs.height);

    const vx1 = cam.x - 160, vx2 = cam.x + cvs.width / cam.zoom + 160, vy1 = cam.y - 160, vy2 = cam.y + cvs.height / cam.zoom + 160;
    const inView = (gx, gy) => { const p = ART.gridToIso(gx, gy); return p.x >= vx1 && p.x <= vx2 && p.y >= vy1 && p.y <= vy2; };

    ctx.save(); ctx.scale(cam.zoom, cam.zoom); ctx.translate(-cam.x, -cam.y); ctx.drawImage(terrainCvs, 0, 0);

    if (dragCard && mouse.gx >= 0 && mouse.gx < COLS && mouse.gy >= 0 && mouse.gy < ROWS) {
      const c = CARDS[dragCard.id];
      if (c.kind === 'building') {
        for (const b of state.buildings) if (b.owner !== myId && inView(b.gx + b.w/2, b.gy + b.h/2)) ART.drawIsoPoly(ctx, b.gx - 4, b.gy - 4, b.w + 8, b.h + 8, 'rgba(251,113,133,0.10)', null);
        const w = c.w || 2, h = c.h || 2, gx = Math.floor(mouse.wx / TILE - (w - 1) / 2), gy = Math.floor(mouse.wy / TILE - (h - 1) / 2), chk = canPlace(myId, dragCard.id, gx, gy);
        const offVeinMine = chk.ok && !chk.upg && dragCard.id === 'mine' && !mineOnVein({ gx, gy, w, h });
        ART.drawIsoPoly(ctx, gx, gy, w, h, !chk.ok ? 'rgba(251,113,133,0.34)' : (offVeinMine ? 'rgba(245,196,81,0.28)' : 'rgba(103,232,249,0.28)'), !chk.ok ? '#fb7185' : (offVeinMine ? '#f5c451' : '#67e8f9'), 2);
        if (['forge','clockwork','windmill','sanctum'].includes(dragCard.id)) ART.drawIsoPoly(ctx, gx - 2, gy - 2, w + 4, h + 4, null, 'rgba(74,222,128,0.65)', 1.5);
      } else ART.drawIsoEllipse(ctx, mouse.wx/TILE, mouse.wy/TILE, (c.radius || 28)/TILE, c.kind==='spell'?'rgba(251,113,133,0.16)':'rgba(103,232,249,0.16)', c.kind==='spell'?'#fb7185':'#67e8f9');
    }

    const items = [];
    for (const mt of state.mapTowers) { const cx = mt.gx+mt.w/2, cy = mt.gy+mt.h/2; if (inView(cx, cy)) items.push({ kind:'mt', x1:mt.gx, y1:mt.gy, x2:mt.gx+mt.w, y2:mt.gy+mt.h, cx, cy, obj:mt }); }
    for (const ch of state.chests) { const gx = ch.x/TILE, gy = ch.y/TILE; if (inView(gx, gy)) items.push({ kind:'ch', x1:gx, y1:gy, x2:gx, y2:gy, cx:gx, cy:gy, obj:ch }); }
    for (const b of state.buildings) { const cx = b.gx+b.w/2, cy = b.gy+b.h/2; if (inView(cx, cy)) items.push({ kind:'b', x1:b.gx, y1:b.gy, x2:b.gx+b.w, y2:b.gy+b.h, cx, cy, obj:b }); }
    for (const u of state.units) { const gx = u.x/TILE, gy = u.y/TILE; if (inView(gx, gy)) items.push({ kind:'u', x1:gx, y1:gy, x2:gx, y2:gy, cx:gx, cy:gy, obj:u }); }

    for (const it of isoSort(items)) {
      if (it.kind === 'mt') ART.drawMapTower(ctx, it.obj);
      else if (it.kind === 'ch') ART.drawChest(ctx, it.obj, state.time, TILE);
      else if (it.kind === 'b') {
        const b = it.obj, c = CARDS[b.cardId]; ART.drawBuilding(ctx, b);
        const top = ART.gridToIso(b.gx + b.w/2, b.gy + b.h/2), zOff = b.w >= 5 ? 46 : (b.w >= 4 ? 36 : 28), bw = 34;
        if (b.lvl > 1) { ctx.fillStyle = '#0b1216'; ctx.fillRect(top.x+12, top.y-zOff-8, 18, 11); ctx.fillStyle = '#f5c451'; ctx.font = 'bold 9px system-ui'; ctx.textAlign = 'center'; ctx.fillText('L'+b.lvl, top.x+21, top.y-zOff+1); }
        ctx.fillStyle = '#090d14'; ctx.fillRect(top.x-bw/2, top.y-zOff-6, bw, 3);
        ctx.fillStyle = b.owner === myId ? '#4ade80' : '#fb7185'; ctx.fillRect(top.x-bw/2, top.y-zOff-6, bw*Math.max(0, b.hp/b.maxHp), 3);
        if (b.oh > 0) { ctx.fillStyle = '#67e8f9'; ctx.fillRect(top.x-bw/2, top.y-zOff-9, bw*Math.min(1, b.oh/50), 2); }
        if (c.bType === 'barracks') { ctx.fillStyle = '#090d14'; ctx.fillRect(top.x-bw/2, top.y-zOff-2, bw, 2.5); ctx.fillStyle = '#f5c451'; ctx.fillRect(top.x-bw/2, top.y-zOff-2, bw*Math.min(1, b.timer/c.interval), 2.5); }
      } else {
        const u = it.obj, def = UNITS[u.unitId], p = ART.gridToIso(u.x/TILE, u.y/TILE);
        if (state.selectedUnits.has(u.id)) { ctx.strokeStyle = u.order?.type === 'patrol' ? '#38bdf8' : '#4ade80'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.ellipse(p.x, p.y+2, def.r+3, (def.r+3)*0.5, 0, 0, Math.PI*2); ctx.stroke(); }
        ART.drawUnit(ctx, u, def, p.x, p.y);
        if (u.hp < u.maxHp || u.oh > 0 || def.titan) {
          const w = def.r*2+2; ctx.fillStyle = '#090d14'; ctx.fillRect(p.x-w/2, p.y-def.sz*0.95, w, 3);
          ctx.fillStyle = u.owner === 3 ? '#f5c451' : (u.owner === myId ? '#4ade80' : '#fb7185'); ctx.fillRect(p.x-w/2, p.y-def.sz*0.95, w*Math.max(0, u.hp/u.maxHp), 3);
          if (u.oh > 0) { ctx.fillStyle = '#67e8f9'; ctx.fillRect(p.x-w/2, p.y-def.sz*0.95-2.5, w*Math.min(1, u.oh/25), 2); }
        }
      }
    }

    for (const p of state.projectiles) { const pt = ART.gridToIso(p.x/TILE, p.y/TILE); if (pt.x>=vx1&&pt.x<=vx2&&pt.y>=vy1&&pt.y<=vy2) { ctx.fillStyle = p.splash ? '#fb923c' : p.color; ctx.fillRect(Math.round(pt.x-2), Math.round(pt.y-10), p.splash?7:5, p.splash?7:3); } }
    for (const ef of state.effects) {
      const pt = ART.gridToIso(ef.x/TILE, ef.y/TILE); if (pt.x < vx1 || pt.x > vx2 || pt.y < vy1 || pt.y > vy2) continue;
      const p = ef.t / ef.dur; ctx.save(); ctx.globalAlpha = ef.type === 'dmg' ? Math.min(1, (1 - p)*1.6) : (1 - p);
      if (ef.type === 'ring') ART.drawIsoEllipse(ctx, ef.x/TILE, ef.y/TILE, ef.r*(0.4+0.6*p), null, ef.color);
      else if (ef.type === 'dust') { ctx.fillStyle = '#94a3b8'; ctx.beginPath(); ctx.arc(pt.x+ef.vx*ef.t, pt.y+ef.vy*ef.t, ef.r*(0.6+p*0.9), 0, Math.PI*2); ctx.fill(); }
      else if (ef.type === 'dmg') drawPixelNum(ctx, ef.text, pt.x+ef.vx*ef.t+((ef.scary&&ef.big)?Math.sin(ef.t*60)*1.1:0), pt.y-ef.z-(Math.sin(p*Math.PI)*14+p*8), ef.big?(ef.scary?1.55:1.45):(ef.scary?1.25:1.1), ef.color);
      else { ctx.fillStyle = ef.color; ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'center'; ctx.fillText(ef.text, pt.x, pt.y - 24 - ef.t*20); }
      ctx.restore();
    }

    if (mouse.dragging && mouse.dragStart) {
      const x = Math.min(mouse.dragStart.ix, mouse.ix), y = Math.min(mouse.dragStart.iy, mouse.iy);
      ctx.fillStyle = 'rgba(74,222,128,0.14)'; ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 1.5/cam.zoom;
      ctx.fillRect(x, y, Math.abs(mouse.ix-mouse.dragStart.ix), Math.abs(mouse.iy-mouse.dragStart.iy));
      ctx.strokeRect(x, y, Math.abs(mouse.ix-mouse.dragStart.ix), Math.abs(mouse.iy-mouse.dragStart.iy));
    }
    ctx.restore();

    const m = mmRect(), sx = m.w / terrainCvs.width, sy = m.h / terrainCvs.height;
    ctx.fillStyle = 'rgba(10,17,22,0.92)'; ctx.fillRect(m.x, m.y, m.w, m.h); ctx.strokeStyle = '#3d5663'; ctx.lineWidth = 1.5; ctx.strokeRect(m.x, m.y, m.w, m.h);
    ctx.drawImage(terrainCvs, m.x, m.y, m.w, m.h);
    for (const ch of state.chests) { const pt = ART.gridToIso(ch.x/TILE, ch.y/TILE); ctx.fillStyle = '#fde047'; ctx.fillRect(m.x+pt.x*sx-2, m.y+pt.y*sy-2, 4, 4); }
    for (const mt of state.mapTowers) { const pt = ART.gridToIso(mt.gx+2, mt.gy+2), me = myId===1?mt.p1:mt.p2, op = myId===1?mt.p2:mt.p1; ctx.fillStyle = me&&op?'#c4b5fd':(me?'#67e8f9':(op?'#fb7185':'#fff')); ctx.fillRect(m.x+pt.x*sx-2, m.y+pt.y*sy-2, 4, 4); }
    for (const b of state.buildings) { const pt = ART.gridToIso(b.gx+b.w/2, b.gy+b.h/2); ctx.fillStyle = b.owner===myId?'#5eead4':'#fb7185'; ctx.fillRect(m.x+pt.x*sx-2, m.y+pt.y*sy-2, 4, 4); }
    for (const u of state.units) { const pt = ART.gridToIso(u.x/TILE, u.y/TILE); ctx.fillStyle = u.owner===3?'#f5c451':(u.owner===myId?'#a5f3fc':'#fecdd3'); ctx.fillRect(m.x+pt.x*sx-1, m.y+pt.y*sy-1, 2, 2); }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.strokeRect(m.x + cam.x*sx, m.y + cam.y*sy, (cvs.width/cam.zoom)*sx, (cvs.height/cam.zoom)*sy);
  }

  function renderHUD() {
    const hr = document.getElementById('hand-row'), sr = document.getElementById('shop-row'), ps = state.p[myId];
    hr.innerHTML = ''; sr.innerHTML = '';
    document.getElementById('u-hc').textContent = `Hand ${ps.hand.length}/${MAX_HAND}`;
    document.getElementById('u-deck').textContent = `${pvpMode==='guest'?(ps.drawCount??20):ps.drawPile.length} | ${pvpMode==='guest'?(ps.discCount??0):ps.discardPile.length}`;
    document.getElementById('shop-gold').textContent = `(${Math.floor(state.gold[myId])}g)`;

    ps.hand.forEach((id, idx) => {
      const c = CARDS[id], div = document.createElement('div');
      div.className = `card t-${c.bType}${c.rare ? ' t-rare' : ''}`; div.innerHTML = `<div class="ctop"><span class="cname">${c.name}</span></div>`;
      const art = document.createElement('canvas'); art.className = 'art'; art.width = 124; art.height = 76; ART.paintCardArt(art, c);
      const tag = document.createElement('div'); tag.className = 'ctag'; tag.textContent = c.kind==='building'?`${c.w}×${c.h} Bldg`:(c.rare?'Rare':c.kind);
      const desc = document.createElement('div'); desc.className = 'cdesc'; desc.textContent = c.desc;
      div.append(art, tag, desc);
      div.onmousedown = (e) => { if (e.button !== 0) return; dragCard = { idx, id }; div.classList.add('src'); const g = document.getElementById('ghost'); g.innerHTML = `<div>${c.name}</div><div style="color:var(--mut);font-size:9px">Drop on map</div>`; g.style.display = 'block'; moveGhost(e.clientX, e.clientY); };
      div.oncontextmenu = (e) => { e.preventDefault(); sfxUI('draw'); if (pvpMode === 'guest') NET.send({ type:'CYCLE', idx }); else { ps.discardPile.push(ps.hand.splice(idx, 1)[0]); renderHUD(); } };
      hr.appendChild(div);
    });

    ps.shop.forEach((id, idx) => {
      const c = CARDS[id], ok = state.gold[myId] >= c.cost, div = document.createElement('div');
      div.className = `card t-${c.bType}${ok ? '' : ' dim'}`; div.innerHTML = `<div class="ctop"><span class="cname">${c.name}</span><span class="ccost">${c.cost}g</span></div>`;
      const art = document.createElement('canvas'); art.className = 'art'; art.width = 124; art.height = 76; ART.paintCardArt(art, c);
      const tag = document.createElement('div'); tag.className = 'ctag'; tag.textContent = c.kind==='building'?`${c.w}×${c.h} Bldg`:c.kind;
      const desc = document.createElement('div'); desc.className = 'cdesc'; desc.textContent = c.desc;
      div.append(art, tag, desc);
      div.onclick = () => { if (state.gold[myId] < c.cost) return; sfxUI('buy'); if (pvpMode === 'guest') NET.send({ type:'BUY', idx }); else { state.gold[myId] -= c.cost; giveCardToHand(myId, id); ps.shop[idx] = rollShop(); renderHUD(); } };
      sr.appendChild(div);
    });
  }

  function moveGhost(cx, cy) { const g = document.getElementById('ghost'); g.style.left = (cx-62)+'px'; g.style.top = (cy-24)+'px'; const r = cvs.getBoundingClientRect(); g.classList.toggle('map', cx>=r.left&&cx<=r.right&&cy>=r.top&&cy<=r.bottom); }
  function updateCoords(e) {
    const r = cvs.getBoundingClientRect(); mouse.sx = e.clientX - r.left; mouse.sy = e.clientY - r.top;
    mouse.ix = mouse.sx / cam.zoom + cam.x; mouse.iy = mouse.sy / cam.zoom + cam.y;
    const g = ART.isoToGrid(mouse.ix, mouse.iy); mouse.wx = g.gx * TILE; mouse.wy = g.gy * TILE; mouse.gx = Math.floor(g.gx); mouse.gy = Math.floor(g.gy);
  }
  function panToMinimap(sx, sy) { const m = mmRect(); cam.x = ((sx-m.x)/m.w)*terrainCvs.width - (cvs.width/cam.zoom)/2; cam.y = ((sy-m.y)/m.h)*terrainCvs.height - (cvs.height/cam.zoom)/2; clampCam(); }

  function showTooltip(e) {
    const tip = document.getElementById('tip');
    if (e.target !== cvs || dragCard || mouse.dragging || rightDrag?.moved || shopOpen || chestOpen) { tip.style.display = 'none'; return; }
    let hovU = null, bestUD = 16;
    for (const u of state.units) { const def = UNITS[u.unitId], pt = ART.gridToIso(u.x/TILE, u.y/TILE), d = Math.hypot(pt.x - mouse.ix, (pt.y - def.sz*0.25) - mouse.iy); if (d <= Math.max(12, def.r+4) && d < bestUD) { bestUD = d; hovU = u; } }
    if (hovU) {
      const def = UNITS[hovU.unitId], bns = state.bonuses[hovU.owner] || { dmg:1, move:1 }, own = hovU.owner === 3 ? '<span style="color:var(--gold)">Neutral</span>' : (hovU.owner === myId ? '<span style="color:var(--blue)">Yours</span>' : '<span style="color:var(--red)">Enemy</span>');
      const dmg = Math.round((hovU.dmg ?? def.dmg) * bns.dmg * (hovU.bannerTimer > 0 ? 1.45 : 1)), arm = hovU.armor ?? def.armor, spd = Math.round(def.spd * bns.move * (hovU.inWater ? 0.5 : 1) * (hovU.slowTimer > 0 ? 0.35 : 1) * (hovU.bannerTimer > 0 ? 1.5 : 1));
      const tags = []; if (def.ap) tags.push('AP'); if (def.splash > 0) tags.push('Splash'); if (isFlyer(hovU.unitId)) tags.push('Flying');
      if (hovU.unitId === 'blacksmith') tags.push('<span style="color:var(--gold)">Repairs & +50 OH</span>');
      if (hovU.order?.type === 'patrol') tags.push('<span style="color:var(--cyn)">Patrolling</span>');
      if (hovU.bannerTimer > 0) tags.push('<span style="color:var(--gold)">Banner!</span>'); if (hovU.slowTimer > 0) tags.push('<span style="color:var(--cyn)">Frozen</span>'); if (hovU.inWater) tags.push('<span style="color:var(--cyn)">Water -50% Spd</span>');
      const ohStr = hovU.oh > 0 ? ` <span style="color:var(--cyn)">(+${Math.ceil(hovU.oh)} OH)</span>` : '';
      tip.style.display = 'block'; tip.style.left = (e.clientX+12)+'px'; tip.style.top = (e.clientY-10)+'px';
      tip.innerHTML = `<b>${UNIT_NAMES[hovU.unitId]||hovU.unitId}</b> — ${own}<br><span style="color:var(--mut);font-size:10.5px">${CLS_TAG[def.cls]||def.cls}</span><br>HP: <b>${Math.ceil(hovU.hp)}/${hovU.maxHp}</b>${ohStr} • DMG: <b>${dmg}</b><br>Armor: <b>${arm}</b> • Spd: <b>${spd}</b>` + (tags.length ? `<br><span style="font-size:10.5px">${tags.join(' • ')}</span>` : '');
      return;
    }
    const mt = getTowerAt(mouse.gx, mouse.gy);
    if (mt) {
      const me = myId===1?mt.p1:mt.p2, op = myId===1?mt.p2:mt.p1, st = (me&&op)?'<span style="color:var(--pur)">Both Active</span>':(me?'<span style="color:var(--blue)">You Active</span>':(op?'<span style="color:var(--red)">Enemy Active</span>':'<span style="color:var(--gold)">Neutral</span>'));
      tip.style.display = 'block'; tip.style.left = (e.clientX+12)+'px'; tip.style.top = (e.clientY-10)+'px';
      tip.innerHTML = `<b>${mt.name}</b> (${st})<br><span style="color:var(--cyn)">${mt.desc}</span><br><span style="color:var(--mut);font-size:10px">Neutral monument—both sides can share its 4-tile ring.</span>`; return;
    }
    const b = getBldgAt(mouse.gx, mouse.gy);
    if (b) {
      const c = CARDS[b.cardId], own = b.owner === myId ? '<span style="color:var(--blue)">Yours</span>' : '<span style="color:var(--red)">Enemy</span>', ohStr = b.oh > 0 ? ` <span style="color:var(--cyn)">(+${Math.ceil(b.oh)} OH)</span>` : '';
      let extra = ''; if (b.cardId === 'mine') extra = mineOnVein(b) ? '<br><span style="color:var(--gold)">On Vein (100% yield)</span>' : '<br><span style="color:var(--mut)">Off Vein (50% yield)</span>';
      tip.style.display = 'block'; tip.style.left = (e.clientX+12)+'px'; tip.style.top = (e.clientY-10)+'px';
      tip.innerHTML = `<b>${c.name} (L${b.lvl})</b> — ${own}<br>HP: ${Math.ceil(b.hp)}/${b.maxHp}${ohStr}<br><span style="color:#d0e0da">${c.desc}</span>${extra}`; return;
    }
    tip.style.display = 'none';
  }

  cvs.addEventListener('wheel', e => {
    e.preventDefault(); updateCoords(e); const ixB = mouse.ix, iyB = mouse.iy;
    cam.zoom = Math.max(1.85, Math.min(3.8, cam.zoom * (e.deltaY < 0 ? 1.12 : 0.89)));
    cam.x = ixB - mouse.sx / cam.zoom; cam.y = iyB - mouse.sy / cam.zoom; clampCam();
  }, { passive: false });

  window.addEventListener('mousemove', e => {
    updateCoords(e); if (dragCard) moveGhost(e.clientX, e.clientY);
    if (rightDrag) { const dx = e.clientX - rightDrag.mx, dy = e.clientY - rightDrag.my; if (Math.hypot(dx, dy) > 5) rightDrag.moved = true; cam.x = rightDrag.cx - dx/cam.zoom; cam.y = rightDrag.cy - dy/cam.zoom; clampCam(); }
    if (miniDrag) panToMinimap(mouse.sx, mouse.sy);
    if (mouse.down && mouse.dragStart && Math.hypot(mouse.ix-mouse.dragStart.ix, mouse.iy-mouse.dragStart.iy) > 6/cam.zoom) mouse.dragging = true;
    showTooltip(e);
  });

  cvs.addEventListener('mousedown', e => {
    if (shopOpen || (!pvpMode && chestOpen)) return;
    updateCoords(e); const m = mmRect();
    if (e.button === 0 && mouse.sx>=m.x && mouse.sx<=m.x+m.w && mouse.sy>=m.y && mouse.sy<=m.y+m.h) { miniDrag = true; panToMinimap(mouse.sx, mouse.sy); return; }
    if (e.button === 2) { rightDrag = { mx:e.clientX, my:e.clientY, cx:cam.x, cy:cam.y, moved:false }; return; }
    if (e.button === 0 && !dragCard) { mouse.down = true; mouse.dragStart = { ix:mouse.ix, iy:mouse.iy }; mouse.dragging = false; }
  });

  window.addEventListener('mouseup', e => {
    if (e.button === 2 && rightDrag) { if (!rightDrag.moved) state.selectedUnits.clear(); rightDrag = null; return; }
    miniDrag = false;
    if (dragCard && e.button === 0) {
      const r = cvs.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        if (pvpMode === 'guest') {
          const c = CARDS[dragCard.id], ok = c.kind === 'building' ? canPlace(2, dragCard.id, Math.floor(mouse.wx/TILE-((c.w||2)-1)/2), Math.floor(mouse.wy/TILE-((c.h||2)-1)/2)).ok : true;
          if (ok) NET.send({ type:'DEPLOY', idx:dragCard.idx, id:dragCard.id, wx:Math.round(mouse.wx), wy:Math.round(mouse.wy) });
        } else {
          const playedCard = state.p[1].hand.splice(dragCard.idx, 1)[0];
          if (deployCard(1, dragCard.id, mouse.wx, mouse.wy)) state.p[1].discardPile.push(playedCard);
          else state.p[1].hand.splice(dragCard.idx, 0, playedCard);
        }
      }
      dragCard = null; document.getElementById('ghost').style.display = 'none'; renderHUD(); return;
    }
    if (e.button === 0 && mouse.down) {
      if (mouse.dragging && mouse.dragStart) {
        const x1 = Math.min(mouse.dragStart.ix, mouse.ix), x2 = Math.max(mouse.dragStart.ix, mouse.ix), y1 = Math.min(mouse.dragStart.iy, mouse.iy), y2 = Math.max(mouse.dragStart.iy, mouse.iy);
        state.selectedUnits.clear();
        for (const u of state.units) if (u.owner === myId) { const pt = ART.gridToIso(u.x/TILE, u.y/TILE); if (pt.x>=x1&&pt.x<=x2&&pt.y>=y1&&pt.y<=y2) state.selectedUnits.add(u.id); }
      } else if (e.target === cvs) {
        if (state.selectedUnits.size > 0) {
          const eu = state.units.find(u => (u.owner === opId || u.owner === 3) && Math.hypot(ART.gridToIso(u.x/TILE,u.y/TILE).x-mouse.ix, ART.gridToIso(u.x/TILE,u.y/TILE).y-mouse.iy) <= UNITS[u.unitId].r + 12);
          const eb = !eu ? getBldgAt(mouse.gx, mouse.gy) : null, tgt = eu || (eb && eb.owner === opId ? eb : null), patrol = (!eu && eb && eb.owner === myId) ? eb : null;
          if (pvpMode === 'guest') NET.send({ type:'ORDER', ids:[...state.selectedUnits], tgtId:tgt?tgt.id:null, patrolId:patrol?patrol.id:null, x:Math.round(mouse.wx), y:Math.round(mouse.wy) });
          else {
            let idx = 0, total = state.selectedUnits.size || 1;
            for (const u of state.units) if (state.selectedUnits.has(u.id)) {
              if (patrol) { u.order = { type:'patrol', bldgId:patrol.id, angle:(idx++ / total)*Math.PI*2 }; if (!UNITS[u.unitId].worker) u.oh = Math.max(u.oh, 25); }
              else u.order = tgt ? { type:'attack', id:tgt.id } : { type:'move', x:mouse.wx+(Math.random()-0.5)*16, y:mouse.wy+(Math.random()-0.5)*16 };
            }
          }
          if (patrol) addRing(patrol.x, patrol.y, Math.max(patrol.w, patrol.h)*0.75, '#38bdf8', false); else addRing(mouse.wx, mouse.wy, 0.8, tgt ? '#fb7185' : '#4ade80', false);
          sfxUI('order');
        } else {
          for (const u of state.units) if (u.owner === myId) { const pt = ART.gridToIso(u.x/TILE, u.y/TILE); if (Math.hypot(pt.x-mouse.ix, pt.y-mouse.iy) <= UNITS[u.unitId].r + 10) { state.selectedUnits.add(u.id); break; } }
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
        if (msg.type === 'REMATCH_REQ') { rematch.op = true; if (rematch.me && pvpMode === 'host') startPvpRematch(); else document.getElementById('omsg').textContent = 'Opponent wants a rematch! Click Play Again to continue.'; return; }
        if (msg.type === 'REMATCH_START' && pvpMode === 'guest') { initGame('guest'); return; }
        if (pvpMode === 'host') handleHostAction(msg);
        else if (pvpMode === 'guest') { if (msg.type === 'SNAP') applyGuestSnapshot(msg); else if (msg.type === 'EV') handleGuestEvents(msg.ev); }
      },
      onClose: (reason) => { if (pvpMode) { alert(reason); initGame(null); } }
    });
  }

  const togglePvp = (force) => { const m = document.getElementById('pvp-modal'); m.style.display = (force !== undefined ? force : m.style.display !== 'flex') ? 'flex' : 'none'; };
  document.getElementById('b-pvp').onclick = () => togglePvp(); document.getElementById('b-pvp-close').onclick = () => togglePvp(false);
  document.getElementById('b-pvp-host').onclick = () => NET.host(); document.getElementById('b-pvp-join').onclick = () => NET.join(document.getElementById('pvp-join-in').value);
  document.getElementById('pvp-join-in').onkeydown = (e) => { if (e.key === 'Enter') NET.join(e.target.value); };
  document.getElementById('b-pvp-leave').onclick = () => { NET.close(); togglePvp(false); initGame(null); };

  const toggleShop = (force) => { shopOpen = force !== undefined ? force : !shopOpen; document.getElementById('shop-modal').style.display = shopOpen ? 'flex' : 'none'; if (shopOpen) renderHUD(); };
  const toggleMute = () => { if (!window.SFX) return; const m = SFX.toggleMute(), b = document.getElementById('b-sfx'); if (b) { b.textContent = m ? '🔇 Muted' : '🔊 SFX'; b.classList.toggle('active', !m); } };

  document.getElementById('b-shop').onclick = () => toggleShop(); document.getElementById('b-shop-close').onclick = () => toggleShop(false);
  document.getElementById('shop-modal').onclick = e => { if (e.target.id === 'shop-modal') toggleShop(false); };
  document.getElementById('b-chest-skip').onclick = () => {
    if (pvpMode === 'guest') NET.send({ type:'CHEST_PICK', id:null }); else if (pvpMode === 'host') state.p[1].pendingChest = null;
    chestOpen = false; document.getElementById('chest-modal').style.display = 'none';
  };
  document.getElementById('b-sfx').onclick = toggleMute;

  window.addEventListener('keydown', e => {
    if (document.activeElement?.tagName === 'INPUT') return;
    keys[e.code] = true;
    if (e.key === 'Alt') { e.preventDefault(); if (!e.repeat) { state.selectedUnits.clear(); for (const u of state.units) if (u.owner === myId && !UNITS[u.unitId].worker) state.selectedUnits.add(u.id); sfxUI('order'); } }
    if (e.code === 'KeyP' && !e.repeat) { state.peaceful[myId] = !state.peaceful[myId]; if (pvpMode === 'guest') NET.send({ type:'PEACE', val: state.peaceful[myId] }); sfxUI('order'); }
    if (e.code === 'Space' && !pvpMode) { e.preventDefault(); paused = !paused; document.getElementById('b-pause').classList.toggle('active', paused); }
    if (e.code === 'Tab' || e.code === 'KeyB') { e.preventDefault(); if (!chestOpen) toggleShop(); }
    if (e.code === 'KeyM') toggleMute();
    if (e.code === 'Escape') { if (shopOpen) toggleShop(false); else state.selectedUnits.clear(); }
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; });
  window.addEventListener('blur', () => { keys = {}; });

  document.getElementById('b-reroll').onclick = () => { if (state.gold[myId] < 8) return; sfxUI('reroll'); if (pvpMode === 'guest') NET.send({ type:'REROLL' }); else { state.gold[myId] -= 8; state.p[myId].shop = [rollShop(), rollShop(), rollShop(), rollShop()]; renderHUD(); } };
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

  let last = performance.now(), uiT = 0;
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    update(dt); draw();
    if ((uiT += dt) > 0.12) {
      uiT = 0; const ps = state.p[myId];
      document.getElementById('u-g').textContent = Math.floor(state.gold[myId]); document.getElementById('u-inc').textContent = `(+${state.income[myId].toFixed(1)}/s)`;
      const rs = state.resSeen[myId], res = state.res[myId], rr = state.resRate[myId], pw = document.getElementById('pill-wheat'), pSt = document.getElementById('pill-stone');
      if (pw) { pw.style.display = rs.wheat ? 'block' : 'none'; if (rs.wheat) { document.getElementById('u-wh').textContent = Math.floor(res.wheat); document.getElementById('u-wh-inc').textContent = `(+${rr.wheat.toFixed(1)}/s)`; } }
      if (pSt) { pSt.style.display = rs.stone ? 'block' : 'none'; if (rs.stone) { document.getElementById('u-st').textContent = Math.floor(res.stone); document.getElementById('u-st-inc').textContent = `(+${rr.stone.toFixed(1)}/s)`; } }
      document.getElementById('u-pb').textContent = state.buildings.filter(b => b.owner === myId).length;
      document.getElementById('u-eb').textContent = state.buildings.filter(b => b.owner === opId).length;
      document.getElementById('u-tw').textContent = `${state.towerBonus[myId]}/12${state.peaceful[myId] ? ' 🕊' : ''}`;
      document.getElementById('shop-gold').textContent = `(${Math.floor(state.gold[myId])}g)`;
      document.getElementById('draw-bar').style.width = ps.hand.length >= SOFT_HAND ? '100%' : `${Math.min(100, (ps.drawTimer / DRAW_INT) * 100)}%`;
      const sc = document.getElementById('shop-row').children; ps.shop.forEach((id, i) => { if (sc[i]) sc[i].classList.toggle('dim', state.gold[myId] < CARDS[id].cost); });
    }
    requestAnimationFrame(loop);
  }

  initGame(null); requestAnimationFrame(loop);
})();