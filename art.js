// art.js — 3D Cubed Elevation Terrain, Waterfalls, Floating Cubes, Rim Occlusion, Building Drop-In & Ice Cube Freeze
window.ART = (() => {
  const ISO_W = 28, ISO_H = 14, ELEV_PX = 13;
  let COLS = 370, ROWS = 244, OX = ROWS * (ISO_W / 2), OY = 70;
  let LOCAL_OWNER = 1;

  const TERRAIN_KEYS = [
    'grass1','grass2','grass3','grass4','road1','road2','water1','water2',
    'rock1','rock2','tree1','tree2','ruin1','ruin2'
  ];
  const KEYS = [
    ...TERRAIN_KEYS,
    'militia','crossbow','knight','catapult','assassin','colossus','wyvern','paladin','ranger','eclipse',
    'airship','blacksmith','farmer','miner','deer','bear','dryad',
    'farm','mine','quarry','windmill','wall','barracks','range','stable','siegeworks','airship_yard',
    'forge','clockwork','watchtower','shrine','estate','spire','maptower','sanctum','monolith','midas','chest',
    'barrage','banner','repair','frost_nova','chronomancer','pot_of_greed'
  ];

  const IMG = {}, MASK_CACHE = {}, MIP_CACHE = {};
  const chunkCache = new Map();
  const CHUNK_TILES = 20, CHUNK_SCALE = 2, CHUNK_PAD_X = 36, CHUNK_PAD_TOP = 64, CHUNK_PAD_BOT = 104, MAX_CHUNKS = 56;
  let lastTerrain = null, rebuildTimer = null;

  function scheduleRebuild() {
    chunkCache.clear();
    if (!lastTerrain || rebuildTimer) return;
    rebuildTimer = setTimeout(() => {
      rebuildTimer = null;
      if (lastTerrain) paintMinimap(lastTerrain);
    }, 60);
  }

  const TERRAIN_SET = new Set(TERRAIN_KEYS);
  function ensureSprite(k) {
    if (!k) return null;
    if (IMG[k]) return IMG[k];
    const im = new Image(); im.ok = false;
    im.onload = () => {
      im.ok = im.naturalWidth > 0;
      if (im.ok && TERRAIN_SET.has(k)) scheduleRebuild();
    };
    im.src = `assets/${k}.png`;
    IMG[k] = im;
    return im;
  }

  function registerSprites(list) {
    if (!Array.isArray(list)) return;
    for (const k of list) if (k) ensureSprite(String(k).trim());
  }

  for (const k of KEYS) ensureSprite(k);
  const hasImg = k => { const im = ensureSprite(k); return !!(im && im.ok); };
  function setLocalOwner(id) { LOCAL_OWNER = id; }

  function getGlowMask(key, owner) {
    if (owner !== 1 && owner !== 2) return null;
    const side = owner === LOCAL_OWNER ? 1 : 2;
    const ck = `${key}_${side}`;
    if (MASK_CACHE[ck]) return MASK_CACHE[ck];
    const im = ensureSprite(key);
    if (!im || !im.ok) return null;
    const c = document.createElement('canvas');
    c.width = im.naturalWidth; c.height = im.naturalHeight;
    const mg = c.getContext('2d');
    mg.drawImage(im, 0, 0);
    mg.globalCompositeOperation = 'source-in';
    mg.fillStyle = side === 1 ? '#38bdf8' : '#ff4d6d';
    mg.fillRect(0, 0, c.width, c.height);
    MASK_CACHE[ck] = c;
    return c;
  }

  function getMipSrc(key, im, targetPxW) {
    if (!key || im.naturalWidth <= targetPxW * 2.1) return im;
    let src = im, level = 0;
    while (src.width > targetPxW * 2.1 && src.width >= 32 && level < 4) {
      level++;
      const ck = `${key}_m${level}`;
      if (!MIP_CACHE[ck]) {
        const c = document.createElement('canvas');
        c.width = Math.max(16, Math.round(src.width / 2));
        c.height = Math.max(16, Math.round(src.height / 2));
        const mg = c.getContext('2d');
        mg.imageSmoothingEnabled = true;
        mg.imageSmoothingQuality = 'high';
        mg.drawImage(src, 0, 0, c.width, c.height);
        MIP_CACHE[ck] = c;
      }
      src = MIP_CACHE[ck];
    }
    return src;
  }

  function setGrid(cols, rows) { COLS = cols; ROWS = rows; OX = rows * (ISO_W / 2); OY = 70; }
  function getWorldSize(cols, rows) {
    return { w: (cols + rows) * (ISO_W / 2), h: (cols + rows) * (ISO_H / 2) + OY + 90 };
  }
  function gridToIso(gx, gy, z = 0) {
    return { x: OX + (gx - gy) * (ISO_W / 2), y: OY + (gx + gy) * (ISO_H / 2) - z * ELEV_PX };
  }
  function isoToGrid(ix, iy, z = 0) {
    const dx = (ix - OX) / (ISO_W / 2), dy = (iy + z * ELEV_PX - OY) / (ISO_H / 2);
    return { gx: (dx + dy) / 2, gy: (dy - dx) / 2 };
  }
  function hash(x, y) { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); }

  function teamCols(owner) {
    if (owner === LOCAL_OWNER) return { main:'#38bdf8', glow:'#a5f3fc', dark:'#0e7490' };
    if (owner === 1 || owner === 2) return { main:'#fb7185', glow:'#fecdd3', dark:'#9f1239' };
    return { main:'#d97706', glow:'#fde68a', dark:'#78350f' };
  }

  function drawIsoPoly(g, gx, gy, w, h, fill, stroke, lw = 1, z = 0) {
    const n = gridToIso(gx, gy, z), e = gridToIso(gx + w, gy, z);
    const s = gridToIso(gx + w, gy + h, z), wPt = gridToIso(gx, gy + h, z);
    g.beginPath(); g.moveTo(n.x, n.y); g.lineTo(e.x, e.y); g.lineTo(s.x, s.y); g.lineTo(wPt.x, wPt.y); g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }

  function drawIsoBox(g, gx, gy, w, h, zPx, topCol, leftCol, rightCol, strokeCol, z = 0) {
    const n = gridToIso(gx, gy, z), e = gridToIso(gx + w, gy, z);
    const s = gridToIso(gx + w, gy + h, z), wPt = gridToIso(gx, gy + h, z);
    g.beginPath(); g.moveTo(wPt.x, wPt.y); g.lineTo(s.x, s.y); g.lineTo(s.x, s.y - zPx); g.lineTo(wPt.x, wPt.y - zPx); g.closePath();
    g.fillStyle = leftCol; g.fill(); if (strokeCol) { g.strokeStyle = strokeCol; g.lineWidth = 1; g.stroke(); }
    g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(e.x, e.y); g.lineTo(e.x, e.y - zPx); g.lineTo(s.x, s.y - zPx); g.closePath();
    g.fillStyle = rightCol; g.fill(); if (strokeCol) { g.strokeStyle = strokeCol; g.stroke(); }
    g.beginPath(); g.moveTo(n.x, n.y - zPx); g.lineTo(e.x, e.y - zPx); g.lineTo(s.x, s.y - zPx); g.lineTo(wPt.x, wPt.y - zPx); g.closePath();
    g.fillStyle = topCol; g.fill(); if (strokeCol) { g.strokeStyle = strokeCol; g.stroke(); }
  }

  function drawIsoEllipse(g, gx, gy, radTiles, fill, stroke, z = 0) {
    const p = gridToIso(gx, gy, z);
    g.beginPath(); g.ellipse(p.x, p.y, radTiles * (ISO_W * 0.7), radTiles * (ISO_H * 0.7), 0, 0, Math.PI * 2);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1.5; g.stroke(); }
  }

  function drawImgResampled(g, im, dx, dy, dw, dh, key = null, ctxScale = 1) {
    const targetPx = dw * ctxScale;
    const src = getMipSrc(key, im, targetPx);
    const prevS = g.imageSmoothingEnabled, prevQ = g.imageSmoothingQuality;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, dx, dy, dw, dh);
    g.imageSmoothingEnabled = prevS;
    g.imageSmoothingQuality = prevQ;
  }

  function drawGroundTile(g, key, gx, gy, span, ctxScale = 1, z = 0) {
    const im = IMG[key];
    const nPt = gridToIso(gx, gy, z), p = gridToIso(gx + span / 2, gy + span / 2, z);
    const w = span * ISO_W + 0.8, h = w * (im.naturalHeight / im.naturalWidth);
    drawImgResampled(g, im, p.x - w / 2, nPt.y, w, h, key, ctxScale);
  }

  const PROP_WEIGHTS = ['rock1','rock1','rock2','rock2','tree1','tree1','tree2','ruin1','ruin2'];

  function buildProps(cols, rows, land, rocks, height = null) {
    setGrid(cols, rows);
    const props = [];
    for (let r = 0; r < rows; r += 2) {
      for (let col = 0; col < cols; col += 2) {
        const subs = [[col, r], [col + 1, r], [col, r + 1], [col + 1, r + 1]]
          .filter(([x, y]) => x < cols && y < rows && land[y][x] && rocks[y][x]);
        if (subs.length < 2) continue;
        const pk = PROP_WEIGHTS[Math.floor(hash(col * 7 + 11, r * 13 + 3) * PROP_WEIGHTS.length)];
        const z = height ? (height[subs[0][1]]?.[subs[0][0]] || 0) : 0;
        const p = gridToIso(col + 1, r + 1, z), sPt = gridToIso(col + 2, r + 2, z);
        props.push({ col, r, z, pk, subs, ix: p.x, iy: p.y, sy: sPt.y });
      }
    }
    return props;
  }

  function drawProp(g, pr, zoom = 1.85) {
    if (hasImg(pr.pk)) {
      const im = IMG[pr.pk];
      const w = 2 * ISO_W * 1.12, h = w * (im.naturalHeight / im.naturalWidth);
      drawImgResampled(g, im, pr.ix - w / 2, pr.sy - h + 3, w, h, pr.pk, zoom);
    } else {
      for (const [rx, ry] of pr.subs) {
        const h = hash(rx, ry), p = gridToIso(rx + 0.5, ry + 0.5, pr.z || 0), zPx = 8 + Math.floor(h * 7);
        drawIsoBox(g, rx + 0.06, ry + 0.06, 0.88, 0.88, zPx, '#4c6a6b', '#2d3f4f', '#3b5163', '#1d2936', pr.z || 0);
        g.fillStyle = '#4d8262'; g.fillRect(Math.round(p.x - 5), Math.round(p.y - zPx - 2), 10, 3);
      }
    }
  }

  function isRoadAt(t, gx, gy) {
    const { cols, rows, land, rocks, water, roads } = t;
    if (gx < 0 || gx >= cols || gy < 0 || gy >= rows || !land[gy][gx] || rocks[gy][gx] || water[gy][gx]) return false;
    return !!(roads && roads[gy]?.[gx]);
  }

  function drawCliffWalls(g, sx, sy, z, dropL, dropR, isWaterTile, isVoidL, isVoidR, sh) {
    const s = gridToIso(sx + 1, sy + 1, z), wP = gridToIso(sx, sy + 1, z), e = gridToIso(sx + 1, sy, z);
    if (dropL > 0) {
      g.beginPath(); g.moveTo(wP.x, wP.y); g.lineTo(s.x, s.y); g.lineTo(s.x, s.y + dropL); g.lineTo(wP.x, wP.y + dropL); g.closePath();
      g.fillStyle = isWaterTile ? (isVoidL ? '#2287a3' : '#26788e') : (sh < 0.5 ? '#4a3525' : '#402d20');
      g.fill();
      if (isWaterTile) {
        g.fillStyle = 'rgba(186,230,253,0.45)';
        g.fillRect(Math.round((wP.x + s.x) * 0.5 - 3), Math.round(wP.y + 4), 2, Math.max(4, dropL - 6));
        g.fillStyle = 'rgba(224,242,254,0.65)';
        g.fillRect(Math.round(wP.x + 2), Math.round(wP.y + 1), Math.round(s.x - wP.x - 4), 3);
      } else {
        g.fillStyle = z >= 2 ? '#598c53' : '#3d704a';
        g.beginPath(); g.moveTo(wP.x, wP.y); g.lineTo(s.x, s.y); g.lineTo(s.x, s.y + 3.5); g.lineTo(wP.x, wP.y + 3.5); g.closePath(); g.fill();
        if (isVoidL && dropL > 18) {
          g.fillStyle = '#2d1e15';
          g.beginPath(); g.moveTo(wP.x, wP.y + dropL * 0.55); g.lineTo(s.x, s.y + dropL * 0.55); g.lineTo(s.x, s.y + dropL); g.lineTo(wP.x, wP.y + dropL); g.closePath(); g.fill();
        }
      }
      g.strokeStyle = 'rgba(10,16,22,0.42)'; g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(wP.x, wP.y); g.lineTo(s.x, s.y); g.stroke();
    }
    if (dropR > 0) {
      g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(e.x, e.y); g.lineTo(e.x, e.y + dropR); g.lineTo(s.x, s.y + dropR); g.closePath();
      g.fillStyle = isWaterTile ? (isVoidR ? '#2ea3c2' : '#2f8da6') : (sh < 0.5 ? '#664933' : '#593f2c');
      g.fill();
      if (isWaterTile) {
        g.fillStyle = 'rgba(224,242,254,0.5)';
        g.fillRect(Math.round((s.x + e.x) * 0.5), Math.round(s.y + 2), 2, Math.max(4, dropR - 5));
      } else {
        g.fillStyle = z >= 2 ? '#6ca864' : '#4a8559';
        g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(e.x, e.y); g.lineTo(e.x, e.y + 3.5); g.lineTo(s.x, s.y + 3.5); g.closePath(); g.fill();
        if (isVoidR && dropR > 18) {
          g.fillStyle = '#3c291d';
          g.beginPath(); g.moveTo(s.x, s.y + dropR * 0.55); g.lineTo(e.x, e.y + dropR * 0.55); g.lineTo(e.x, e.y + dropR); g.lineTo(s.x, s.y + dropR); g.closePath(); g.fill();
        }
      }
      g.strokeStyle = 'rgba(10,16,22,0.35)'; g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(e.x, e.y); g.stroke();
    }
  }

  function drawTileTop(g, t, sx, sy, z, ctxScale) {
    const { height, water, rocks, ramps } = t;
    const hasGrass = hasImg('grass1') || hasImg('grass2') || hasImg('grass3') || hasImg('grass4');
    const grassPool = ['grass1','grass1','grass2','grass3','grass4'].filter(hasImg);
    const roadPool = ['road1','road1','road2'].filter(hasImg);
    const waterPool = ['water1','water1','water2'].filter(hasImg);
    const sh = hash(sx, sy), p = gridToIso(sx + 0.5, sy + 0.5, z);

    if (water[sy][sx]) {
      if (waterPool.length) drawGroundTile(g, waterPool[Math.floor(sh * waterPool.length)], sx, sy, 1, ctxScale, z);
      else drawIsoPoly(g, sx, sy, 1, 1, sh < 0.5 ? '#236470' : '#29727f', 'rgba(103,232,249,0.14)', 0.9, z);
    } else if (isRoadAt(t, sx, sy)) {
      if (roadPool.length) drawGroundTile(g, roadPool[Math.floor(sh * roadPool.length)], sx, sy, 1, ctxScale, z);
      else drawIsoPoly(g, sx, sy, 1, 1, sh < 0.5 ? '#756850' : '#807157', null, 0, z);
    } else if (hasGrass) {
      drawGroundTile(g, grassPool[Math.floor(sh * grassPool.length)], sx, sy, 1, ctxScale, z);
      if (z >= 2) drawIsoPoly(g, sx, sy, 1, 1, 'rgba(190,255,150,0.09)', null, 0, z);
      else if (z === 0) drawIsoPoly(g, sx, sy, 1, 1, 'rgba(10,25,20,0.14)', null, 0, z);
    } else {
      const col = z >= 2 ? (sh < 0.5 ? '#487d56' : '#508a5e') : (z === 0 ? '#27483b' : (sh < 0.33 ? '#325d49' : (sh < 0.66 ? '#396852' : '#3f735a')));
      drawIsoPoly(g, sx, sy, 1, 1, col, 'rgba(255,255,255,0.03)', 0.8, z);
      if (sh > 0.89 && !rocks[sy][sx]) {
        g.fillStyle = sh > 0.95 ? '#f9a8d4' : '#fef08a';
        g.fillRect(Math.round(p.x), Math.round(p.y), 2, 2);
      }
    }

    if (ramps?.[sy]?.[sx]) {
      drawIsoPoly(g, sx + 0.1, sy + 0.1, 0.8, 0.8, 'rgba(214,179,124,0.22)', 'rgba(245,196,81,0.32)', 0.9, z);
    }
    if (rocks[sy][sx]) {
      drawIsoPoly(g, sx, sy, 1, 1, 'rgba(30,48,52,0.55)', null, 0, z);
    }
  }

  function getChunk(cx, cy) {
    const key = `${cx}_${cy}`;
    if (chunkCache.has(key)) {
      const hit = chunkCache.get(key);
      chunkCache.delete(key);
      chunkCache.set(key, hit);
      return hit;
    }
    if (!lastTerrain) return null;
    const { cols, rows, land, rocks, water, veins, height, depth, floatCubes } = lastTerrain;
    const cStart = cx * CHUNK_TILES, cEnd = Math.min(cols, cStart + CHUNK_TILES);
    const rStart = cy * CHUNK_TILES, rEnd = Math.min(rows, rStart + CHUNK_TILES);

    const hasFloat = floatCubes && floatCubes.some(fc => fc.gx + fc.w >= cStart && fc.gx < cEnd && fc.gy + fc.h >= rStart && fc.gy < rEnd);
    let hasLand = hasFloat;
    for (let y = rStart; y < rEnd && !hasLand; y++)
      for (let x = cStart; x < cEnd; x++) if (land[y][x]) { hasLand = true; break; }
    if (!hasLand) {
      const empty = { empty: true };
      chunkCache.set(key, empty);
      return empty;
    }

    setGrid(cols, rows);
    const nIso = gridToIso(cStart, rStart), eIso = gridToIso(cStart + CHUNK_TILES, rStart);
    const sIso = gridToIso(cStart + CHUNK_TILES, rStart + CHUNK_TILES), wIso = gridToIso(cStart, rStart + CHUNK_TILES);
    const wx0 = wIso.x - CHUNK_PAD_X, wy0 = nIso.y - CHUNK_PAD_TOP;
    const ww = (eIso.x - wIso.x) + CHUNK_PAD_X * 2, wh = (sIso.y - nIso.y) + CHUNK_PAD_TOP + CHUNK_PAD_BOT;

    const c = document.createElement('canvas');
    c.width = Math.ceil(ww * CHUNK_SCALE);
    c.height = Math.ceil(wh * CHUNK_SCALE);
    const g = c.getContext('2d');
    g.save();
    g.scale(CHUNK_SCALE, CHUNK_SCALE);
    g.translate(-wx0, -wy0);

    if (floatCubes) {
      for (const fc of floatCubes) {
        if (fc.gx + fc.w <= cStart || fc.gx >= cEnd || fc.gy + fc.h <= rStart || fc.gy >= rEnd) continue;
        drawIsoBox(g, fc.gx, fc.gy, fc.w, fc.h, -fc.dep, '#3d704a', '#402d20', '#593f2c', 'rgba(10,16,22,0.45)', fc.z);
        drawIsoPoly(g, fc.gx, fc.gy, fc.w, fc.h, fc.z >= 2 ? '#4d8759' : '#396852', 'rgba(255,255,255,0.08)', 0.8, fc.z);
      }
    }

    for (let r = rStart; r < rEnd; r++) {
      for (let col = cStart; col < cEnd; col++) {
        if (!land[r][col]) continue;
        const z = height ? height[r][col] : 1;
        const sh = hash(col, r);
        const isVoidL = r + 1 >= rows || !land[r + 1][col];
        const isVoidR = col + 1 >= cols || !land[r][col + 1];
        const dBase = depth ? depth[r][col] : 28;
        const dropL = isVoidL ? (dBase + z * ELEV_PX) : Math.max(0, (z - (height ? height[r + 1][col] : 1)) * ELEV_PX);
        const dropR = isVoidR ? (dBase + z * ELEV_PX) : Math.max(0, (z - (height ? height[r][col + 1] : 1)) * ELEV_PX);

        if (dropL > 0 || dropR > 0) drawCliffWalls(g, col, r, z, dropL, dropR, water[r][col], isVoidL, isVoidR, sh);
        drawTileTop(g, lastTerrain, col, r, z, CHUNK_SCALE);
      }
    }

    for (const v of veins) {
      if (v.gx + v.w >= cStart && v.gx < cEnd && v.gy + v.h >= rStart && v.gy < rEnd) {
        const vz = height?.[v.gy]?.[v.gx] ?? 1;
        drawIsoPoly(g, v.gx, v.gy, v.w, v.h, 'rgba(245,196,81,0.18)', '#f5c451', 1.2, vz);
        drawIsoBox(g, v.gx + 0.6, v.gy + 0.6, 1.1, 1.1, 8, '#fde047', '#b45309', '#f5c451', '#451a03', vz);
        drawIsoBox(g, v.gx + 1.5, v.gy + 1.3, 0.9, 0.9, 6, '#f5c451', '#92400e', '#d97706', '#451a03', vz);
      }
    }

    g.restore();
    const entry = { cvs: c, wx0, wy0, ww, wh };
    chunkCache.set(key, entry);
    if (chunkCache.size > MAX_CHUNKS) {
      const oldest = chunkCache.keys().next().value;
      chunkCache.delete(oldest);
    }
    return entry;
  }

  function drawTerrain(g, camX, camY, vw, vh) {
    if (!lastTerrain) return;
    const { cols, rows } = lastTerrain;
    const cxMax = Math.ceil(cols / CHUNK_TILES), cyMax = Math.ceil(rows / CHUNK_TILES);
    const prevS = g.imageSmoothingEnabled, prevQ = g.imageSmoothingQuality;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';

    for (let cy = 0; cy < cyMax; cy++) {
      for (let cx = 0; cx < cxMax; cx++) {
        const cStart = cx * CHUNK_TILES, rStart = cy * CHUNK_TILES;
        const nIso = gridToIso(cStart, rStart), eIso = gridToIso(cStart + CHUNK_TILES, rStart);
        const sIso = gridToIso(cStart + CHUNK_TILES, rStart + CHUNK_TILES), wIso = gridToIso(cStart, rStart + CHUNK_TILES);
        const wx0 = wIso.x - CHUNK_PAD_X, wy0 = nIso.y - CHUNK_PAD_TOP;
        const ww = (eIso.x - wIso.x) + CHUNK_PAD_X * 2, wh = (sIso.y - nIso.y) + CHUNK_PAD_TOP + CHUNK_PAD_BOT;
        if (wx0 + ww < camX || wx0 > camX + vw || wy0 + wh < camY || wy0 > camY + vh) continue;

        const ch = getChunk(cx, cy);
        if (ch && !ch.empty) g.drawImage(ch.cvs, ch.wx0, ch.wy0, ch.ww, ch.wh);
      }
    }

    g.imageSmoothingEnabled = prevS;
    g.imageSmoothingQuality = prevQ;
  }

  function drawRimTile(g, gx, gy, z, zoom = 1.85) {
    if (!lastTerrain) return;
    drawTileTop(g, lastTerrain, gx, gy, z, zoom);
  }

  function paintMinimap(t) {
    const { c, cols, rows, land, rocks, water, veins, height, scale } = t;
    setGrid(cols, rows);
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.save();
    g.scale(scale, scale);

    for (let r = 0; r < rows; r += 2) {
      for (let col = 0; col < cols; col += 2) {
        if (!land[r]?.[col] && !land[r + 1]?.[col + 1]) continue;
        const z = height?.[r]?.[col] ?? 1;
        let colFill = z >= 2 ? '#3e7356' : (z === 0 ? '#244538' : '#2f5947');
        if (rocks[r]?.[col]) colFill = '#3b5163';
        else if (water[r]?.[col]) colFill = '#266c78';
        else if (isRoadAt(t, col, r)) colFill = '#6e654b';
        drawIsoPoly(g, col, r, 2, 2, colFill, null);
      }
    }
    for (const v of veins) drawIsoPoly(g, v.gx, v.gy, v.w, v.h, '#f5c451', null);
    g.restore();
  }

  function buildTerrain(cols, rows, land, rocks, water, veins, roads = null, height = null, ramps = null, depth = null, floatCubes = null) {
    setGrid(cols, rows);
    chunkCache.clear();
    const ws = getWorldSize(cols, rows), scale = 0.25;
    const c = document.createElement('canvas');
    c.width = Math.ceil(ws.w * scale);
    c.height = Math.ceil(ws.h * scale);
    lastTerrain = { c, cols, rows, land, rocks, water, veins, roads, height, ramps, depth, floatCubes, scale };
    paintMinimap(lastTerrain);
    return c;
  }

  function drawMapTower(g, mt, zoom = 1.85, z = 1) {
    const me = LOCAL_OWNER === 1 ? mt.p1 : mt.p2;
    const op = LOCAL_OWNER === 1 ? mt.p2 : mt.p1;
    const rad = mt.rad || 4, both = me && op;
    const fill = both ? 'rgba(196,181,253,0.14)' : (me ? 'rgba(56,189,248,0.14)' : (op ? 'rgba(251,113,133,0.14)' : 'rgba(245,196,81,0.08)'));
    const stroke = both ? '#c4b5fd' : (me ? '#38bdf8' : (op ? '#fb7185' : 'rgba(245,196,81,0.45)'));
    drawIsoPoly(g, mt.gx - rad, mt.gy - rad, mt.w + rad * 2, mt.h + rad * 2, fill, stroke, 1.5, z);

    const p = gridToIso(mt.gx + mt.w / 2, mt.gy + mt.h / 2, z);
    if (hasImg('maptower')) {
      const im = IMG.maptower, sPt = gridToIso(mt.gx + mt.w, mt.gy + mt.h, z);
      const w = (mt.w + mt.h) * (ISO_W / 2) * 1.04, h = w * (im.naturalHeight / im.naturalWidth);
      drawImgResampled(g, im, p.x - w / 2, sPt.y - h + 2, w, h, 'maptower', zoom);
      return;
    }
    drawIsoBox(g, mt.gx + 0.7, mt.gy + 0.7, mt.w - 1.4, mt.h - 1.4, 48, '#647d99', '#314257', '#445973', '#1d2836', z);
    g.strokeStyle = stroke; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y - 46, 18, 0, Math.PI * 2); g.stroke();
    g.fillStyle = me ? '#38bdf8' : '#334155'; g.fillRect(Math.round(p.x - 8), Math.round(p.y - 50), 6, 6);
    g.fillStyle = op ? '#fb7185' : '#334155'; g.fillRect(Math.round(p.x + 2), Math.round(p.y - 50), 6, 6);
    g.fillStyle = '#497d60'; g.fillRect(Math.round(p.x - 12), Math.round(p.y - 10), 9, 6);
  }

  function drawChest(g, ch, t, tile = 20, zoom = 1.85, z = 1) {
    const p = gridToIso(ch.x / tile, ch.y / tile, z), bob = Math.sin(t * 4 + ch.id) * 2;
    drawIsoEllipse(g, ch.x / tile, ch.y / tile, 1.1, 'rgba(245,196,81,0.18)', 'rgba(245,196,81,0.65)', z);
    if (hasImg('chest')) {
      const im = IMG.chest, scale = 28 / im.naturalHeight;
      const w = im.naturalWidth * scale, h = im.naturalHeight * scale;
      drawImgResampled(g, im, p.x - w / 2, p.y - h + 4 + bob, w, h, 'chest', zoom);
      return;
    }
    g.fillStyle = '#78350f'; g.fillRect(Math.round(p.x - 9), Math.round(p.y - 12 + bob), 18, 12);
    g.fillStyle = '#f5c451'; g.fillRect(Math.round(p.x - 10), Math.round(p.y - 13 + bob), 20, 4);
    g.fillStyle = '#fef08a'; g.fillRect(Math.round(p.x - 2), Math.round(p.y - 9 + bob), 4, 5);
  }

  function drawBuilding(g, b, cardDef = null, zoom = 1.85, z = 1) {
    const tc = teamCols(b.owner);
    const dropping = b.dropDur > 0 && b.dropT < b.dropDur;
    const dp = dropping ? Math.max(0, Math.min(1, b.dropT / b.dropDur)) : 1;
    const ease = dropping ? (1 - Math.pow(1 - dp, 3)) : 1;
    const dropPx = dropping ? (1 - ease) * 48 : 0;
    const alpha = dropping ? Math.min(1, 0.08 + dp * 1.35) : 1;

    g.save();
    if (dropping) g.globalAlpha = 0.25 + dp * 0.75;
    drawIsoPoly(g, b.gx, b.gy, b.w, b.h, b.owner === LOCAL_OWNER ? 'rgba(56,189,248,0.14)' : 'rgba(251,113,133,0.14)', tc.main, 1.4, z);
    g.restore();

    g.save();
    if (dropping) {
      g.globalAlpha = alpha;
      g.translate(0, -dropPx);
    }

    const p = gridToIso(b.gx + b.w / 2, b.gy + b.h / 2, z);
    const spriteKey = (cardDef && cardDef.sprite) ? cardDef.sprite : b.cardId;

    if (hasImg(spriteKey)) {
      const im = IMG[spriteKey], sPt = gridToIso(b.gx + b.w, b.gy + b.h, z);
      const imgW = (b.w + b.h) * (ISO_W / 2) * 1.04, imgH = imgW * (im.naturalHeight / im.naturalWidth);
      drawImgResampled(g, im, p.x - imgW / 2, sPt.y - imgH + 2, imgW, imgH, spriteKey, zoom);
      g.restore();
      return;
    }

    if (b.cardId === 'farm' || b.cardId === 'estate') {
      drawIsoPoly(g, b.gx + 0.15, b.gy + 0.15, b.w - 0.3, b.h - 0.3, '#3d7055', null, 1, z);
      drawIsoPoly(g, b.gx + 0.35, b.gy + 0.35, b.w - 0.7, b.h - 0.7, b.cardId === 'estate' ? '#f472b6' : '#eab308', '#254735', 1, z);
      drawIsoBox(g, b.gx + 0.4, b.gy + 0.4, 1.4, 1.4, 16, tc.main, '#36485e', '#4b627d', '#1c2633', z);
    } else if (b.cardId === 'mine' || b.cardId === 'midas') {
      drawIsoBox(g, b.gx + 0.3, b.gy + 0.3, b.w - 0.6, b.h - 0.6, 15, b.cardId === 'midas' ? '#fde047' : '#785038', '#473022', '#5c3d2c', '#261810', z);
      g.fillStyle = '#f5c451'; g.fillRect(Math.round(p.x - 5), Math.round(p.y - 9), 10, 6);
    } else if (b.cardId === 'quarry') {
      drawIsoPoly(g, b.gx + 0.15, b.gy + 0.15, b.w - 0.3, b.h - 0.3, '#334155', '#1e293b', 1, z);
      drawIsoBox(g, b.gx + 0.35, b.gy + 0.35, 1.2, 1.2, 16, '#94a3b8', '#475569', '#64748b', '#1e293b', z);
      drawIsoBox(g, b.gx + 1.5, b.gy + 1.2, 1.1, 1.1, 10, '#cbd5e1', '#64748b', '#94a3b8', '#1e293b', z);
      g.fillStyle = '#78350f'; g.fillRect(Math.round(p.x - 2), Math.round(p.y - 26), 4, 16);
      g.fillStyle = tc.main; g.fillRect(Math.round(p.x - 4), Math.round(p.y - 27), 10, 3);
    } else if (b.cardId === 'airship_yard') {
      drawIsoBox(g, b.gx + 0.3, b.gy + 0.3, b.w - 0.6, b.h - 0.6, 16, '#7c5836', '#473022', '#5e4028', '#261810', z);
      drawIsoBox(g, b.gx + 0.5, b.gy + 0.5, 1.2, 1.2, 34, tc.main, '#334155', '#475569', '#1e293b', z);
      g.fillStyle = '#e2e8f0'; g.beginPath(); g.ellipse(p.x + 6, p.y - 34, 16, 8, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = tc.main; g.fillRect(Math.round(p.x - 6), Math.round(p.y - 36), 24, 4);
      g.fillStyle = '#78350f'; g.fillRect(Math.round(p.x - 1), Math.round(p.y - 26), 14, 5);
    } else if (b.cardId === 'wall') {
      drawIsoBox(g, b.gx + 0.1, b.gy + 0.1, b.w - 0.2, b.h - 0.2, 20, '#738ca6', '#3a4b5e', '#526880', '#1e2833', z);
      g.fillStyle = tc.main; g.fillRect(Math.round(p.x - 3), Math.round(p.y - 12), 6, 6);
    } else if (b.cardId === 'shrine' || b.cardId === 'sanctum') {
      drawIsoBox(g, b.gx + 0.3, b.gy + 0.3, b.w - 0.6, b.h - 0.6, b.w > 3 ? 22 : 14, '#647d99', '#3b4e66', '#4f6885', '#1d2836', z);
      g.fillStyle = b.cardId === 'sanctum' ? '#f472b6' : '#4ade80';
      g.fillRect(Math.round(p.x - 6), Math.round(p.y - (b.w > 3 ? 30 : 22)), 12, 10);
    } else {
      const tall = ['watchtower','spire','monolith','clockwork'].includes(b.cardId) || (cardDef && cardDef.range) ? 38 : (b.w >= 4 ? 26 : 20);
      drawIsoBox(g, b.gx + 0.25, b.gy + 0.25, b.w - 0.5, b.h - 0.5, tall, b.cardId === 'monolith' ? '#7c3aed' : '#5b7594', '#2d3e52', '#435a75', '#1a2430', z);
      drawIsoPoly(g, b.gx + b.w * 0.35, b.gy + b.h * 0.35, b.w * 0.3, b.h * 0.3, tc.main, tc.glow, 1, z);
      g.fillStyle = tc.glow; g.fillRect(Math.round(p.x - 4), Math.round(p.y - tall - 4), 8, 8);
    }
    g.restore();
  }

  function drawIceCube(g, ix, iy, r, sz, lift) {
    const hw = Math.max(9, r * 1.15), hh = hw * 0.5, h = Math.max(18, sz * 0.92), baseY = iy + 3 - lift;
    const nX = ix, nY = baseY - hh * 2;
    const eX = ix + hw, eY = baseY - hh;
    const sX = ix, sY = baseY;
    const wX = ix - hw, wY = baseY - hh;

    g.save();
    g.beginPath(); g.moveTo(wX, wY); g.lineTo(sX, sY); g.lineTo(sX, sY - h); g.lineTo(wX, wY - h); g.closePath();
    g.fillStyle = 'rgba(56, 189, 248, 0.34)'; g.fill();
    g.beginPath(); g.moveTo(sX, sY); g.lineTo(eX, eY); g.lineTo(eX, eY - h); g.lineTo(sX, sY - h); g.closePath();
    g.fillStyle = 'rgba(14, 165, 233, 0.42)'; g.fill();
    g.beginPath(); g.moveTo(nX, nY - h); g.lineTo(eX, eY - h); g.lineTo(sX, sY - h); g.lineTo(wX, wY - h); g.closePath();
    g.fillStyle = 'rgba(186, 230, 253, 0.46)'; g.fill();

    g.strokeStyle = 'rgba(224, 242, 254, 0.85)'; g.lineWidth = 1.1;
    g.stroke();
    g.beginPath();
    g.moveTo(wX, wY - h); g.lineTo(wX, wY); g.lineTo(sX, sY); g.lineTo(eX, eY); g.lineTo(eX, eY - h);
    g.moveTo(sX, sY - h); g.lineTo(sX, sY);
    g.stroke();

    g.strokeStyle = 'rgba(255, 255, 255, 0.65)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(wX + 3, wY - h + 4); g.lineTo(sX - 2, sY - h + 7); g.stroke();
    g.restore();
  }

  function drawUnitOverlays(g, u, def, ix, iy, bob) {
    if (u.slowTimer > 0) {
      drawIceCube(g, ix, iy, def.r || 9, def.sz || 22, u.unitId === 'airship' ? 7 : 0);
    }
    if (!(u.burnTimer > 0) && !(u.charmTimer > 0)) return;
    const t = performance.now() * 0.012 + (u.id || 0);
    if (u.burnTimer > 0) {
      const h = Math.max(12, (def.sz || 22) * 0.65);
      for (let i = 0; i < 4; i++) {
        const ox = Math.sin(t * 1.3 + i * 1.9) * (def.r * 0.55);
        const oy = -((t * 1.8 + i * 5) % h);
        g.fillStyle = i % 2 === 0 ? '#fb923c' : '#fde047';
        g.fillRect(Math.round(ix + ox - 1), Math.round(iy + bob + oy - 2), 2.5, 3);
      }
    }
    if (u.charmTimer > 0) {
      const topY = iy + bob - Math.max(18, (def.sz || 22) * 0.85);
      const ox = Math.cos(t * 0.9) * 5;
      g.fillStyle = '#c084fc';
      g.fillRect(Math.round(ix + ox - 1.5), Math.round(topY), 3, 3);
      g.fillStyle = '#f5d0fe';
      g.fillRect(Math.round(ix - ox - 1), Math.round(topY - 3), 2, 2);
    }
  }

  function drawUnit(g, u, def, ix, iy) {
    const tc = teamCols(u.owner), bob = u.slowTimer > 0 ? 0 : Math.sin(u.walkPhase) * 1.1;
    const isAir = u.unitId === 'airship';
    const spriteKey = def.sprite || u.unitId;
    const prevS = g.imageSmoothingEnabled;
    g.imageSmoothingEnabled = false;

    if (u.inWater) {
      g.strokeStyle = 'rgba(165,243,252,0.75)'; g.lineWidth = 1.4;
      g.beginPath(); g.ellipse(ix, iy + 2, def.r * 0.75, def.r * 0.38, 0, 0, Math.PI * 2); g.stroke();
    } else {
      g.fillStyle = isAir ? 'rgba(8,14,16,0.32)' : 'rgba(8,14,16,0.45)';
      g.beginPath(); g.ellipse(ix, iy + 2, def.r * (isAir ? 0.85 : 0.65), def.r * (isAir ? 0.42 : 0.32), 0, 0, Math.PI * 2); g.fill();
    }

    if (hasImg(spriteKey)) {
      const im = IMG[spriteKey];
      const mult = isAir ? 0.90 : ((def.sz >= 35) ? 0.68 : 0.58);
      const scale = (def.sz * mult) / im.naturalHeight;
      const w = im.naturalWidth * scale, h = im.naturalHeight * scale;
      const lift = isAir ? 7 : 0;
      const dx = Math.round(-w / 2), dy = Math.round(-h + 3 - lift), dw = Math.round(w), dh = Math.round(h);
      const mask = (u.owner === 1 || u.owner === 2) ? getGlowMask(spriteKey, u.owner) : null;

      g.save();
      g.translate(Math.round(ix), Math.round(iy + bob));
      g.scale(u.facing, 1);
      if (mask) {
        g.globalAlpha = 0.28;
        for (const [ox, oy] of [[-1.1,-1.1],[1.1,-1.1],[-1.1,1.1],[1.1,1.1]]) g.drawImage(mask, dx + ox, dy + oy, dw, dh);
        g.globalAlpha = 0.75;
        for (const [ox, oy] of [[-0.6,0],[0.6,0],[0,-0.6],[0,0.6]]) g.drawImage(mask, dx + ox, dy + oy, dw, dh);
        g.globalAlpha = 1;
      }
      g.drawImage(im, dx, dy, dw, dh);
      g.restore();
      drawUnitOverlays(g, u, def, ix, iy, bob);
      g.imageSmoothingEnabled = prevS;
      return;
    }

    g.save();
    g.translate(Math.round(ix), Math.round(iy - def.sz * 0.22 + bob));
    g.scale(u.facing * 0.62, 0.62);
    if (u.owner === 1 || u.owner === 2) { g.shadowColor = u.owner === LOCAL_OWNER ? '#38bdf8' : '#ff4d6d'; g.shadowBlur = 4; }

    if (u.unitId === 'militia') {
      g.fillStyle = '#1e293b'; g.fillRect(-4, -3, 8, 10); g.fillStyle = tc.main; g.fillRect(-5, -1, 4, 6);
      g.fillStyle = '#94a3b8'; g.fillRect(-4, -9, 8, 5); g.fillStyle = tc.glow; g.fillRect(1, -6, 3, 2);
      g.fillStyle = '#92400e'; g.beginPath(); g.arc(4, 1, 4, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#cbd5e1'; g.lineWidth = 2; g.beginPath(); g.moveTo(-2, 4); g.lineTo(10, -10); g.stroke();
    } else if (u.unitId === 'crossbow' || u.unitId === 'ranger') {
      g.fillStyle = u.unitId === 'ranger' ? '#0f172a' : '#141a24'; g.fillRect(-4, -3, 7, 10);
      g.fillStyle = u.unitId === 'ranger' ? '#67e8f9' : tc.dark; g.fillRect(-8, -2, 5, 7);
      g.fillStyle = tc.main; g.beginPath(); g.moveTo(-5, -4); g.lineTo(4, -4); g.lineTo(-2, -12); g.closePath(); g.fill();
      g.fillStyle = '#fde047'; g.fillRect(1, -6, 3, 2);
      g.strokeStyle = u.unitId === 'ranger' ? '#67e8f9' : '#b45309'; g.lineWidth = 2;
      g.beginPath(); g.arc(4, -1, 6, -Math.PI * 0.45, Math.PI * 0.45); g.stroke();
      g.fillStyle = '#67e8f9'; g.fillRect(2, -2, 9, 2);
    } else if (u.unitId === 'knight' || u.unitId === 'paladin') {
      g.fillStyle = u.unitId === 'paladin' ? '#f5c451' : '#475569'; g.fillRect(-7, -5, 14, 13);
      g.fillStyle = u.unitId === 'paladin' ? '#fef08a' : '#94a3b8'; g.fillRect(-6, -12, 11, 7);
      g.fillStyle = tc.main; g.fillRect(-4, -16, 6, 4);
      g.fillStyle = '#e2e8f0'; g.fillRect(2, -3, 7, 9); g.fillStyle = tc.main; g.fillRect(4, -2, 3, 7);
      g.fillStyle = '#f8fafc'; g.fillRect(-8, -14, 3, 11);
    } else if (u.unitId === 'assassin') {
      g.fillStyle = '#0f172a'; g.fillRect(-6, -3, 12, 9); g.fillStyle = tc.main; g.fillRect(-9, -4, 5, 4);
      g.fillStyle = '#1e293b'; g.fillRect(-3, -9, 7, 6);
      g.fillStyle = '#67e8f9'; g.fillRect(1, -7, 2, 1); g.fillRect(3, -6, 2, 1); g.fillRect(1, -5, 2, 1);
      g.fillStyle = '#c084fc'; g.fillRect(5, -3, 7, 2); g.fillRect(-10, 1, 6, 2);
    } else if (u.unitId === 'catapult') {
      g.fillStyle = '#5c4033'; g.fillRect(-10, 0, 20, 7);
      g.fillStyle = '#334155'; g.fillRect(-8, 6, 5, 5); g.fillRect(3, 6, 5, 5);
      g.strokeStyle = '#92400e'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-4, 2); g.lineTo(5, -9); g.stroke();
      g.fillStyle = tc.glow; g.fillRect(3, -12, 6, 6);
    } else if (u.unitId === 'colossus' || u.unitId === 'eclipse') {
      const dark = u.unitId === 'eclipse';
      g.fillStyle = dark ? '#1e1b2e' : '#334155'; g.fillRect(-12, -12, 24, 24);
      g.fillStyle = dark ? '#f5c451' : '#475569'; g.fillRect(-15, -10, 6, 9); g.fillRect(9, -10, 6, 9);
      g.fillStyle = dark ? '#312e81' : '#64748b'; g.fillRect(-6, -18, 12, 8);
      g.fillStyle = dark ? '#c084fc' : tc.glow; g.fillRect(-3, -4, 6, 6);
      g.fillStyle = '#94a3b8'; g.fillRect(12, -14, 4, 22); g.fillStyle = dark ? '#f5c451' : tc.main; g.fillRect(8, -18, 11, 7);
    } else if (u.unitId === 'wyvern') {
      const flap = u.slowTimer > 0 ? 0 : Math.sin(u.walkPhase * 1.4) * 5;
      g.fillStyle = tc.dark;
      g.beginPath(); g.moveTo(-4,-2); g.lineTo(-16,-10+flap); g.lineTo(-10,4); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(4,-2); g.lineTo(15,-10+flap); g.lineTo(10,4); g.closePath(); g.fill();
      g.fillStyle = tc.main; g.fillRect(-5, -8, 10, 14);
      g.fillStyle = '#1e293b'; g.fillRect(-4, -14, 9, 7); g.fillStyle = '#fb923c'; g.fillRect(4, -11, 4, 3);
    } else if (u.unitId === 'airship') {
      const hover = u.slowTimer > 0 ? 0 : Math.sin(u.walkPhase * 0.9) * 2.5;
      g.scale(1.85, 1.85);
      g.translate(0, -14 + hover);
      g.fillStyle = tc.dark; g.fillRect(-16, -10, 5, 8);
      g.fillStyle = '#cbd5e1'; g.beginPath(); g.ellipse(0, -7, 15, 9, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = tc.main; g.fillRect(-11, -9, 22, 4);
      g.fillStyle = '#78350f'; g.fillRect(-7, 2, 14, 6);
      g.fillStyle = '#f5c451'; g.fillRect(5, 3, 5, 3);
      g.fillStyle = '#94a3b8'; g.fillRect(-11, 2, 3, 6);
    } else if (u.unitId === 'blacksmith') {
      g.fillStyle = '#334155'; g.fillRect(-5, -3, 10, 10);
      g.fillStyle = '#92400e'; g.fillRect(-4, -1, 8, 8);
      g.fillStyle = '#f1c27d'; g.fillRect(-3, -9, 6, 6);
      g.fillStyle = tc.main; g.fillRect(-4, -10, 8, 3);
      g.fillStyle = '#cbd5e1'; g.fillRect(5, -10, 3, 10);
      g.fillStyle = '#fb923c'; g.fillRect(4, -13, 6, 4);
    } else if (u.unitId === 'farmer') {
      g.fillStyle = '#3f6212'; g.fillRect(-4, -2, 8, 9);
      g.fillStyle = '#f1c27d'; g.fillRect(-3, -7, 6, 5);
      g.fillStyle = '#eab308'; g.fillRect(-7, -9, 14, 3); g.fillRect(-4, -12, 8, 3);
      g.strokeStyle = '#92400e'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(4, 4); g.lineTo(8, -9); g.stroke();
      g.fillStyle = '#cbd5e1'; g.fillRect(7, -11, 3, 3);
    } else if (u.unitId === 'miner') {
      g.fillStyle = '#475569'; g.fillRect(-4, -2, 8, 9);
      g.fillStyle = '#f1c27d'; g.fillRect(-3, -7, 6, 5);
      g.fillStyle = '#94a3b8'; g.fillRect(-5, -10, 10, 4);
      g.fillStyle = '#fde047'; g.fillRect(2, -9, 3, 2);
      g.strokeStyle = '#92400e'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(4, 4); g.lineTo(8, -9); g.stroke();
      g.fillStyle = '#cbd5e1'; g.fillRect(5, -11, 6, 2);
    } else if (u.unitId === 'deer') {
      g.fillStyle = '#b45309'; g.fillRect(-7, -3, 13, 7);
      g.fillStyle = '#92400e'; g.fillRect(4, -9, 5, 7);
      g.fillStyle = '#78350f'; g.fillRect(-6, 4, 2, 5); g.fillRect(3, 4, 2, 5);
      g.fillStyle = '#fde68a'; g.fillRect(4, -13, 2, 4); g.fillRect(7, -12, 2, 3);
    } else if (u.unitId === 'bear') {
      g.fillStyle = '#451a03'; g.fillRect(-10, -7, 20, 14);
      g.fillStyle = '#78350f'; g.fillRect(6, -9, 8, 8);
      g.fillStyle = '#f8fafc'; g.fillRect(10, -6, 2, 2);
      g.fillStyle = '#290f02'; g.fillRect(-8, 6, 5, 4); g.fillRect(3, 6, 5, 4);
    } else if (u.unitId === 'dryad') {
      g.fillStyle = '#15803d'; g.fillRect(-4, -4, 8, 12);
      g.fillStyle = '#4ade80'; g.fillRect(-3, -10, 6, 6);
      g.fillStyle = '#f472b6'; g.fillRect(-5, -13, 10, 4);
      g.fillStyle = '#78350f'; g.fillRect(5, -12, 2, 16);
      g.fillStyle = '#67e8f9'; g.fillRect(4, -14, 4, 4);
    } else {
      const s = Math.max(1, (def.sz || 22) / 22);
      g.scale(s, s);
      g.fillStyle = '#1e293b'; g.fillRect(-5, -4, 10, 11);
      g.fillStyle = tc.main; g.fillRect(-4, -3, 8, 7);
      g.fillStyle = '#cbd5e1'; g.fillRect(-4, -10, 8, 6);
      g.fillStyle = tc.glow; g.fillRect(1, -8, 3, 2);
      if (def.flying) { g.fillStyle = tc.dark; g.fillRect(-10, -8, 6, 4); g.fillRect(4, -8, 6, 4); }
    }
    g.restore();
    drawUnitOverlays(g, u, def, ix, iy, bob);
    g.imageSmoothingEnabled = prevS;
  }

  function paintCardArt(cEl, c) {
    const g = cEl.getContext('2d'), W = cEl.width, H = cEl.height;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    const sky = { econ:'#1c3329', barracks:'#162c3d', support:'#173330', unit:'#142b3b', titan:'#29183d', spell:'#3b1822' }[c.bType] || '#1a2836';
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = '#2d5242'; g.fillRect(0, H - 16, W, 16);
    g.fillStyle = c.rare ? '#f5c451' : '#f9a8d4';
    g.fillRect(14, 10, 2, 2); g.fillRect(W - 20, 15, 2, 2);

    const key = c.sprite || (c.kind === 'building' ? c.id : (c.kind === 'unit' ? c.unit : c.id));
    if (hasImg(key)) {
      const im = IMG[key], s = Math.min((W - 14) / im.naturalWidth, (H - 8) / im.naturalHeight);
      const w = im.naturalWidth * s, h = im.naturalHeight * s;
      if (c.kind === 'unit') {
        g.imageSmoothingEnabled = false;
        g.drawImage(im, Math.round((W - w) / 2), Math.round(H - h - 4), Math.round(w), Math.round(h));
      } else {
        drawImgResampled(g, im, (W - w) / 2, H - h - 4, w, h, key, 1);
      }
      return;
    }

    if (c.kind === 'building') {
      const tc = teamCols(LOCAL_OWNER), h = ['watchtower','spire','monolith','clockwork'].includes(c.id) || c.range ? 30 : 22;
      if (c.id === 'airship_yard') {
        g.fillStyle = '#5e4028'; g.fillRect(W/2 - 20, H - 30, 40, 16);
        g.fillStyle = '#cbd5e1'; g.beginPath(); g.ellipse(W/2 + 2, 26, 18, 9, 0, 0, Math.PI*2); g.fill();
        g.fillStyle = tc.main; g.fillRect(W/2 - 12, 24, 28, 4);
      } else if (c.id === 'quarry') {
        g.fillStyle = '#475569'; g.fillRect(W/2 - 18, H - 32, 36, 18);
        g.fillStyle = '#94a3b8'; g.fillRect(W/2 - 14, H - 38, 16, 12);
        g.fillStyle = '#cbd5e1'; g.fillRect(W/2 + 2, H - 28, 12, 10);
      } else {
        g.fillStyle = c.id === 'monolith' ? '#5b21b6' : '#36485e'; g.fillRect(W/2 - 18, H - 14 - h, 36, h);
        g.fillStyle = '#5b7594'; g.fillRect(W/2 - 15, H - 16 - h, 30, 7);
        g.fillStyle = c.rare ? '#f5c451' : tc.glow; g.fillRect(W/2 - 5, H - 10 - h, 10, 8);
      }
    } else if (c.kind === 'unit') {
      const cnt = Math.min(3, c.count || 1);
      for (let i = 0; i < cnt; i++) {
        drawUnit(
          g,
          { owner:LOCAL_OWNER, unitId:c.unit, facing:1, walkPhase:0 },
          { r:9, sz: c.unit === 'airship' ? 42 : (c.titan ? 48 : 34), ap:true, sprite: c.sprite },
          W/2 + (i - (cnt-1)/2)*28,
          c.unit === 'airship' ? H - 14 : H - 18
        );
      }
    } else {
      g.fillStyle = c.id === 'pot_of_greed' || c.spellEffect === 'draw' ? '#22c55e' : (c.id === 'frost_nova' || c.freeze ? '#67e8f9' : (c.id === 'chronomancer' || c.spellEffect === 'chrono' ? '#c4b5fd' : (c.id === 'barrage' || c.spellEffect === 'damage' ? '#fb7185' : (c.id === 'banner' || c.spellEffect === 'buff' ? '#f5c451' : '#4ade80'))));
      g.fillRect(W / 2 - 12, 18, 24, 24);
    }
  }

  return { ISO_W, ISO_H, ELEV_PX, setGrid, getWorldSize, setLocalOwner, registerSprites, gridToIso, isoToGrid, buildProps, drawProp, buildTerrain, drawTerrain, drawRimTile, drawIsoPoly, drawIsoEllipse, drawMapTower, drawChest, drawBuilding, drawUnit, paintCardArt };
})();