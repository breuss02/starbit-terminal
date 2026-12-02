/* Pet yard: the pets earned by finishing plans, living on one island in an
   overlay over the panel. The island has the roadmap's biomes (meadow,
   forest, autumn grove, desert, snowfield) blending into each other, a
   beach all round, lakes and the open ocean. An area is blocked off (greyed,
   taped off, its landmark only a blueprint) until its first resident
   arrives. Pets wander their own area; click one for a hop and a heart,
   drag it about, name and rename it. Scroll to zoom, drag the ground to pan.
   A new pet arrives as an egg that hatches in front of you. Same pixel art
   as the roadmap (roadmap-art.js); plain JS, CSP-safe, no assets. */
(function () {
  const Art = window.StarbitRoadmapArt;
  const { SPR, ANIMALS, hash, blit, mix } = Art;

  /* ---- the island ------------------------------------------------------- */

  const W = 560; // art px
  const H = 392;
  const SEED = 11;
  // area ids in the region mask
  const AREAS = ['ocean', 'coast', 'meadow', 'forest', 'autumn', 'desert', 'snow', 'lake'];
  const AREA = {};
  AREAS.forEach((a, i) => (AREA[a] = i));
  const LAND = ['meadow', 'forest', 'autumn', 'desert', 'snow'];
  const NAME = {
    meadow: 'meadow', forest: 'forest', autumn: 'autumn grove', coast: 'beach', desert: 'desert',
    snow: 'snowfield', lake: 'lakes', ocean: 'ocean'
  };
  // where each land biome sits (its landmark stands there)
  const CENTRES = {
    snow: [0.5, 0.2], forest: [0.24, 0.46], autumn: [0.75, 0.33], desert: [0.7, 0.72], meadow: [0.43, 0.62]
  };
  const LAKES = [
    [0.31, 0.6, 17],
    [0.58, 0.42, 14],
    [0.83, 0.52, 10]
  ];

  const NAMES = [
    'Pip', 'Mochi', 'Biscuit', 'Pebble', 'Juniper', 'Sprout', 'Nori', 'Clover', 'Ziggy', 'Maple', 'Tofu', 'Bean',
    'Waffles', 'Pixel', 'Comet', 'Dumpling', 'Sunny', 'Marble', 'Basil', 'Noodle', 'Fig', 'Button', 'Ember', 'Echo'
  ];
  const TICK_MS = 50; // ~20 fps, a handheld's pace
  const reduceMotion = () =>
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const CONE = ['..k..', '.kOk.', '.kWk.', 'kOOOk', 'kkkkk'];
  const HEART = ['.k.k.', 'kRkRk', 'kRRRk', '.kRk.', '..k..'];
  const BOAT = ['....k....', '....kW...', '....kWW..', '....kWWW.', '....k....', 'kkkkkkkkk', '.kBBBBBk.', '..kkkkk..'];

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function article(word) {
    return /^[aeiou]/i.test(word) ? 'an' : 'a';
  }

  function speciesName(pet) {
    const r = pet.rarity === 'common' ? '' : Art.RARITY[pet.rarity].label + ' ';
    return r + pet.species;
  }

  function wet(area) {
    return area === 'lake' || area === 'ocean';
  }

  // smooth value noise, a few octaves
  function noise(x, y, seed) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const s = (t) => t * t * (3 - 2 * t);
    const su = s(x - xi);
    const sv = s(y - yi);
    const a = hash(xi, yi, seed);
    const b = hash(xi + 1, yi, seed);
    const c = hash(xi, yi + 1, seed);
    const d = hash(xi + 1, yi + 1, seed);
    return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
  }
  function fbm(x, y, seed) {
    return noise(x, y, seed) * 0.55 + noise(x * 2, y * 2, seed + 1) * 0.3 + noise(x * 4, y * 4, seed + 2) * 0.15;
  }

  /** The island's shape and areas (theme independent; built once). */
  let world = null;
  function buildWorld() {
    if (world) return world;
    const reg = new Uint8Array(W * H);
    const shore = new Uint8Array(W * H); // 1 = water next to land, or land next to water
    const deep = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const dx = (x - W / 2) / (W * 0.44);
        const dy = (y - H / 2) / (H * 0.42);
        const e = 1 - Math.hypot(dx, dy) + (fbm(x / 52, y / 52, SEED) - 0.5) * 0.55;
        const i = y * W + x;
        if (e <= 0.2) {
          reg[i] = AREA.ocean;
          if (e < 0.06) deep[i] = 1;
          continue;
        }
        if (e <= 0.285) {
          reg[i] = AREA.coast;
          continue;
        }
        // the nearest biome centre, measured through a wobble (big noise) and
        // a speckle (per pixel), so neighbours blend along a ragged seam
        let best = 'meadow';
        let bd = Infinity;
        LAND.forEach((b, bi) => {
          const [cx, cy] = CENTRES[b];
          const d =
            Math.hypot(x - cx * W, (y - cy * H) * 1.15) +
            (fbm(x / 40, y / 40, SEED + 7 + bi * 5) - 0.5) * 70 +
            (hash(x, y, 99) - 0.5) * 7;
          if (d < bd) {
            bd = d;
            best = b;
          }
        });
        reg[i] = AREA[best];
      }
    }
    // lakes: ragged ovals on dry land
    const lakes = [];
    LAKES.forEach(([fx, fy, r], li) => {
      const cx = fx * W;
      const cy = fy * H;
      let n = 0;
      for (let y = Math.floor(cy - r * 1.6); y < cy + r * 1.6; y++) {
        for (let x = Math.floor(cx - r * 2); x < cx + r * 2; x++) {
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          const i = y * W + x;
          if (reg[i] < AREA.meadow || reg[i] === AREA.lake) continue;
          const d = Math.hypot(x - cx, (y - cy) * 1.3) + (noise(x / 5, y / 5, SEED + 40 + li) - 0.5) * 7;
          if (d < r) {
            reg[i] = AREA.lake;
            n++;
          }
        }
      }
      if (n) lakes.push({ x: Math.round(cx), y: Math.round(cy), r });
    });
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const w = wet(AREAS[reg[i]]);
        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + ox;
          const ny = y + oy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          if (wet(AREAS[reg[ny * W + nx]]) !== w) shore[i] = 1;
        }
      }
    }
    // anchors: where each area's landmark and name board go
    const find = (area, fx, fy) => {
      let best = null;
      let bd = Infinity;
      const tx = fx * W;
      const ty = fy * H;
      for (let y = 6; y < H - 6; y += 2) {
        for (let x = 6; x < W - 6; x += 2) {
          if (reg[y * W + x] !== AREA[area]) continue;
          const d = Math.hypot(x - tx, y - ty);
          if (d < bd) {
            bd = d;
            best = { x, y };
          }
        }
      }
      return best || { x: Math.round(tx), y: Math.round(ty) };
    };
    const anchors = {};
    for (const b of LAND) anchors[b] = find(b, CENTRES[b][0], CENTRES[b][1]);
    // the beach's lighthouse: the southernmost sand on the left half, with land behind it
    let beach = null;
    for (let y = H - 2; y > 16 && !beach; y--) {
      for (let x = Math.floor(W * 0.28); x < W * 0.42; x++) {
        if (reg[y * W + x] === AREA.coast && reg[(y - 14) * W + x] !== AREA.ocean) {
          beach = { x, y };
          break;
        }
      }
    }
    anchors.coast = beach || find('coast', 0.35, 0.9);
    anchors.lake = lakes.length ? { x: lakes[0].x, y: lakes[0].y + 2 } : find('lake', 0.31, 0.6);
    anchors.ocean = find('ocean', 0.1, 0.86);
    world = { reg, shore, deep, lakes, anchors };
    return world;
  }

  /** Draw one frame of a pet (with its rarity effects) at x, y. */
  function drawPet(g, pet, frame, x, y, left, t, P) {
    const A = ANIMALS[pet.species] || ANIMALS.rabbit;
    const rows = A.frames[Math.min(frame, A.frames.length - 1)];
    const colors = Art.petColors(pet, P);
    const flip = left && !A.sideways;
    if (pet.rarity === 'glow' || pet.rarity === 'golden') {
      // a soft halo, breathing slowly
      const a = pet.rarity === 'glow' ? 0.35 + 0.25 * Math.sin(t / 420) : 0.22 + 0.12 * Math.sin(t / 300);
      g.save();
      g.globalAlpha = Math.max(0, a) * (g.globalAlpha || 1);
      g.fillStyle = pet.rarity === 'glow' ? Art.petGlow(pet) : '#ffe27a';
      const src = flip ? Art.mirror(rows) : rows;
      for (let j = 0; j < src.length; j++) {
        for (let i = 0; i < src[j].length; i++) {
          if (src[j][i] === '.') continue;
          g.fillRect(x + i - 1, y + j - 1, 3, 3);
        }
      }
      g.restore();
    }
    blit(g, rows, x, y, colors, flip);
    if (pet.rarity === 'shiny' || pet.rarity === 'golden') {
      // a sparkle now and then
      const w = rows[0].length;
      const period = pet.rarity === 'golden' ? 900 : 1500;
      const k = Math.floor(t / period);
      const u = (t % period) / period;
      if (u < 0.35) {
        const sx = x + Math.floor(hash(k, 1, (pet.hue * 1000) | 0) * (w + 2)) - 1;
        const sy = y + Math.floor(hash(k, 2, (pet.hue * 1000) | 0) * rows.length) - 2;
        g.fillStyle = pet.rarity === 'golden' ? '#fff1b0' : '#ffffff';
        g.fillRect(sx, sy, 1, 1);
        if (u > 0.1 && u < 0.25) {
          g.fillRect(sx - 1, sy, 3, 1);
          g.fillRect(sx, sy - 1, 1, 3);
        }
      }
    }
  }

  /** An egg in the rarity's colour (spots), for hatching and the roadmap. */
  function drawEgg(g, pet, x, y, cracked, P) {
    const spot = Art.RARITY[pet.rarity] ? Art.RARITY[pet.rarity].color : '#9aa1ad';
    blit(g, cracked ? SPR.eggCrack : SPR.egg, x, y, { k: P.k, W: P.night ? '#d8dce6' : '#fbf6ea', s: spot });
  }

  function hexRgb(c) {
    const n = parseInt(c.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /* ---- the overlay ------------------------------------------------------- */

  function mount(host, opts) {
    opts = opts || {};
    let theme = opts.theme === 'dark' ? 'dark' : 'light';
    let pets = [];
    let isOpen = false;
    let scene = null; // the island at 1 art px (ground, scenery, locks)
    let fx = { spinners: [], glints: [], boat: null, beam: null }; // things that move
    const frameCv = document.createElement('canvas'); // scene + pets at 1 art px, then scaled up
    frameCv.width = W;
    frameCv.height = H;
    const fg = frameCv.getContext('2d');
    const view = { z: 2, x: 0, y: 0 }; // css px per art px; the art point at the top-left
    let anim = null; // a smooth move of the view
    let fitted = true; // the view follows "fit" until the user zooms or pans
    const live = new Map(); // pet id → its wanderer state
    let selected = null;
    let hovered = null;
    let raf = 0;
    let last = 0;
    let lastSim = 0;
    let hatchQ = [];
    let hatch = null; // { pet, t0, newArea, shown }
    let lastFocus = null;
    let labelEls = [];

    const wrap = el('div', 'yard');
    wrap.hidden = true;
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', 'Pet yard');
    const panel = el('div', 'yard-panel');
    const head = el('header', 'yard-head');
    head.appendChild(el('span', 'rail-star', '✦'));
    head.appendChild(el('span', 'yard-title', 'pet yard'));
    const sub = el('span', 'yard-sub', '');
    head.appendChild(sub);
    head.appendChild(el('span', 'spacer'));
    const zoomOut = el('button', 'key yard-zoom', '−');
    zoomOut.title = 'Zoom out (−)';
    zoomOut.setAttribute('aria-label', 'Zoom out');
    const zoomIn = el('button', 'key yard-zoom', '+');
    zoomIn.title = 'Zoom in (+)';
    zoomIn.setAttribute('aria-label', 'Zoom in');
    const zoomFit = el('button', 'key yard-zoom yard-fit', 'fit');
    zoomFit.title = 'Show the whole island (0)';
    head.appendChild(zoomOut);
    head.appendChild(zoomIn);
    head.appendChild(zoomFit);
    const closeBtn = el('button', 'key yard-close', '✕');
    closeBtn.title = 'Close the yard (Esc)';
    closeBtn.setAttribute('aria-label', 'Close the pet yard');
    head.appendChild(closeBtn);
    panel.appendChild(head);

    const map = el('div', 'yard-map');
    const canvas = el('canvas', 'yard-canvas');
    const labels = el('div', 'yard-labels');
    const tag = el('div', 'yard-tag');
    tag.hidden = true;
    map.appendChild(canvas);
    map.appendChild(labels);
    map.appendChild(tag);
    panel.appendChild(map);

    const card = el('div', 'yard-card');
    panel.appendChild(card);
    wrap.appendChild(panel);

    // the hatching: a box over the yard
    const hatchEl = el('div', 'yard-hatch');
    hatchEl.hidden = true;
    const hatchBox = el('div', 'hatch-box');
    const hatchTitle = el('div', 'hatch-title', 'Journey complete!');
    const hatchPlan = el('div', 'hatch-plan', '');
    const hatchCanvas = el('canvas', 'hatch-canvas');
    const hatchText = el('div', 'hatch-text', '');
    const hatchForm = el('form', 'hatch-form');
    const hatchInput = el('input', 'hatch-input');
    hatchInput.type = 'text';
    hatchInput.maxLength = 24;
    hatchInput.spellcheck = false;
    hatchInput.setAttribute('aria-label', 'Name your new pet');
    const hatchOk = el('button', 'key hatch-ok', 'welcome home');
    hatchOk.type = 'submit';
    hatchForm.appendChild(hatchInput);
    hatchForm.appendChild(hatchOk);
    const hatchLater = el('button', 'hatch-later', 'name it later');
    hatchLater.type = 'button';
    hatchBox.appendChild(hatchTitle);
    hatchBox.appendChild(hatchPlan);
    hatchBox.appendChild(hatchCanvas);
    hatchBox.appendChild(hatchText);
    hatchBox.appendChild(hatchForm);
    hatchBox.appendChild(hatchLater);
    hatchEl.appendChild(hatchBox);
    wrap.appendChild(hatchEl);
    host.appendChild(wrap);

    const g = canvas.getContext('2d');
    const hg = hatchCanvas.getContext('2d');
    const HW = 40;
    const HH = 30;
    hatchCanvas.width = HW;
    hatchCanvas.height = HH;

    closeBtn.addEventListener('click', () => close());
    zoomIn.addEventListener('click', () => zoomBy(1.5));
    zoomOut.addEventListener('click', () => zoomBy(1 / 1.5));
    zoomFit.addEventListener('click', () => fit(true));
    wrap.addEventListener('mousedown', (e) => {
      if (e.target === wrap) close();
    });
    wrap.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (hatch) laterHatch();
        else close();
        return;
      }
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === '+' || e.key === '=') zoomBy(1.5);
      else if (e.key === '-' || e.key === '_') zoomBy(1 / 1.5);
      else if (e.key === '0') fit(true);
    });

    /* -- areas -- */

    // unnamed pets are still eggs: they move in once they have hatched and been named
    function residents() {
      return pets.filter((p) => p.named);
    }

    function unlocked() {
      return new Set(residents().map((p) => p.biome));
    }

    function palFor(area) {
      return Art.palette(wet(area) ? 'coast' : area, theme);
    }

    function drawScene() {
      const Wd = buildWorld();
      const { reg, shore, deep } = Wd;
      const open = unlocked();
      const night = theme === 'dark';
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const s = c.getContext('2d');
      const img = s.createImageData(W, H);
      const d = img.data;
      const sea = palFor('ocean');
      const deepCol = hexRgb(Art.shade(sea, '#3b97cf'));
      const seaCol = hexRgb(sea.water);
      const seaDk = hexRgb(sea.waterDeep);
      const foam = hexRgb(sea.foam);
      const pals = {};
      const P = (a) => pals[a] || (pals[a] = palFor(a));
      const rgb = {};
      const col = (hex) => rgb[hex] || (rgb[hex] = hexRgb(hex));
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          const area = AREAS[reg[i]];
          const r = hash(x, y, 5);
          let cc;
          if (area === 'ocean') {
            cc = shore[i] ? foam : deep[i] ? (r < 0.05 ? seaDk : deepCol) : r < 0.08 ? seaDk : seaCol;
          } else if (area === 'lake') {
            cc = shore[i] ? foam : r < 0.1 ? seaDk : seaCol;
          } else if (shore[i]) {
            // wet sand on the beach, a sandy rim round the lakes
            cc = col(area === 'coast' ? P('coast').tuft : P('coast').ground);
          } else {
            const p = P(area);
            cc = col(r < 0.05 ? p.tuft : r < 0.065 ? p.hi : p.ground);
          }
          d[i * 4] = cc[0];
          d[i * 4 + 1] = cc[1];
          d[i * 4 + 2] = cc[2];
          d[i * 4 + 3] = 255;
        }
      }
      s.putImageData(img, 0, 0);
      // flowers, mushrooms, ripples… on tiles wholly inside one area
      for (let ty = 0; ty < H - 8; ty += 8) {
        for (let tx = 0; tx < W - 8; tx += 8) {
          const a = reg[ty * W + tx];
          if (a < AREA.meadow || a === AREA.lake) continue;
          if (reg[(ty + 7) * W + tx] !== a || reg[ty * W + tx + 7] !== a || reg[(ty + 7) * W + tx + 7] !== a) continue;
          Art.groundTile(s, P(AREAS[a]), tx, ty);
        }
      }

      // landmarks (or their blueprints), houses, scenery
      const taken = [];
      const free = (x, y, w, h) => !taken.some((o) => x < o[0] + o[2] && x + w > o[0] && y < o[1] + o[3] && y + h > o[1]);
      const blueprint = (rows, x, y) => {
        s.fillStyle = night ? 'rgba(120, 150, 210, 0.22)' : 'rgba(91, 143, 214, 0.22)';
        s.fillRect(x - 2, y - 2, rows[0].length + 4, rows.length + 4);
        s.fillStyle = night ? '#7f9cd0' : '#5b8fd6';
        rows.forEach((row, j) => {
          for (let i = 0; i < row.length; i++) if (row[i] === 'k' && (i + j) % 2 === 0) s.fillRect(x + i, y + j, 1, 1);
        });
      };
      fx = { spinners: [], glints: [], boat: null, beam: null };
      for (const area of LAND.concat(['coast'])) {
        const a = Wd.anchors[area];
        const p = P(area);
        const B = Art.BIOMES[area];
        const mark = Art.landmark(B.landmark, p, night);
        const w = mark.rows[0].length;
        const h = mark.rows.length;
        const x = a.x - Math.floor(w / 2);
        const y = a.y - h + 1;
        taken.push([x - 3, y - 14, w + 6, h + 18]);
        if (open.has(area)) {
          s.fillStyle = p.shadow;
          s.fillRect(x + 1, a.y + 1, w - 2, 1);
          blit(s, mark.rows, x, y, mark.colors);
          if (mark.blades) fx.spinners.push({ x: x + mark.blades.x, y: y + mark.blades.y, len: mark.blades.len, P: p });
          if (mark.beam && night) fx.beam = { x: x + mark.beam.x, y: y + mark.beam.y };
          // a little house for the residents beside it
          if (area !== 'coast') {
            const kind = B.houses.filter((k) => k !== 'windmill')[0];
            const hs = Art.house(kind, p, hash(a.x, a.y, 3), true);
            const hx = a.x + Math.floor(w / 2) + 4;
            const hy = a.y - 12;
            if (hx + 16 < W && reg[(hy + 12) * W + hx + 8] === AREA[area]) {
              s.fillStyle = p.shadow;
              s.fillRect(hx + 1, hy + 13, 15, 1);
              blit(s, hs.rows, hx, hy, hs.colors);
              taken.push([hx - 2, hy - 2, 20, 17]);
            }
          }
        } else {
          blueprint(mark.rows, x, y);
          const o = night ? mix('#f7941d', '#1b2440', 0.3) : '#f7941d';
          const wh = night ? '#c8ccd8' : '#ffffff';
          blit(s, CONE, x - 7, a.y - 4, { k: p.k, O: o, W: wh });
          blit(s, CONE, x + w + 2, a.y - 4, { k: p.k, O: o, W: wh });
        }
      }
      // a jetty into the first lake
      if (Wd.lakes.length) {
        const lk = Wd.lakes[0];
        const p = P('meadow');
        const wood = Art.shade(p, '#b07a4a');
        const dark = Art.shade(p, '#8a5a34');
        const len = lk.r + 2;
        for (let i = 0; i < len; i++) {
          const x = lk.x - lk.r - 4 + i;
          s.fillStyle = p.k;
          s.fillRect(x, lk.y - 3, 1, 5);
          s.fillStyle = i % 3 ? wood : dark;
          s.fillRect(x, lk.y - 2, 1, 3);
        }
        taken.push([lk.x - lk.r - 6, lk.y - 5, len + 4, 9]);
      }
      // scenery: the biome's own trees and rocks on a jittered grid
      for (let gy = 4; gy < H - 4; gy += 10) {
        for (let gx = 2; gx < W - 2; gx += 12) {
          const bx = gx + Math.floor(hash(gx, gy, 31) * 8);
          const by = gy + Math.floor(hash(gx, gy, 32) * 6);
          if (bx >= W || by >= H) continue;
          const area = AREAS[reg[by * W + bx]];
          if (wet(area)) continue;
          const deco = Art.BIOMES[area].decor.filter((k) => k[0] !== 'water');
          let rr = hash(gx, gy, 33) * (area === 'coast' ? 1.9 : 1.75);
          let kind = null;
          for (const [k, wgt] of deco) {
            if (rr < wgt) {
              kind = k;
              break;
            }
            rr -= wgt;
          }
          if (!kind) continue;
          const dd = Art.decor(kind, P(area), hash(gx, gy, 34));
          const w = dd.rows[0].length;
          const h = dd.rows.length;
          const x = bx - Math.floor(w / 2);
          const y = by - h + 1;
          if (x < 1 || y < 1 || x + w >= W - 1) continue;
          // its foot must stand on its own ground (not in a lake, not across a seam)
          const okFoot = [x + 1, x + Math.floor(w / 2), x + w - 2].every((fxp) => {
            const i2 = by * W + fxp;
            const a2 = AREAS[reg[i2]];
            return (a2 === area || (area === 'coast' && !wet(a2))) && !shore[i2];
          });
          if (!okFoot || !free(x, y, w, h)) continue;
          blit(s, dd.rows, x, y, dd.colors);
          taken.push([x + 1, y + 1, w - 2, h - 2]);
        }
      }

      // blocked-off areas: greyed and hatched, taped off where they meet open ground
      const im2 = s.getImageData(0, 0, W, H);
      const e = im2.data;
      const grey = night ? [70, 74, 86] : [176, 170, 158];
      const greyWater = night ? [52, 64, 84] : [128, 150, 168];
      const tapeO = hexRgb(night ? mix('#f7941d', '#1b2440', 0.25) : '#f7941d');
      const tapeW = hexRgb(night ? '#c8ccd8' : '#ffffff');
      const rope = hexRgb(night ? '#9a8a68' : '#e8d5a8');
      const buoy = hexRgb(night ? '#b04a44' : '#e0655c');
      const openAt = (i) => open.has(AREAS[reg[i]]);
      const nearOpen = (x, y, rad) => {
        for (let oy = -rad; oy <= rad; oy++) {
          for (let ox = -rad; ox <= rad; ox++) {
            if (Math.abs(ox) + Math.abs(oy) > rad) continue;
            const nx = x + ox;
            const ny = y + oy;
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            if (openAt(ny * W + nx)) return true;
          }
        }
        return false;
      };
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          if (openAt(i)) continue;
          const water = wet(AREAS[reg[i]]);
          const o = i * 4;
          let out;
          if (open.size && nearOpen(x, y, water ? 1 : 2)) {
            if (water) out = (x + y) % 7 === 0 ? buoy : rope;
            else out = Math.floor((x + y) / 3) % 2 ? tapeO : tapeW;
          } else {
            const gc = water ? greyWater : grey;
            // hatched, but not the open sea (its edge runs off the map)
            const hatchLine = (x + y) % 6 === 0 && AREAS[reg[i]] !== 'ocean';
            const k = hatchLine ? 0.72 : 0.62;
            out = [0, 1, 2].map((ch) => Math.round((e[o + ch] * (1 - k) + gc[ch] * k) * (hatchLine ? 0.9 : 1)));
          }
          e[o] = out[0];
          e[o + 1] = out[1];
          e[o + 2] = out[2];
        }
      }
      s.putImageData(im2, 0, 0);

      // glints on open water, and a boat once the ocean is open
      for (let y = 3; y < H - 3; y += 11) {
        for (let x = 3; x < W - 3; x += 15) {
          const jx = x + Math.floor(hash(x, y, 71) * 9);
          const i = y * W + jx;
          const area = AREAS[reg[i]];
          if (wet(area) && open.has(area) && !shore[i]) fx.glints.push({ x: jx, y });
        }
      }
      if (open.has('ocean')) fx.boat = { y: Math.round(H * 0.06) };
      // the sea beyond the map's edge matches its edge (grey while the ocean is closed)
      const ep = s.getImageData(0, 0, 1, 1).data;
      fx.edge = 'rgb(' + ep[0] + ',' + ep[1] + ',' + ep[2] + ')';
      return c;
    }

    /* -- the residents -- */

    // can this pet stand (swim, fly) at x, y? its feet must be in its own area
    function foot(a, x, y) {
      const area = AREA[a.pet.biome];
      const reg = buildWorld().reg;
      const xs = flies(a) ? [x + (a.w >> 1)] : [x + 1, x + (a.w >> 1), x + a.w - 2];
      const fy = Math.round(a.swim ? y + a.h - 2 : y + a.h - 1);
      for (const fxp of xs) {
        const px = Math.round(fxp);
        if (px < 0 || fy < 0 || px >= W || fy >= H) return false;
        if (reg[fy * W + px] !== area) return false;
      }
      return true;
    }

    function flies(a) {
      return a.A.kind === 'flyer' || a.A.kind === 'glider';
    }

    function sync() {
      const shown = residents();
      const ids = new Set(shown.map((p) => p.id));
      for (const id of Array.from(live.keys())) if (!ids.has(id)) live.delete(id);
      if (selected && !live.has(selected.pet.id)) selected = null;
      for (const pet of shown) {
        const A = ANIMALS[pet.species] || ANIMALS.rabbit;
        let a = live.get(pet.id);
        if (!a) {
          a = {
            pet, A, w: A.frames[0][0].length, h: A.frames[0].length, x: 0, y: 0, tx: 0, ty: 0,
            wait: 300 + Math.random() * 2500, left: Math.random() < 0.5, moved: 0, jump: 0, dive: 0, hearts: [],
            swim: A.kind === 'swimmer'
          };
          place(a);
          live.set(pet.id, a);
        }
        a.pet = pet;
      }
    }

    // somewhere in its own area, near its landmark if it can
    function place(a) {
      const home = buildWorld().anchors[a.pet.biome] || { x: W / 2, y: H / 2 };
      for (let tries = 0; tries < 800; tries++) {
        const r = tries < 200 ? 40 : tries < 400 ? 90 : 240;
        const x = Math.round(home.x + (Math.random() * 2 - 1) * r);
        const y = Math.round(home.y + (Math.random() * 2 - 1) * r * 0.7);
        if (foot(a, x, y)) {
          a.x = a.tx = x;
          a.y = a.ty = y;
          return;
        }
      }
      a.x = a.tx = home.x;
      a.y = a.ty = home.y;
    }

    function simulate(dt) {
      if (reduceMotion()) return;
      for (const a of live.values()) {
        if (a.drag) continue;
        if (a.jump > 0) a.jump = Math.max(0, a.jump - dt);
        if (a.dive > 0) a.dive = Math.max(0, a.dive - dt);
        a.hearts = a.hearts.filter((h) => (h.age += dt) < 1100);
        if (a.wait > 0) {
          a.wait -= dt;
          // koi and dolphins leap now and then
          if (a.A.dive && !a.dive && Math.random() < dt / 9000) a.dive = 900;
          if (a.wait <= 0) {
            const reach = flies(a) ? 50 : a.swim ? 44 : 36;
            let ok = false;
            for (let k = 0; k < 10 && !ok; k++) {
              const tx = Math.round(a.x + (Math.random() * 2 - 1) * reach);
              const ty = Math.round(a.y + (Math.random() * 2 - 1) * reach * 0.6);
              if (foot(a, tx, ty)) {
                a.tx = tx;
                a.ty = ty;
                ok = true;
              }
            }
            if (!ok) a.wait = 600;
          }
          continue;
        }
        const dx = a.tx - a.x;
        const dy = a.ty - a.y;
        const d = Math.hypot(dx, dy);
        const speed = Math.max(5, Math.min(22, flies(a) ? 14 : a.A.kind === 'darter' ? 26 : a.A.speed || 10));
        const step = (speed * dt) / 1000;
        if (d <= step) {
          a.x = a.tx;
          a.y = a.ty;
          a.wait = (flies(a) ? 400 : 1400) + Math.random() * (flies(a) ? 1200 : 4200);
          if (Math.random() < 0.3) a.left = !a.left; // a look around
        } else {
          const nx = a.x + (dx / d) * step;
          const ny = a.y + (dy / d) * step;
          if (!foot(a, nx, ny)) {
            // the edge of its area: stop and think again
            a.tx = a.x;
            a.ty = a.y;
            a.wait = 500 + Math.random() * 1200;
            continue;
          }
          a.x = nx;
          a.y = ny;
          a.moved += step;
          if (Math.abs(dx) > 0.5) a.left = dx < 0;
        }
      }
    }

    function poseOf(a, t) {
      const moving = a.wait <= 0 && !a.drag && !reduceMotion();
      let frame = 0;
      let lift = 0;
      const kind = a.A.kind;
      if (flies(a)) {
        frame = Math.floor(t / (kind === 'glider' ? 260 : 130)) % 2;
        lift = 7 + Math.round(2 * Math.sin(t / 500 + a.pet.hue * 9));
      } else if (a.swim) {
        frame = moving ? Math.floor(t / 260) % 2 : 0;
        lift = Math.round(Math.sin(t / 600 + a.pet.hue * 7) * 0.6);
      } else if (moving) {
        if (kind === 'hopper') {
          const hop = Math.abs(Math.sin((a.moved / 7) * Math.PI));
          lift = Math.round(hop * 3);
          frame = hop > 0.35 ? 1 : 0;
        } else {
          frame = Math.floor(t / (kind === 'darter' ? 70 : a.A.waddle ? 220 : 150)) % 2;
          if (a.A.waddle) lift = frame;
        }
      } else if (a.A.peck && !reduceMotion()) frame = Math.floor(t / 420 + a.pet.hue * 5) % 3 === 0 ? 1 : 0;
      if (a.jump > 0) lift += Math.round(Math.sin((1 - a.jump / 380) * Math.PI) * 5);
      if (a.dive > 0) lift += Math.round(Math.sin((1 - a.dive / 900) * Math.PI) * 9);
      if (a.drag) lift = 4;
      return { frame, lift };
    }

    function drawFrame(t) {
      if (!scene) return;
      const f = fg;
      f.imageSmoothingEnabled = false;
      f.clearRect(0, 0, W, H);
      f.drawImage(scene, 0, 0);
      const sea = palFor('ocean');
      // glints on the water
      fx.glints.forEach((gl, i) => {
        const ph = Math.floor(t / 340 + i * 7) % 16;
        if (ph > 2) return;
        f.fillStyle = sea.foam;
        f.fillRect(gl.x, gl.y, ph === 1 ? 2 : 1, 1);
      });
      // a little boat sailing past
      if (fx.boat) {
        const span = W + 40;
        const bx = Math.round(((t / 1000) * 4) % span) - 20;
        const by = fx.boat.y + Math.round(Math.sin(t / 700));
        const reg = buildWorld().reg;
        const ok = (px) => px < 0 || px >= W || reg[(by + 7) * W + px] === AREA.ocean;
        if (ok(bx) && ok(bx + 8)) {
          blit(f, BOAT, bx, by, { k: sea.k, W: Art.shade(sea, '#fbf6ea'), B: Art.shade(sea, '#e0655c') });
          f.fillStyle = sea.foam;
          f.fillRect(bx - 2, by + 7, 2, 1);
        }
      }
      // windmill sails
      for (const sp of fx.spinners) {
        const a0 = (Math.floor(t / 140) % 12) * (Math.PI / 6);
        for (let k = 0; k < 4; k++) {
          const ang = a0 + (k * Math.PI) / 2;
          const cx = Math.cos(ang);
          const cy = Math.sin(ang);
          f.fillStyle = sp.P.wall;
          for (let i = 3; i <= sp.len; i++) for (const o of [1, 2]) f.fillRect(Math.round(sp.x + cx * i - cy * o), Math.round(sp.y + cy * i + cx * o), 1, 1);
          f.fillStyle = sp.P.k;
          for (let i = 1; i <= sp.len; i++) f.fillRect(Math.round(sp.x + cx * i), Math.round(sp.y + cy * i), 1, 1);
        }
      }
      // the lighthouse sweeps at dusk
      if (fx.beam) {
        const dir = Math.cos((t / 1000) * 1.3);
        f.fillStyle = 'rgba(255, 228, 140, 0.32)';
        for (let i = 2; i < 30; i++) {
          const spread = Math.floor(i / 5);
          f.fillRect(Math.round(fx.beam.x + dir * i), fx.beam.y - spread, 1, spread * 2 + 1);
        }
      }
      // pets, back to front
      const list = Array.from(live.values()).sort((a, b) => a.y + a.h - (b.y + b.h));
      for (const a of list) {
        const P = palFor(a.pet.biome);
        const { frame, lift } = poseOf(a, t);
        const x = Math.round(a.x);
        const y = Math.round(a.y);
        if (a.swim) {
          // ripples instead of a shadow
          f.fillStyle = sea.foam;
          const rw = a.wait <= 0 && !reduceMotion() ? 2 + (Math.floor(t / 300) % 2) : 1;
          f.fillRect(x + 2 - rw, y + a.h - 1, a.w - 4 + rw * 2, 1);
        } else {
          f.fillStyle = P.shadow;
          f.fillRect(x + 1, y + a.h, a.w - 2, 1);
        }
        if (a === selected) {
          f.fillStyle = P.star;
          f.fillRect(x - 1, y + a.h + 1, a.w + 2, 1);
          f.fillRect(x, y + a.h + 2, a.w, 1);
        }
        if (a.pet.species === 'koi' && a.dive === 0 && !a.drag) {
          // koi swim just under the surface
          f.save();
          f.globalAlpha = 0.7;
          drawPet(f, a.pet, frame, x, y - lift, a.left, t, P);
          f.restore();
        } else drawPet(f, a.pet, frame, x, y - lift, a.left, t, P);
        if (a.dive > 0 && (a.dive > 780 || a.dive < 120)) {
          // a splash going in and coming out
          f.fillStyle = sea.foam;
          f.fillRect(x + 1, y + a.h - 2, 1, 1);
          f.fillRect(x + a.w - 2, y + a.h - 2, 1, 1);
          f.fillRect(x + (a.w >> 1), y + a.h - 3, 1, 1);
        }
        for (const h of a.hearts) {
          const hy = y - lift - 7 - Math.round(h.age / 110);
          if (h.age < 900 || Math.floor(h.age / 60) % 2) blit(f, HEART, x + Math.floor(a.w / 2) - 2 + h.dx, hy, { k: P.k, R: '#ef6f8f' });
        }
      }

      // onto the screen at the current zoom (the world beyond the map is open sea)
      const dpr = window.devicePixelRatio || 1;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.imageSmoothingEnabled = false;
      g.fillStyle = fx.edge || Art.shade(sea, '#3b97cf');
      g.fillRect(0, 0, canvas.width, canvas.height);
      const k = view.z * dpr;
      g.drawImage(frameCv, Math.round(-view.x * k), Math.round(-view.y * k), Math.round(W * k), Math.round(H * k));
      placeTag();
    }

    function placeTag() {
      const a = (hovered && live.get(hovered)) || (selected && live.has(selected.pet.id) ? selected : null);
      if (!a) {
        tag.hidden = true;
        return;
      }
      tag.hidden = false;
      const text = a.pet.name || '???';
      if (tag.textContent !== text) tag.textContent = text;
      const lift = poseOf(a, performance.now()).lift;
      tag.style.left = (a.x + a.w / 2 - view.x) * view.z + 'px';
      tag.style.top = (a.y - lift - 3 - view.y) * view.z + 'px';
      tag.style.setProperty('--tag', Art.RARITY[a.pet.rarity].color);
    }

    /* -- the view: zoom and pan -- */

    function fitZ() {
      return Math.min(map.clientWidth / W, map.clientHeight / H) || 1;
    }

    function clampView(v) {
      const vw = map.clientWidth / v.z;
      const vh = map.clientHeight / v.z;
      // keep some island on screen; centre it on an axis where it fits
      v.x = vw >= W ? (W - vw) / 2 : Math.max(-vw * 0.25, Math.min(W - vw * 0.75, v.x));
      v.y = vh >= H ? (H - vh) / 2 : Math.max(-vh * 0.25, Math.min(H - vh * 0.75, v.y));
      return v;
    }

    function setView(v, smooth) {
      v.z = Math.max(fitZ() * 0.9, Math.min(10, v.z));
      clampView(v);
      if (smooth && !reduceMotion()) {
        anim = { from: { z: view.z, x: view.x, y: view.y }, to: v, t0: performance.now(), dur: 420 };
        kick();
      } else {
        anim = null;
        view.z = v.z;
        view.x = v.x;
        view.y = v.y;
        placeLabels();
        if (!raf) drawFrame(performance.now());
      }
    }

    function zoomAt(sx, sy, z, smooth) {
      // keep the art point under (sx, sy) where it is
      const base = anim ? anim.to : view;
      const wx = base.x + sx / base.z;
      const wy = base.y + sy / base.z;
      fitted = false;
      setView({ z, x: wx - sx / z, y: wy - sy / z }, smooth);
    }

    function zoomBy(f) {
      const base = anim ? anim.to : view;
      zoomAt(map.clientWidth / 2, map.clientHeight / 2, base.z * f, true);
    }

    function fit(smooth) {
      fitted = true;
      setView({ z: fitZ(), x: 0, y: 0 }, smooth);
    }

    function lookAt(x, y, z) {
      fitted = false;
      setView({ z, x: x - map.clientWidth / z / 2, y: y - map.clientHeight / z / 2 }, true);
    }

    function stepAnim(now) {
      if (!anim) return;
      const t = Math.min(1, (now - anim.t0) / anim.dur);
      const e = 1 - Math.pow(1 - t, 3);
      // zoom in log space so it feels even
      view.z = Math.exp(Math.log(anim.from.z) + (Math.log(anim.to.z) - Math.log(anim.from.z)) * e);
      view.x = anim.from.x + (anim.to.x - anim.from.x) * e;
      view.y = anim.from.y + (anim.to.y - anim.from.y) * e;
      if (t >= 1) anim = null;
      placeLabels();
    }

    /* -- labels: a name board per area -- */

    function renderLabels() {
      labels.textContent = '';
      labelEls = [];
      const Wd = buildWorld();
      const open = unlocked();
      for (const area of ['meadow', 'forest', 'autumn', 'desert', 'snow', 'coast', 'lake', 'ocean']) {
        const a = Wd.anchors[area];
        const n = residents().filter((p) => p.biome === area).length;
        const isOpen = open.has(area);
        const box = el('div', 'yard-area' + (isOpen ? '' : ' locked'));
        const plaque = el('div', 'yard-plaque' + (isOpen ? '' : ' locked'));
        plaque.appendChild(el('span', 'yard-plaque-t', NAME[area]));
        if (isOpen) plaque.appendChild(el('span', 'yard-plaque-n', String(n)));
        box.appendChild(plaque);
        if (!isOpen) {
          box.appendChild(el('span', 'yard-lock-t', 'under construction'));
          const steps = Art.FIRST_STEPS[area];
          box.appendChild(el('span', 'yard-lock-h', wet(area) ? 'pets hatch from plans of ' + steps + '+ steps' : 'finish a plan of ' + steps + '+ steps'));
        }
        // boards float above the landmark; the water ones sit on the water
        const mark = !wet(area) && Art.landmark(Art.BIOMES[area].landmark, palFor(area), false);
        const ay = mark ? a.y - mark.rows.length - 2 : a.y - 4;
        labels.appendChild(box);
        labelEls.push({ el: box, x: a.x, y: ay });
      }
      placeLabels();
    }

    function placeLabels() {
      labels.classList.toggle('small', view.z < 1.4);
      for (const l of labelEls) {
        l.el.style.transform =
          'translate(' + Math.round((l.x - view.x) * view.z) + 'px,' + Math.round((l.y - view.y) * view.z) + 'px) translate(-50%, -100%)';
      }
    }

    /* -- painting loop -- */

    function loop(now) {
      raf = 0;
      if (!isOpen) return;
      const moving = !!anim;
      stepAnim(now);
      if (now - last >= TICK_MS || hatch || moving) {
        const dt = Math.min(200, now - (lastSim || now));
        lastSim = now;
        last = now;
        simulate(dt);
        drawFrame(now);
        if (hatch) paintHatch(now);
      }
      raf = requestAnimationFrame(loop);
    }

    function resize() {
      const dpr = window.devicePixelRatio || 1;
      const cw = map.clientWidth;
      const ch = map.clientHeight;
      if (!cw || !ch) return;
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
      canvas.style.width = cw + 'px';
      canvas.style.height = ch + 'px';
      if (fitted) fit(!!anim);
      else if (anim) clampView(anim.to); // keep flying; the card under the map may have just grown
      else setView({ z: view.z, x: view.x, y: view.y }, false);
      drawFrame(performance.now()); // a resized canvas is blank until drawn again
    }

    function rebuild() {
      scene = drawScene();
      sync();
      renderLabels();
      drawFrame(performance.now());
    }

    function renderHead() {
      const named = residents().length;
      const eggs = pets.length - named;
      sub.textContent =
        (named ? named + (named === 1 ? ' pet' : ' pets') + ' · ' + unlocked().size + ' / ' + AREAS.length + ' areas open' : 'no pets yet') +
        (eggs ? ' · ' + eggs + (eggs === 1 ? ' egg' : ' eggs') : '');
    }

    /* -- the card under the yard -- */

    let releasing = false;
    function renderCard() {
      card.textContent = '';
      releasing = false;
      const a = selected && live.has(selected.pet.id) ? selected : null;
      if (!a) {
        if (!residents().length) {
          card.appendChild(el('div', 'yard-hint', 'Finish a plan on the roadmap (every "- [ ]" ticked, 3 steps or more) and a pet hatches here.'));
          card.appendChild(el('div', 'yard-hint soft', 'Longer journeys reach more of the island and hatch rarer pets: tinted, shiny, glowing and golden.'));
        } else {
          card.appendChild(el('div', 'yard-hint', 'Click a pet to say hi, drag it to move it. Scroll to zoom, drag the ground to look around.'));
          const tally = {};
          for (const p of residents()) tally[p.rarity] = (tally[p.rarity] || 0) + 1;
          const row = el('div', 'yard-tally');
          for (const r of Object.keys(Art.RARITY)) {
            if (!tally[r]) continue;
            const b = el('span', 'yard-badge', tally[r] + ' ' + Art.RARITY[r].label);
            b.style.setProperty('--rar', Art.RARITY[r].color);
            row.appendChild(b);
          }
          card.appendChild(row);
        }
        return;
      }
      const pet = a.pet;
      const pic = el('canvas', 'yard-pic');
      const A = ANIMALS[pet.species] || ANIMALS.rabbit;
      pic.width = A.frames[0][0].length + 4;
      pic.height = A.frames[0].length + 4;
      pic.style.width = pic.width * 4 + 'px';
      pic.style.height = pic.height * 4 + 'px';
      drawPet(pic.getContext('2d'), pet, 0, 2, 2, false, 0, palFor(pet.biome));
      card.appendChild(pic);
      const info = el('div', 'yard-info');
      const nameRow = el('div', 'yard-name-row');
      const name = el('input', 'yard-name');
      name.value = pet.name;
      name.maxLength = 24;
      name.spellcheck = false;
      name.title = 'Rename (Enter to save)';
      name.setAttribute('aria-label', 'Pet name');
      name.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          name.blur();
        } else if (e.key === 'Escape') {
          e.stopPropagation();
          name.value = pet.name;
          name.blur();
        }
      });
      name.addEventListener('change', () => {
        const v = name.value.replace(/\s+/g, ' ').trim();
        if (v && v !== pet.name) {
          pet.name = v;
          opts.onName && opts.onName(pet.id, v);
          placeTag();
        } else name.value = pet.name;
      });
      nameRow.appendChild(name);
      const badge = el('span', 'yard-badge', Art.RARITY[pet.rarity].label);
      badge.style.setProperty('--rar', Art.RARITY[pet.rarity].color);
      nameRow.appendChild(badge);
      info.appendChild(nameRow);
      info.appendChild(el('div', 'yard-line', article(speciesName(pet)) + ' ' + speciesName(pet) + ' from the ' + NAME[pet.biome]));
      const when = new Date(pet.at);
      const plan = pet.plan || { title: '', steps: 0 };
      info.appendChild(
        el('div', 'yard-line soft', 'earned on “' + plan.title + '” · ' + plan.steps + ' steps · ' + when.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }))
      );
      card.appendChild(info);
      const bye = el('button', 'key yard-release', 'let go');
      bye.title = 'Release this pet (it leaves the yard for good)';
      bye.addEventListener('click', () => {
        if (!releasing) {
          releasing = true;
          bye.textContent = 'sure? click again';
          bye.classList.add('warn');
          return;
        }
        selected = null;
        opts.onRelease && opts.onRelease(pet.id);
      });
      bye.addEventListener('blur', () => {
        releasing = false;
        bye.textContent = 'let go';
        bye.classList.remove('warn');
      });
      card.appendChild(bye);
    }

    /* -- pointer: pat or drag a pet, pan the ground; the wheel zooms -- */

    function toWorld(ev) {
      const r = canvas.getBoundingClientRect();
      const sx = ev.clientX - r.left;
      const sy = ev.clientY - r.top;
      return { sx, sy, x: view.x + sx / view.z, y: view.y + sy / view.z };
    }

    function petAt(ev) {
      const p = toWorld(ev);
      const t = performance.now();
      const pad = Math.max(2, 8 / view.z); // easier to hit when zoomed out
      const list = Array.from(live.values()).sort((a, b) => b.y + b.h - (a.y + a.h));
      for (const a of list) {
        const { lift } = poseOf(a, t);
        if (p.x >= a.x - pad && p.x <= a.x + a.w + pad && p.y >= a.y - lift - pad && p.y <= a.y + a.h + pad) return { a, p };
      }
      return { a: null, p };
    }

    let press = null;
    canvas.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      const { a, p } = petAt(ev);
      ev.preventDefault();
      try {
        canvas.setPointerCapture(ev.pointerId);
      } catch {
        /* a synthetic pointer */
      }
      if (a) press = { kind: 'pet', a, ox: p.x - a.x, oy: p.y - a.y, sx: ev.clientX, sy: ev.clientY, moved: false };
      else press = { kind: 'pan', vx: view.x, vy: view.y, sx: ev.clientX, sy: ev.clientY, moved: false };
    });
    canvas.addEventListener('pointermove', (ev) => {
      if (press) {
        if (!press.moved && Math.hypot(ev.clientX - press.sx, ev.clientY - press.sy) > 4) {
          press.moved = true;
          wrap.classList.add(press.kind === 'pan' ? 'panning' : 'dragging');
          if (press.kind === 'pet') press.a.drag = true;
        }
        if (!press.moved) return;
        if (press.kind === 'pan') {
          fitted = false;
          anim = null;
          setView({ z: view.z, x: press.vx - (ev.clientX - press.sx) / view.z, y: press.vy - (ev.clientY - press.sy) / view.z }, false);
        } else {
          // a pet only goes where it can live
          const a = press.a;
          const p = toWorld(ev);
          const nx = p.x - press.ox;
          const ny = p.y - press.oy;
          if (foot(a, nx, ny)) {
            a.x = a.tx = nx;
            a.y = a.ty = ny;
          }
          if (!raf) drawFrame(performance.now());
        }
        return;
      }
      const { a } = petAt(ev);
      const id = a ? a.pet.id : null;
      canvas.style.cursor = a ? 'grab' : '';
      if (id !== hovered) {
        hovered = id;
        placeTag();
      }
    });
    const release = (ev) => {
      if (!press) return;
      const pr = press;
      press = null;
      wrap.classList.remove('dragging', 'panning');
      try {
        canvas.releasePointerCapture(ev.pointerId);
      } catch {
        /* already released */
      }
      if (pr.kind === 'pan') {
        if (!pr.moved && selected) {
          selected = null;
          renderCard();
        }
        return;
      }
      const a = pr.a;
      if (pr.moved) {
        a.drag = false;
        a.x = a.tx = Math.round(a.x);
        a.y = a.ty = Math.round(a.y);
        a.wait = 1500 + Math.random() * 2000;
      } else {
        // a pat: a hop and a heart
        a.jump = 380;
        a.hearts.push({ age: 0, dx: Math.round(Math.random() * 4 - 2) });
        a.wait = Math.max(a.wait, 900);
      }
      if (selected !== a) {
        selected = a;
        renderCard();
      }
      if (!raf) drawFrame(performance.now());
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', () => {
      if (!press && hovered) {
        hovered = null;
        placeTag();
      }
    });
    canvas.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        const p = toWorld(ev);
        const base = anim ? anim.to.z : view.z;
        anim = null;
        // trackpad pinches arrive as ctrl+wheel with small deltas
        zoomAt(p.sx, p.sy, base * Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0018)), false);
      },
      { passive: false }
    );
    canvas.addEventListener('dblclick', (ev) => {
      if (petAt(ev).a) return;
      const p = toWorld(ev);
      zoomAt(p.sx, p.sy, view.z * 2, true);
    });

    /* -- hatching -- */

    function startHatch() {
      if (hatch || !hatchQ.length) return;
      const id = hatchQ.shift();
      const pet = pets.find((p) => p.id === id && !p.named);
      if (!pet) return startHatch();
      const newArea = !pets.some((p) => p !== pet && p.biome === pet.biome && p.named);
      hatch = { pet, t0: performance.now(), newArea, shown: false };
      hatchPlan.textContent = pet.plan && pet.plan.title ? '“' + pet.plan.title + '” · ' + pet.plan.steps + ' steps' : '';
      hatchText.textContent = 'Something is hatching…';
      hatchText.className = 'hatch-text';
      hatchForm.hidden = true;
      hatchLater.hidden = true;
      hatchInput.value = '';
      hatchInput.placeholder = NAMES[Math.floor(hash(pet.at % 9973, 7, 3) * NAMES.length)];
      hatchEl.hidden = false;
      if (reduceMotion()) hatch.t0 -= 3000;
      kick();
    }

    function paintHatch(now) {
      const h = hatch;
      const P = palFor(h.pet.biome);
      const t = now - h.t0;
      const water = wet(h.pet.biome);
      hg.imageSmoothingEnabled = false;
      hg.clearRect(0, 0, HW, HH);
      // the egg sits on the shore of where it is going to live
      const ground = water ? palFor('coast') : P;
      hg.fillStyle = ground.ground;
      hg.fillRect(0, HH - 8, HW, 8);
      hg.fillStyle = ground.tuft;
      for (let x = 2; x < HW; x += 5) hg.fillRect(x, HH - 8 + ((x * 7) % 5), 2, 1);
      if (water) {
        hg.fillStyle = P.water;
        hg.fillRect(HW - 13, HH - 8, 13, 8);
        hg.fillStyle = P.foam;
        hg.fillRect(HW - 14, HH - 8, 1, 8);
      }
      const cx = Math.floor(HW / 2) - (water ? 3 : 0);
      const floor = HH - 6;
      hg.fillStyle = P.shadow;
      if (t < 2500) {
        // the egg: still, then a wobble that grows, then cracks
        const wob = t < 500 ? 0 : Math.sin(t / 70) * (t < 1500 ? 1 : 1.6);
        hg.fillRect(cx - 3, floor, 7, 1);
        drawEgg(hg, h.pet, cx - 3 + Math.round(wob), floor - 7 - (t > 1900 && Math.floor(t / 90) % 2 ? 1 : 0), t > 1900, P);
        return;
      }
      if (t < 2900) {
        // a flash: rings of light
        const k = (t - 2500) / 400;
        hg.fillStyle = 'rgba(255, 241, 176, ' + (1 - k) + ')';
        const r = Math.round(4 + k * 16);
        for (let a = 0; a < 16; a++) {
          const ang = (a / 16) * Math.PI * 2;
          hg.fillRect(Math.round(cx + Math.cos(ang) * r), Math.round(floor - 4 + Math.sin(ang) * r * 0.7), 2, 2);
        }
      }
      const A = ANIMALS[h.pet.species] || ANIMALS.rabbit;
      const w = A.frames[0][0].length;
      const hh = A.frames[0].length;
      const fly = A.kind === 'flyer' || A.kind === 'glider';
      const bob = Math.round(Math.abs(Math.sin((t - 2500) / 260)) * (fly ? 3 : 2));
      const lift = (fly ? 5 : 0) + bob;
      hg.fillStyle = P.shadow;
      hg.fillRect(cx - Math.floor(w / 2) + 1, floor, w - 2, 1);
      drawPet(hg, h.pet, Math.floor(t / 200) % 2, cx - Math.floor(w / 2), floor - hh - lift, false, t, P);
      // eggshell bits on the ground
      hg.fillStyle = P.night ? '#d8dce6' : '#fbf6ea';
      hg.fillRect(cx - w / 2 - 4, floor - 1, 2, 1);
      hg.fillRect(cx + w / 2 + 2, floor - 1, 3, 1);
      if (!h.shown) {
        h.shown = true;
        const what = speciesName(h.pet);
        hatchText.textContent = '';
        hatchText.className = 'hatch-text r-' + h.pet.rarity;
        hatchText.appendChild(document.createTextNode('It’s ' + article(what) + ' '));
        const strong = el('b', '', what);
        strong.style.setProperty('--rar', Art.RARITY[h.pet.rarity].color);
        hatchText.appendChild(strong);
        const area = NAME[h.pet.biome];
        const opened = h.newArea ? ' The ' + area + (h.pet.biome === 'lake' ? ' are' : ' is') + ' open now.' : '';
        hatchText.appendChild(document.createTextNode(' from the ' + area + '!' + opened));
        hatchForm.hidden = false;
        hatchLater.hidden = false;
        hatchInput.focus();
      }
    }

    function finishHatch(name) {
      const h = hatch;
      if (!h) return;
      hatch = null;
      hatchEl.hidden = true;
      h.pet.name = name;
      h.pet.named = true;
      opts.onName && opts.onName(h.pet.id, name);
      rebuild(); // opens its area if it was the first resident
      renderHead();
      const a = live.get(h.pet.id);
      if (a) {
        a.jump = 380;
        a.hearts.push({ age: 0, dx: 0 });
        selected = a;
        renderCard();
        // fly over to its new home
        lookAt(a.x + a.w / 2, a.y, Math.max(view.z, Math.min(6, fitZ() * 2.5)));
      }
      if (hatchQ.length) startHatch();
      else closeBtn.focus({ preventScroll: true });
    }

    function laterHatch() {
      // it waits as an egg until the yard opens again (still unnamed)
      hatch = null;
      hatchQ = [];
      hatchEl.hidden = true;
      renderHead();
      closeBtn.focus({ preventScroll: true });
    }

    hatchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!hatch || !hatch.shown) return;
      finishHatch(hatchInput.value.replace(/\s+/g, ' ').trim() || hatchInput.placeholder);
    });
    hatchLater.addEventListener('click', () => laterHatch());

    /* -- open / close -- */

    function kick() {
      if (!raf && isOpen) raf = requestAnimationFrame(loop);
    }

    function open() {
      if (isOpen) return;
      isOpen = true;
      lastFocus = document.activeElement;
      wrap.hidden = false;
      document.body.classList.add('yard-open');
      renderHead();
      fitted = true;
      resize();
      rebuild();
      renderCard();
      closeBtn.focus({ preventScroll: true });
      // eggs waiting to hatch go first
      hatchQ = pets.filter((p) => !p.named).map((p) => p.id);
      startHatch();
      kick();
      opts.onToggle && opts.onToggle(true);
    }

    function close() {
      if (!isOpen) return;
      if (hatch) laterHatch();
      isOpen = false;
      wrap.hidden = true;
      document.body.classList.remove('yard-open');
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      anim = null;
      selected = null;
      hovered = null;
      tag.hidden = true;
      if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus({ preventScroll: true });
      opts.onToggle && opts.onToggle(false);
    }

    if (typeof ResizeObserver === 'function') {
      let seen = '';
      new ResizeObserver(() => {
        const key = map.clientWidth + 'x' + map.clientHeight;
        if (!isOpen || key === seen) return;
        seen = key;
        resize();
      }).observe(map);
    }

    return {
      setPets(list, hatched) {
        pets = Array.isArray(list) ? list.filter((p) => p && ANIMALS[p.species] && AREA[p.biome] !== undefined) : [];
        if (!isOpen) return;
        if (hatched && !hatchQ.includes(hatched)) hatchQ.push(hatched);
        renderHead();
        rebuild();
        renderCard();
        startHatch();
      },
      setTheme(mode) {
        theme = mode === 'dark' ? 'dark' : 'light';
        if (isOpen) {
          rebuild();
          renderCard();
        }
      },
      open,
      close,
      toggle() {
        if (isOpen) close();
        else open();
      },
      isOpen: () => isOpen,
      /** unnamed pets: eggs waiting to hatch */
      waiting: () => pets.filter((p) => !p.named).length
    };
  }

  window.StarbitYard = { mount, drawPet, drawEgg };
})();
