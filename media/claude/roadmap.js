/* Roadmap rail: the current plan file drawn as a little handheld-era
   overworld. Each `- [ ]` step is a house on a winding route, each phase
   opens with a route sign and ends in a city around a landmark whose star
   lights once the phase is cleared, and the plan's goal is a castle. Longer
   plans travel through more biomes (roadmap-art.js: meadow, forest, autumn,
   coast, desert, snow), each with its own houses, scenery, animals and
   weather. A traveller stands at the next unchecked step and walks there
   when Claude ticks a box. All sprites are original pixel art, drawn at
   1 canvas px = 1 art px and scaled ×2 by CSS (image-rendering: pixelated);
   labels are DOM boxes laid over the canvas. Plain JS, CSP-safe, no assets. */
(function () {
  const Art = window.StarbitRoadmapArt;
  const { SPR, ANIMALS, hash, mirror, blit, mix } = Art;

  const S = 2; // css px per art px
  const PW = 6; // path width (art px)
  const ROW_HOME = 30;
  const ROW_TOWN = 30;
  const ROW_SIGN = 17;
  const ROW_CITY = 44;
  const ROW_GOAL = 58;
  const TOP = 20; // room above the first house's roof
  const BOTTOM = 14;
  const WALK = 56; // art px per second
  const MAX_WALK_MS = 2600;
  const AMBIENT_MS = 90; // ~11 fps for the animals and weather, like an old handheld

  const reduceMotion = () =>
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // the traveller's own colours (not biome dependent)
  const KID = {
    light: { k: '#2e3440', C: '#3ec98f', c: '#27946a', H: '#5a3a26', s: '#f6c9a0', E: '#2e3440', F: '#e0655c', J: '#2f9df4', A: '#f7941d', P: '#4a5368', B: '#2e3440' },
    dark: { k: '#12141a', C: '#33b583', c: '#22805c', H: '#3e281a', s: '#e8b892', E: '#12141a', F: '#d0574f', J: '#2a88d4', A: '#d98018', P: '#3a4256', B: '#12141a' }
  };

  // the traveller: an original kid with a mint cap, red scarf and orange pack
  const KID_DOWN = [
    '...kkkk...',
    '..kCCCCk..',
    '.kCCCCCCk.',
    '.kcccccck.',
    '.kHssssHk.',
    '.ksEssEsk.',
    '..kssssk..',
    '.kJFFFFJk.',
    'kJJJFFJJJk',
    'ksJJJJJJsk',
    '.kJJJJJJk.',
    '..kPPPPk..',
    '..kPkkPk..',
    '..kBkkBk..'
  ];
  const KID_DOWN_WALK = KID_DOWN.slice(0, 11).concat(['..kPPPPk..', '..kPkkPk..', '..kBk.kk..']);
  const KID_SIDE = [
    '...kkkk...',
    '..kCCCCk..',
    '.kCCCCCCk.',
    '.kcccccccc',
    '.kHHssssk.',
    '.kHHssEsk.',
    '..kHsssk..',
    '.kAFFFFk..',
    'kAAJJJJJk.',
    'kAAJJsJk..',
    '.kAJJJJk..',
    '..kPPPk...',
    '..kPkPk...',
    '..kBkBk...'
  ];
  const KID_SIDE_WALK = KID_SIDE.slice(0, 11).concat(['..kPPPPk..', '.kPk.kPk..', '.kBk.kBk..']);

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  /* ---- the rail ----------------------------------------------------- */

  function mount(body, opts) {
    opts = opts || {};
    let theme = opts.theme === 'dark' ? 'dark' : 'light';
    let payload = null; // { pattern, files, file, rel, plan }
    let todos = [];
    let pets = []; // the pet yard (a finished plan's pet waits by the castle)
    let running = false;
    let visible = false;
    let dirty = true;

    const wrap = el('div', 'rm');
    const head = el('header', 'rail-head');
    head.appendChild(el('span', 'rail-star', '✦'));
    head.appendChild(el('span', 'rail-title', 'roadmap'));
    const sub = el('span', 'rail-sub', '');
    head.appendChild(sub);
    wrap.appendChild(head);

    const planEl = el('div', 'rm-plan');
    const titleBtn = el('button', 'rm-title');
    const fileRow = el('div', 'rm-file');
    const fileName = el('span', 'rm-file-name');
    const cycle = el('button', 'key rm-cycle', '⇄');
    cycle.title = 'Show the next plan file';
    cycle.setAttribute('aria-label', 'Show the next plan file');
    fileRow.appendChild(fileName);
    fileRow.appendChild(cycle);
    const bar = el('div', 'rm-bar');
    const fill = el('i');
    bar.appendChild(fill);
    planEl.appendChild(titleBtn);
    planEl.appendChild(fileRow);
    planEl.appendChild(bar);
    wrap.appendChild(planEl);

    const map = el('div', 'rm-map');
    const canvas = el('canvas', 'rm-canvas');
    const labels = el('div', 'rm-labels');
    map.appendChild(canvas);
    map.appendChild(labels);
    wrap.appendChild(map);

    const box = el('div', 'rm-box');
    wrap.appendChild(box);
    body.appendChild(wrap);

    titleBtn.addEventListener('click', () => {
      if (payload && payload.rel) opts.onOpen && opts.onOpen(payload.file, 1);
    });
    cycle.addEventListener('click', () => opts.onPick && opts.onPick());

    const g = canvas.getContext('2d');
    let scene = null; // offscreen canvas with everything but the traveller
    let layout = null; // { aw, ah, nodes, pts, cum, travelIdx }
    let kid = { d: 0, target: 0, from: 0, t0: 0, dur: 0, dir: 'down', placed: false };
    let raf = 0;
    let lastPaint = 0;
    let lastKey = '';

    /* -- model -> nodes -- */

    function steps() {
      const out = [];
      const plan = payload && payload.plan;
      if (!plan) return out;
      plan.phases.forEach((ph, pi) => ph.steps.forEach((st) => out.push({ st, pi })));
      return out;
    }

    function counts() {
      const all = steps();
      const done = all.filter((x) => x.st.state === 'done').length;
      return { done, total: all.length };
    }

    // index into the flat step list of where the traveller stands (-1 = home, total = goal)
    function currentStep() {
      const all = steps();
      if (!payload || !payload.plan || !payload.plan.checkboxes) return -1;
      const doing = all.findIndex((x) => x.st.state === 'doing');
      if (doing !== -1) return doing;
      const next = all.findIndex((x) => x.st.state !== 'done');
      return next === -1 ? all.length : next;
    }

    function buildLayout(aw) {
      const plan = payload && payload.plan;
      const xL = Math.max(14, Math.round(aw * 0.22));
      const xR = aw - xL;
      const xC = Math.round(aw / 2);
      const nodes = [];
      const signs = [];
      const cur = currentStep();

      // the biomes the route passes through: one region per phase when there
      // are enough phases (the change hides under a route sign), else by step
      const total = steps().length;
      const biomes = Art.biomesFor(plan ? total : 0);
      const nb = biomes.length;
      const nPh = plan ? plan.phases.length : 0;
      const byPhase = nPh >= nb;
      const biomeOf = (pi, idx) =>
        biomes[Math.min(nb - 1, byPhase ? Math.floor((pi * nb) / nPh) : Math.floor((idx * nb) / Math.max(1, total)))];

      let y = TOP + ROW_HOME - 16;
      nodes.push({ kind: 'home', x: xL, y, biome: biomes[0] });
      let lane = 1; // next town goes right
      let flat = 0;
      if (plan) {
        plan.phases.forEach((ph, pi) => {
          if (nPh > 1 || plan.checkboxes) {
            signs.push({ y: y + 7, h: ROW_SIGN, phase: ph, pi });
            y += ROW_SIGN;
          }
          const first = flat;
          ph.steps.forEach((st) => {
            y += ROW_TOWN;
            nodes.push({ kind: 'town', x: lane ? xR : xL, y, st, idx: flat, pi, lane, biome: biomeOf(pi, flat) });
            lane = 1 - lane;
            flat++;
          });
          const last = pi === nPh - 1;
          const cleared = plan.checkboxes && ph.steps.every((s) => s.state === 'done');
          y += last ? ROW_GOAL : ROW_CITY;
          nodes.push({
            kind: last ? 'goal' : 'city', x: xC, y, pi, cleared, idx: flat, first, phase: ph,
            biome: biomeOf(pi, Math.max(first, flat - 1))
          });
        });
      } else {
        // no plan: home, a short stretch of route and a sign with nothing on it yet
        y += ROW_CITY - 10;
        nodes.push({ kind: 'unknown', x: xC, y, biome: biomes[0] });
      }
      const ah = y + BOTTOM + 12;

      // biome bands down the map
      const bands = [];
      let from = 0;
      let curB = nodes[0].biome;
      for (let i = 1; i < nodes.length; i++) {
        const a = nodes[i - 1];
        const b = nodes[i];
        if (b.biome === curB) continue;
        const sg = signs.find((x) => x.y > a.y && x.y < b.y);
        const at = Math.round(sg ? sg.y + 7 : (a.y + b.y) / 2 + 2);
        bands.push({ from, to: at, biome: curB });
        from = at;
        curB = b.biome;
      }
      bands.push({ from, to: ah, biome: curB });

      // the route: L-shaped hops between consecutive nodes
      const pts = [{ x: nodes[0].x, y: nodes[0].y }];
      for (let i = 1; i < nodes.length; i++) {
        const a = nodes[i - 1];
        const b = nodes[i];
        if (a.x !== b.x) {
          const ym = Math.round(b.y - Math.min(14, (b.y - a.y) / 2));
          pts.push({ x: a.x, y: ym });
          pts.push({ x: b.x, y: ym });
        }
        pts.push({ x: b.x, y: b.y });
        b.pt = pts.length - 1;
      }
      nodes[0].pt = 0;
      // the route runs on past the goal a little, so a finished traveller stands in front of it
      const end = nodes[nodes.length - 1];
      if (end.kind === 'goal') {
        pts.push({ x: end.x, y: end.y + 12 });
        end.stand = pts.length - 1;
      }
      const cum = [0];
      for (let i = 1; i < pts.length; i++) {
        cum.push(cum[i - 1] + Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y));
      }
      // where the traveller stands
      let at = nodes[0];
      if (cur >= 0) {
        at = nodes.find((n) => n.kind === 'town' && n.idx === cur) || end;
      }
      return { aw, ah, xL, xR, xC, nodes, signs, bands, pts, cum, at, cur };
    }

    function bandAt(L, y) {
      for (const b of L.bands) if (y < b.to) return b;
      return L.bands[L.bands.length - 1];
    }

    function pointAt(L, d) {
      const { pts, cum } = L;
      if (d <= 0) return { x: pts[0].x, y: pts[0].y, dir: 'down' };
      for (let i = 1; i < pts.length; i++) {
        if (d <= cum[i] || i === pts.length - 1) {
          const a = pts[i - 1];
          const b = pts[i];
          const seg = cum[i] - cum[i - 1] || 1;
          const t = Math.max(0, Math.min(1, (d - cum[i - 1]) / seg));
          const dir = a.x === b.x ? (b.y >= a.y ? 'down' : 'up') : b.x > a.x ? 'right' : 'left';
          return { x: Math.round(a.x + (b.x - a.x) * t), y: Math.round(a.y + (b.y - a.y) * t), dir };
        }
      }
      return { x: pts[0].x, y: pts[0].y, dir: 'down' };
    }

    /* -- the static scene (+ the list of things that move) -- */

    function drawScene(L) {
      const c = document.createElement('canvas');
      c.width = L.aw;
      c.height = L.ah;
      const s = c.getContext('2d');
      const occ = []; // rects scenery must avoid
      const fx = { animals: [], spinners: [], beams: [], lamps: [], water: [], weather: [], fireflies: [] };
      const pal = (id) => Art.palette(id, theme);
      const night = theme === 'dark';
      const px = (x, y, col) => {
        s.fillStyle = col;
        s.fillRect(x, y, 1, 1);
      };
      const over = (o, x, y, w, h) => x < o[0] + o[2] && x + w > o[0] && y < o[1] + o[3] && y + h > o[1];
      const hit = (x, y, w, h) => occ.some((o) => over(o, x, y, w, h));
      const hitHard = (x, y, w, h) => occ.some((o) => !o.soft && over(o, x, y, w, h));
      // fully behind a label (so never seen)?
      const hidden = (x, y, w, h) => occ.some((o) => o.soft && x >= o[0] && x + w <= o[0] + o[2] && y >= o[1] && y + h <= o[1] + o[3]);
      // run fn(P, y0, h) over the parts of a vertical span in each biome band
      const perBand = (y, h, fn) => {
        for (const b of L.bands) {
          const y0 = Math.max(y, b.from);
          const y1 = Math.min(y + h, b.to);
          if (y1 > y0) fn(pal(b.biome), y0, y1 - y0);
        }
      };

      /* ground, band by band, with a dithered seam between biomes */
      L.bands.forEach((b, i) => {
        const P = pal(b.biome);
        s.fillStyle = P.ground;
        s.fillRect(0, b.from, L.aw, b.to - b.from);
        s.save();
        s.beginPath();
        s.rect(0, b.from, L.aw, b.to - b.from);
        s.clip();
        for (let ty = Math.floor(b.from / 8) * 8; ty < b.to; ty += 8) {
          for (let tx = 0; tx < L.aw; tx += 8) Art.groundTile(s, P, tx, ty);
        }
        s.restore();
        if (i > 0) {
          const Pp = pal(L.bands[i - 1].biome);
          for (let dy = -3; dy <= 2; dy++) {
            const y = b.from + dy;
            for (let x = 0; x < L.aw; x++) {
              const r = hash(x, y, 33);
              if (dy < 0 && r < 0.18 * (4 + dy)) px(x, y, P.ground);
              else if (dy >= 0 && r < 0.18 * (3 - dy)) px(x, y, Pp.ground);
            }
          }
        }
        if (P.weather) fx.weather.push({ kind: P.weather, from: b.from, to: b.to, P });
        if (night && P.fireflies) fx.fireflies.push({ from: b.from, to: b.to });
      });

      /* the sea: coast bands get a wavy shoreline down both edges */
      const water = new Uint8Array(L.aw * L.ah); // 1 = water, 2 = rounded-off pool corner
      const waterCells = []; // spots for glints and jumping fish
      for (const b of L.bands) {
        const P = pal(b.biome);
        if (!P.water) continue;
        const maxW = Math.max(4, L.xL - 12);
        const edges = [];
        for (let y = b.from; y < b.to; y++) {
          const fade = Math.max(0, Math.min(1, (y - b.from - 2) / 10, (b.to - y - 2) / 10));
          const wl = Math.round((maxW - 2 + 2 * Math.sin(y / 7)) * fade);
          const wr = Math.round((maxW - 2 + 2 * Math.sin(y / 9 + 2)) * fade);
          for (let x = 0; x < wl; x++) water[y * L.aw + x] = 1;
          for (let x = L.aw - wr; x < L.aw; x++) water[y * L.aw + x] = 1;
          edges.push([y, wl, wr]);
        }
        const isW = (x, y) => x < 0 || x >= L.aw || (y >= b.from && y < b.to && water[y * L.aw + x] === 1);
        for (const [y, wl, wr] of edges) {
          for (const [x0, x1] of [[0, wl], [L.aw - wr, L.aw]]) {
            for (let x = x0; x < x1; x++) {
              const shore = !isW(x - 1, y) || !isW(x + 1, y) || !isW(x, y - 1) || !isW(x, y + 1);
              px(x, y, shore ? P.foam : hash(x, y, 41) < 0.1 ? P.waterDeep : P.water);
            }
          }
          if (wl > 0) px(wl, y, P.tuft); // wet sand
          if (wr > 0) px(L.aw - wr - 1, y, P.tuft);
        }
        for (let y = b.from + 10; y < b.to - 12; y += 12) {
          waterCells.push({ x: -5, y, P });
          waterCells.push({ x: L.aw - 9, y, P });
        }
        occ.push([0, b.from, maxW + 2, b.to - b.from]);
        occ.push([L.aw - maxW - 2, b.from, maxW + 2, b.to - b.from]);
      }

      /* the route */
      const h = PW / 2;
      const segs = [];
      for (let i = 1; i < L.pts.length; i++) {
        const a = L.pts[i - 1];
        const b = L.pts[i];
        segs.push({
          x: Math.min(a.x, b.x) - h, y: Math.min(a.y, b.y) - h,
          w: Math.abs(b.x - a.x) + PW, h: Math.abs(b.y - a.y) + PW, vertical: a.x === b.x, i
        });
      }
      for (const g2 of segs) {
        perBand(g2.y - 1, g2.h + 2, (P, y0, hh) => {
          s.fillStyle = P.pathEdge;
          s.fillRect(g2.x - 1, y0, g2.w + 2, hh);
        });
        occ.push([g2.x - 3, g2.y - 3, g2.w + 6, g2.h + 6]);
      }
      for (const g2 of segs) {
        perBand(g2.y, g2.h, (P, y0, hh) => {
          s.fillStyle = P.path;
          s.fillRect(g2.x, y0, g2.w, hh);
          if (P.plank) {
            // a boardwalk over the sand: seams across the planks
            s.fillStyle = P.plank;
            if (g2.vertical) for (let y = y0 + ((3 - (y0 % 3)) % 3); y < y0 + hh; y += 3) s.fillRect(g2.x, y, g2.w, 1);
            else for (let x = g2.x + 1; x < g2.x + g2.w; x += 3) s.fillRect(x, y0, 1, hh);
          }
        });
      }
      for (const g2 of segs) {
        const len = Math.max(g2.w, g2.h);
        for (let k = 3; k < len; k += 5) {
          if (hash(g2.i, k, 7) > 0.45) continue;
          const x = g2.vertical ? g2.x + Math.floor(hash(g2.i, k, 8) * PW) : g2.x + k;
          const y = g2.vertical ? g2.y + k : g2.y + Math.floor(hash(g2.i, k, 9) * PW);
          const P = pal(bandAt(L, y).biome);
          if (!P.plank) px(x, y, P.pebble);
        }
      }

      // route signs: the boards are DOM, keep scenery from under them
      for (const sg of L.signs) occ.push([0, sg.y - 2, L.aw, sg.h + 2]);

      /* houses, cities and the goal */
      const houseAt = (kind, x, y, P, v, future, lit) => {
        let spr = Art.house(kind, P, v, lit);
        const colors = future ? Art.muted(spr.colors, P.mute) : spr.colors;
        const hx = x - 8;
        const hy = y - 12;
        s.fillStyle = P.shadow;
        s.fillRect(hx + 1, hy + 13, 15, 1);
        blit(s, spr.rows, hx, hy, colors);
        if (spr.blades) fx.spinners.push({ x: hx + spr.blades.x, y: hy + spr.blades.y, len: spr.blades.len, P, future });
        occ.push([hx - 2, hy - 8, 20, 23]);
        return { hx, hy };
      };

      for (const n of L.nodes) {
        const P = pal(n.biome);
        const B = Art.BIOMES[n.biome];
        if (n.kind === 'home' || n.kind === 'town') {
          const future = n.kind === 'town' && (L.cur < 0 || n.idx > L.cur);
          const kind = n.kind === 'home' ? 'cottage' : B.houses[Math.floor(hash(n.idx, 3, 11) * B.houses.length)];
          const v = n.kind === 'home' ? 4.5 / 97 : hash(n.idx, 5, 13);
          const { hx, hy } = houseAt(kind, n.x, n.y, P, v, future && L.cur >= 0, night ? !future : true);
          if (n.kind === 'town' && n.st.state === 'done') blit(s, SPR.flag, hx + 12, hy - 4, { k: P.k, Y: P.star });
          // its label box (DOM): keep scenery out from under it
          const lx = n.lane === 0 || n.kind === 'home' ? n.x + 11 : 3;
          const lw = n.lane === 0 || n.kind === 'home' ? L.aw - n.x - 14 : n.x - 14;
          const lr = [lx - 1, n.y - 14, lw + 2, 22];
          lr.soft = true; // animals may wander behind a label; scenery may not
          occ.push(lr);
          n.label = { x: lx, w: lw };
        } else if (n.kind === 'city' || n.kind === 'goal') {
          const future = L.cur >= 0 && !n.cleared && L.cur < n.first;
          const mark = Art.landmark(n.kind === 'goal' ? 'castle' : B.landmark, P, night);
          const w = mark.rows[0].length;
          const half = Math.floor(w / 2);
          const top = n.y - mark.rows.length + 1;
          // a paved plaza in front of the buildings
          const pw = Math.min(Math.floor(L.aw / 2) - 3, half + 40);
          s.fillStyle = P.k;
          s.fillRect(n.x - pw - 1, n.y - 4, pw * 2 + 2, 10);
          s.fillStyle = P.pave;
          s.fillRect(n.x - pw, n.y - 3, pw * 2, 8);
          s.fillStyle = P.paveLine;
          for (let x = n.x - pw + 3; x < n.x + pw; x += 4) s.fillRect(x, n.y - 3 + ((x >> 2) % 2) * 4, 1, 4);
          s.fillRect(n.x - pw, n.y + 1, pw * 2, 1);
          // neighbours on both sides, a second ring if there is room
          const dd = [half + 17];
          if (n.x + half + 37 + 8 <= L.aw - 1) dd.push(half + 37);
          dd.forEach((d, ring) => {
            for (const side of [-1, 1]) {
              // the landmark is the city's one windmill
              const list = B.houses.filter((x) => x !== 'windmill');
              const kind = list[Math.floor(hash(n.pi * 7 + ring * 2 + (side > 0 ? 1 : 0), 4, 17) * list.length)];
              const v = hash(n.pi, ring * 2 + side, 19);
              houseAt(kind, n.x + side * d, n.y - 3, P, v, future, night);
            }
          });
          // street lamps
          if (n.kind === 'city') {
            for (const side of [-1, 1]) {
              const lxp = n.x + side * (half + 4);
              blit(s, SPR.lamp, lxp - 1, n.y - 7, { k: P.k, Y: night ? P.lampLit : Art.shade(P, '#f4ead6') });
              if (night) fx.lamps.push({ x: lxp, y: n.y - 7 });
            }
          }
          s.fillStyle = P.shadow;
          s.fillRect(n.x - half + 1, n.y + 1, w - 2, 1);
          blit(s, mark.rows, n.x - half, top, future ? Art.muted(mark.colors, P.mute) : mark.colors);
          if (mark.blades) fx.spinners.push({ x: n.x - half + mark.blades.x, y: top + mark.blades.y, len: mark.blades.len, P, future });
          if (mark.beam && night) fx.beams.push({ x: n.x - half + mark.beam.x, y: top + mark.beam.y });
          // its star bit: lit once the phase is cleared
          const starY = top - 12;
          const lit = n.cleared;
          blit(s, SPR.star, n.x - 5, starY, { k: P.k, Y: lit ? P.star : P.starOff, h: lit ? P.starHi : P.starOff });
          n.starY = starY;
          occ.push([n.x - pw - 2, starY - 10, pw * 2 + 4, n.y + 8 - (starY - 10)]);
        } else if (n.kind === 'unknown') {
          blit(s, SPR.signpost, n.x - 3, n.y - 6, { k: P.k, W: P.wall, w: P.wallSh, T: P.trunk });
          occ.push([n.x - 6, n.y - 9, 14, 14]);
        }
      }

      /* animals: a few per band, each where its kind belongs; ground animals are
         placed before the scenery so they get room to roam, fish after the water */
      const placeAnimals = (water) => L.bands.forEach((b, bi) => {
        const B = Art.BIOMES[b.biome];
        const P = pal(b.biome);
        const count = Math.max(1, Math.min(4, Math.round((b.to - b.from) / 70)));
        for (let k = 0; k < count; k++) {
          const type = B.animals[(k + Math.floor(hash(bi, k, 51) * B.animals.length)) % B.animals.length];
          const A = ANIMALS[type];
          if ((A.kind === 'jumper') !== water) continue;
          const w = A.frames[0][0].length;
          const hh = A.frames[0].length;
          const seed = hash(bi * 13 + k, 7, 53);
          let placed = null;
          for (let tries = 0; tries < 90 && !placed; tries++) {
            const x = Math.floor(hash(bi, k * 50 + tries, 55) * (L.aw - w - A.range));
            const y = b.from + 4 + Math.floor(hash(bi, k * 50 + tries, 57) * Math.max(1, b.to - b.from - hh - 8));
            if (A.kind === 'flyer' || A.kind === 'glider' || A.kind === 'roller') placed = { x, y };
            else if (A.kind === 'jumper') {
              const cells = waterCells.filter((wc) => wc.y >= b.from && wc.y < b.to);
              if (!cells.length) break;
              const wc = cells[Math.floor(seed * cells.length)];
              placed = { x: wc.x + 6, y: wc.y + 6 };
            } else if (!hitHard(x - 1, y - 1, w + A.range + 2, hh + 2) && !hidden(x, y, w, hh) && !hidden(x + A.range, y, w, hh)) {
              occ.push([x, y, w + A.range, hh]);
              placed = { x, y };
            }
          }
          if (placed) fx.animals.push({ type, A, x: placed.x, y: placed.y, w, h: hh, seed, P, colors: A.colors(P, seed) });
        }
      });
      placeAnimals(false);

      /* scenery: whatever ground is left gets the biome's trees, rocks, water… */
      for (let ty = -4; ty < L.ah - 8; ty += 11) {
        const shift = (ty / 11) % 2 ? 6 : 0;
        for (let tx = -6 + shift; tx < L.aw; tx += 12) {
          const band = bandAt(L, Math.max(0, ty + 6));
          const B = Art.BIOMES[band.biome];
          const P = pal(band.biome);
          let r = hash(tx, ty, 21);
          if (B.dense) r *= 0.85;
          let kind = null;
          for (const [k, wgt] of B.decor) {
            if (r < wgt) {
              kind = k;
              break;
            }
            r -= wgt;
          }
          if (!kind) continue;
          if (kind === 'water') {
            if (ty < band.from + 2 || ty + 11 > band.to - 2 || tx < -2 || tx + 12 > L.aw + 2) continue;
            if (hit(tx - 1, ty - 1, 14, 13)) continue;
            for (let y = ty; y < ty + 11; y++) for (let x = Math.max(0, tx); x < Math.min(L.aw, tx + 12); x++) water[y * L.aw + x] = 1;
            waterCells.push({ x: tx, y: ty, P, pool: true });
            occ.push([tx, ty, 12, 11]);
            continue;
          }
          const d = Art.decor(kind, P, hash(tx, ty, 23));
          const w = d.rows[0].length;
          const hh = d.rows.length;
          const x = tx + Math.floor((12 - w) / 2);
          const y = ty + 11 - hh;
          if (hit(x, y, w, hh)) continue;
          blit(s, d.rows, x, y, d.colors);
          occ.push([x + 1, y + 1, w - 2, hh - 2]);
        }
      }
      // paint the water: round its corners, foam along the shore
      const pools = waterCells.filter((wc) => wc.pool);
      if (waterCells.length) {
        const isW = (x, y) => x >= 0 && y >= 0 && x < L.aw && y < L.ah && water[y * L.aw + x] === 1;
        // outer corners (two open sides) are rounded off to wet sand; decided on
        // the untouched mask so the erosion does not run on into the next pixel
        const corners = [];
        for (const wc of pools) {
          for (let y = wc.y; y < wc.y + 11; y++) {
            for (let x = Math.max(0, wc.x); x < Math.min(L.aw, wc.x + 12); x++) {
              if (!isW(x, y)) continue;
              const open = !isW(x - 1, y) + !isW(x + 1, y) + !isW(x, y - 1) + !isW(x, y + 1);
              if (open >= 2) corners.push(y * L.aw + x);
            }
          }
        }
        for (const i of corners) water[i] = 2;
        for (const wc of pools) {
          const P = wc.P;
          for (let y = wc.y; y < wc.y + 11; y++) {
            for (let x = Math.max(0, wc.x); x < Math.min(L.aw, wc.x + 12); x++) {
              const v = water[y * L.aw + x];
              if (v === 2) {
                px(x, y, P.tuft); // wet sand
                continue;
              }
              if (v !== 1) continue;
              const edge = !isW(x - 1, y) || !isW(x + 1, y) || !isW(x, y - 1) || !isW(x, y + 1);
              px(x, y, edge ? P.foam : hash(x, y, 41) < 0.12 ? P.waterDeep : P.water);
            }
          }
        }
        fx.water = waterCells;
        fx.waterMask = water;
      }

      placeAnimals(true);

      return { canvas: c, fx };
    }

    /* -- things that move: animals, weather, windmills, lights -- */

    function drawFx(L, t) {
      const fx = L.fx;
      const px = (x, y, col) => {
        g.fillStyle = col;
        g.fillRect(x, y, 1, 1);
      };

      // glints on the water
      if (fx.waterMask) {
        fx.water.forEach((wc, i) => {
          const ph = Math.floor(t / 320 + i * 3) % 10;
          if (ph > 3) return;
          const x = wc.x + 3 + ((i * 5 + ph * 2) % 6);
          const y = wc.y + 3 + (i % 3) * 2;
          if (x >= 0 && x < L.aw && fx.waterMask[y * L.aw + x] === 1) {
            px(x, y, wc.P.foam);
            if (ph === 1 || ph === 2) px(x + 1, y, wc.P.foam);
          }
        });
      }

      // windmill sails
      for (const sp of fx.spinners) {
        // four sails turning slowly: a dark spar with a two-pixel cloth on its trailing side
        const a = (Math.floor(t / 140) % 12) * (Math.PI / 6);
        const sail = sp.future ? sp.P.mute : sp.P.wall;
        for (let k = 0; k < 4; k++) {
          const ang = a + (k * Math.PI) / 2;
          const cx = Math.cos(ang);
          const cy = Math.sin(ang);
          for (let i = 3; i <= sp.len; i++) {
            for (const o of [1, 2]) px(Math.round(sp.x + cx * i - cy * o), Math.round(sp.y + cy * i + cx * o), sail);
          }
          for (let i = 1; i <= sp.len; i++) px(Math.round(sp.x + cx * i), Math.round(sp.y + cy * i), sp.P.k);
        }
        px(sp.x, sp.y, sp.P.k);
      }

      // lighthouse beams sweep at dusk
      for (const bm of fx.beams) {
        const a = (t / 1000) * 1.3;
        const dir = Math.cos(a);
        g.fillStyle = 'rgba(255, 228, 140, 0.32)';
        for (let i = 2; i < 26; i++) {
          const spread = Math.floor(i / 5);
          g.fillRect(Math.round(bm.x + dir * i), bm.y - spread, 1, spread * 2 + 1);
        }
      }

      // street lamps glow
      for (const lp of fx.lamps) {
        const flick = Math.sin(t / 230 + lp.x) > 0.92 ? 0.12 : 0.24;
        g.fillStyle = 'rgba(255, 224, 138, ' + flick + ')';
        g.fillRect(lp.x - 3, lp.y - 2, 7, 5);
        g.fillRect(lp.x - 2, lp.y - 3, 5, 7);
      }

      // fireflies
      for (const ff of fx.fireflies) {
        const n = Math.max(2, Math.round((ff.to - ff.from) / 45));
        for (let i = 0; i < n; i++) {
          const s0 = hash(ff.from, i, 61);
          if (Math.sin(t / 650 + s0 * 40) < 0.35) continue;
          const x = Math.round(s0 * L.aw + 5 * Math.sin(t / 1300 + s0 * 9));
          const y = Math.round(ff.from + hash(ff.from, i, 63) * (ff.to - ff.from) + 3 * Math.cos(t / 1700 + s0 * 7));
          px(x, y, '#fff3a0');
        }
      }

      // animals
      for (const an of fx.animals) drawAnimal(an, t, L);

      // weather
      for (const wx of fx.weather) {
        const H = wx.to - wx.from;
        if (wx.kind === 'snow') {
          const n = Math.round((L.aw * H) / 380);
          for (let i = 0; i < n; i++) {
            const s0 = hash(wx.from, i, 71);
            const y = wx.from + ((hash(wx.from, i, 73) * H + (t / 1000) * (6 + s0 * 6)) % H);
            const x = Math.round(s0 * L.aw + 2.5 * Math.sin(t / 900 + s0 * 20)) % L.aw;
            const col = theme === 'dark' ? '#cfe0ff' : '#ffffff';
            px(x, Math.round(y), col);
            if (s0 > 0.82) {
              px(x - 1, Math.round(y), col);
              px(x, Math.round(y) - 1, col);
            }
          }
        } else if (wx.kind === 'leaves') {
          const n = Math.round((L.aw * H) / 1100);
          for (let i = 0; i < n; i++) {
            const s0 = hash(wx.from, i, 75);
            const y = wx.from + ((hash(wx.from, i, 77) * H + (t / 1000) * (4 + s0 * 4)) % H);
            const x = Math.round(s0 * L.aw + 5 * Math.sin(t / 700 + s0 * 30)) % L.aw;
            const pair = wx.P.leafAlt[Math.floor(s0 * wx.P.leafAlt.length)];
            px(x, Math.round(y), pair[0]);
            px(x + (Math.sin(t / 300 + i) > 0 ? 1 : -1), Math.round(y) + 1, pair[1]);
          }
        }
      }
    }

    function drawAnimal(an, t, L) {
      const A = an.A;
      const ph = an.seed;
      let x = an.x;
      let y = an.y;
      let frame = 0;
      let left = false;
      if (A.kind === 'walker' || A.kind === 'hopper' || A.kind === 'darter') {
        const move = (A.range / A.speed) * 1000;
        const p1 = (A.kind === 'darter' ? 2200 : 1300) + ph * 2200;
        const p2 = (A.kind === 'darter' ? 2600 : 1600) + (1 - ph) * 2000;
        const T = move * 2 + p1 + p2;
        const u = (t + ph * T) % T;
        let moving = true;
        let off;
        if (u < move) off = (u / move) * A.range;
        else if (u < move + p1) {
          off = A.range;
          moving = false;
        } else if (u < move * 2 + p1) {
          off = A.range - ((u - move - p1) / move) * A.range;
          left = true;
        } else {
          off = 0;
          moving = false;
          left = true;
        }
        x += Math.round(off);
        if (moving) {
          if (A.kind === 'hopper') {
            const hop = Math.abs(Math.sin((u / 190) * Math.PI));
            y -= Math.round(hop * 3);
            frame = hop > 0.35 ? 1 : 0;
          } else {
            frame = Math.floor(t / (A.kind === 'darter' ? 70 : A.waddle ? 220 : 150)) % 2;
            if (A.waddle) y -= frame;
          }
        } else if (A.peck) frame = Math.floor(t / 420 + ph * 5) % 3 === 0 ? 1 : 0;
      } else if (A.kind === 'flyer') {
        x = Math.round(an.x + A.range * Math.sin(t / 1600 + ph * 6));
        y = Math.round(an.y + 6 * Math.sin(t / 1000 + ph * 4));
        frame = Math.floor(t / 120) % 2;
        left = Math.cos(t / 1600 + ph * 6) < 0;
      } else if (A.kind === 'glider' || A.kind === 'roller') {
        const span = L.aw + 30;
        const p = ((t / 1000) * A.speed + ph * span) % span;
        left = ph < 0.5;
        x = Math.round(left ? L.aw + 15 - p : p - 15);
        if (A.kind === 'glider') {
          y = Math.round(an.y + 2 * Math.sin(t / 800 + ph * 3));
          frame = Math.floor(t / 280) % 2;
        } else {
          y = an.y - Math.round(Math.abs(Math.sin(p / 6)) * 2);
          frame = Math.floor(p / 4) % 2;
        }
      } else if (A.kind === 'jumper') {
        const T = 3200 + ph * 3000;
        const u = (t + ph * T) % T;
        if (u > 760) return;
        const q = u / 760;
        left = ph < 0.5;
        x = Math.round(an.x + (left ? 5 - q * 10 : q * 10 - 5)) - 3;
        y = Math.round(an.y - Math.sin(q * Math.PI) * 7) - 1;
        if (q < 0.18 || q > 0.82) {
          g.fillStyle = an.P.foam;
          const sx = Math.round(an.x + (left ? (q < 0.5 ? 5 : -5) : q < 0.5 ? -5 : 5));
          g.fillRect(sx - 1, an.y, 1, 1);
          g.fillRect(sx + 1, an.y, 1, 1);
          g.fillRect(sx, an.y - 1, 1, 1);
        }
      }
      const rows = A.frames[Math.min(frame, A.frames.length - 1)];
      if (A.kind !== 'flyer' && A.kind !== 'glider') {
        g.fillStyle = an.P.shadow;
        g.fillRect(x + 1, an.y + an.h, an.w - 2, 1);
      }
      blit(g, rows, x, y, an.colors, left && !A.sideways);
    }

    /* -- labels (DOM over the canvas) -- */

    function renderLabels(L) {
      labels.textContent = '';
      for (const sg of L.signs) {
        const sign = el('button', 'rm-sign');
        sign.style.top = sg.y * S + 'px';
        sign.style.height = sg.h * S - 6 + 'px';
        const done = sg.phase.steps.filter((x) => x.state === 'done').length;
        sign.appendChild(el('span', 'rm-sign-t', sg.phase.title));
        if (payload.plan.checkboxes) sign.appendChild(el('span', 'rm-sign-n', done + '/' + sg.phase.steps.length));
        sign.title = sg.phase.title;
        sign.addEventListener('click', () => opts.onOpen && opts.onOpen(payload.file, sg.phase.line));
        labels.appendChild(sign);
      }
      for (const n of L.nodes) {
        if (!n.label) continue;
        const b = el('button', 'rm-label');
        b.style.left = n.label.x * S + 'px';
        b.style.width = n.label.w * S + 'px';
        b.style.top = (n.y - 13) * S + 'px';
        if (n.kind === 'home') {
          b.classList.add('home');
          b.appendChild(el('span', 'rm-label-t', payload && payload.plan ? 'start' : 'home'));
          b.disabled = true;
        } else {
          const state = !payload.plan.checkboxes ? 'plain' : n.idx === L.cur ? 'cur' : n.st.state;
          b.classList.add(state);
          const mark = state === 'done' ? '✓' : state === 'cur' ? '▶' : state === 'doing' ? '▶' : String(n.idx + 1);
          b.appendChild(el('span', 'rm-label-n', mark));
          b.appendChild(el('span', 'rm-label-t', n.st.text));
          b.title = n.idx + 1 + '. ' + n.st.text;
          b.addEventListener('click', () => opts.onOpen && opts.onOpen(payload.file, n.st.line));
        }
        labels.appendChild(b);
      }
      const goal = L.nodes[L.nodes.length - 1];
      if (goal.kind === 'goal' && goal.cleared) {
        const g2 = el('div', 'rm-goal', 'plan complete!');
        g2.style.top = (goal.starY - 10) * S + 'px';
        labels.appendChild(g2);
      }
    }

    /* -- the dialog box under the map -- */

    function renderBox() {
      box.textContent = '';
      const line = (text, cls) => box.appendChild(el('div', 'rm-line' + (cls ? ' ' + cls : ''), text));
      const doing = todos.find((t) => t.status === 'in_progress');
      if (!payload || !payload.plan) {
        line('No plan yet.');
        line('Press ✦ plan under the chat to draft one. It will be saved as ' + ((payload && payload.pattern) || 'Plan-*.md') + '.', 'soft');
        return;
      }
      if (doing) {
        line('▶ ' + (doing.activeForm || doing.content || 'working'), 'now');
        const d = todos.filter((t) => t.status === 'completed').length;
        line('todos ' + d + '/' + todos.length, 'soft');
        return;
      }
      if (!payload.plan.checkboxes) {
        line('No "- [ ]" steps in this plan, so progress is not tracked.');
        line('Ask Claude to turn its phases into checkbox steps.', 'soft');
        return;
      }
      const all = steps();
      const cur = currentStep();
      if (cur >= all.length) {
        line('Every step is checked off. ✦');
        return;
      }
      line((running ? 'On the way: ' : 'Next stop: ') + all[cur].st.text, running ? 'now' : '');
    }

    /* -- painting -- */

    function frameKey() {
      return JSON.stringify([payload && payload.rel, payload && payload.plan, theme]);
    }

    function relayout() {
      dirty = false;
      const W = map.clientWidth;
      if (!W) return;
      const aw = Math.max(80, Math.floor(W / S));
      const L = buildLayout(aw);
      const prev = layout;
      layout = L;
      const drawn = drawScene(L);
      scene = drawn.canvas;
      L.fx = drawn.fx;
      wrap.dataset.animals = drawn.fx.animals.map((x) => x.type).join(' '); // for tests / devtools
      canvas.width = L.aw;
      canvas.height = L.ah;
      canvas.style.width = L.aw * S + 'px';
      canvas.style.height = L.ah * S + 'px';
      labels.style.width = L.aw * S + 'px';
      labels.style.height = L.ah * S + 'px';
      map.style.background = Art.palette(L.bands[L.bands.length - 1].biome, theme).ground;
      renderLabels(L);

      // walk from where we were (same plan) or appear at the spot
      const target = L.cum[L.at.stand !== undefined ? L.at.stand : L.at.pt];
      const samePlan = prev && kid.placed && prev.key === (payload && payload.rel);
      L.key = payload && payload.rel;
      if (samePlan && prev.at !== undefined) {
        // carry the traveller over by the node it stood at
        const from = prev.at.kind === 'town' ? L.nodes.find((n) => n.kind === 'town' && n.idx === prev.at.idx) : null;
        const fromD = from ? L.cum[from.pt] : prev.at.kind === 'home' ? 0 : L.cum[L.cum.length - 1];
        if (fromD !== target && !reduceMotion()) {
          kid.from = fromD;
          kid.d = fromD;
          kid.target = target;
          kid.t0 = performance.now();
          kid.dur = Math.min(MAX_WALK_MS, (Math.abs(target - fromD) / WALK) * 1000);
          kick();
          follow(true);
          return;
        }
      }
      kid.d = kid.target = target;
      kid.dur = 0;
      kid.placed = true;
      paint(performance.now());
      follow(false);
      kick();
    }

    function paint(now) {
      if (!layout || !scene) return;
      const L = layout;
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, L.aw, L.ah);
      g.drawImage(scene, 0, 0);
      if (L.fx) drawFx(L, reduceMotion() ? 0 : now);
      const walking = kid.dur > 0;
      const p = pointAt(L, kid.d);
      const P = Art.palette(bandAt(L, p.y).biome, theme);
      const colors = KID[theme];
      let dir = walking ? p.dir : 'down';
      // stepping: alternate feet every few px walked, or slowly in place while Claude works
      const phase = walking ? Math.floor(kid.d / 5) % 4 : running && !reduceMotion() ? Math.floor(now / 260) % 4 : 0;
      const x = p.x - 5;
      const y = p.y - 4; // feet just below the line: in front of a cottage's door
      g.fillStyle = P.shadow;
      g.fillRect(x + 2, y + 14, 6, 1);
      if (dir === 'left' || dir === 'right') {
        blit(g, phase % 2 ? KID_SIDE_WALK : KID_SIDE, x, y - (phase % 2 ? 1 : 0), colors, dir === 'left');
      } else {
        const rows = phase === 1 ? KID_DOWN_WALK : phase === 3 ? mirror(KID_DOWN_WALK) : KID_DOWN;
        blit(g, rows, x, y - (phase % 2 ? 1 : 0), colors, false);
      }
      // a finished plan: its pet (or its egg, until it has hatched) stands beside the traveller
      const mine = L.at.kind === 'goal' && L.at.cleared && payload && payload.plan ? petOf(payload) : null;
      if (mine && !walking && window.StarbitYard) {
        const A = ANIMALS[mine.species];
        const t = reduceMotion() ? 0 : now;
        if (!mine.named) {
          const wob = Math.floor(t / 160) % 8 < 2 ? (Math.floor(t / 80) % 2 ? 1 : -1) : 0;
          g.fillStyle = P.shadow;
          g.fillRect(x + 13, y + 14, 6, 1);
          window.StarbitYard.drawEgg(g, mine, x + 12 + wob, y + 7, false, P);
        } else if (A) {
          const w = A.frames[0][0].length;
          const h = A.frames[0].length;
          const fly = A.kind === 'flyer' || A.kind === 'glider';
          const bob = fly ? 4 + Math.round(Math.sin(t / 400) * 2) : Math.floor(t / 900) % 4 === 0 ? 1 : 0;
          g.fillStyle = P.shadow;
          g.fillRect(x + 13, y + 14, w - 2, 1);
          window.StarbitYard.drawPet(g, mine, 0, x + 12, y + 14 - h - bob, true, t, P);
        }
      }
      // a sparkle over the traveller while Claude is working
      if (running && !walking && !reduceMotion()) {
        const tw = Math.floor(now / 200) % 6;
        g.fillStyle = P.star;
        const sx = x + 11;
        const sy = y - 2 - (tw % 3);
        if (tw < 4) {
          g.fillRect(sx, sy, 1, 1);
          if (tw % 2) {
            g.fillRect(sx - 1, sy, 3, 1);
            g.fillRect(sx, sy - 1, 1, 3);
          }
        }
      }
    }

    // the pet earned on this plan, if any
    function petOf(p) {
      for (let i = pets.length - 1; i >= 0; i--) {
        const x = pets[i];
        if (x.plan && x.plan.rel === p.rel && x.plan.title === p.plan.title) return x;
      }
      return null;
    }

    function step(now) {
      raf = 0;
      if (!visible || !layout) return;
      let draw = now - lastPaint >= AMBIENT_MS; // animals and weather tick at a handheld's pace
      if (kid.dur > 0) {
        const t = Math.min(1, (now - kid.t0) / kid.dur);
        kid.d = kid.from + (kid.target - kid.from) * t;
        if (t >= 1) {
          kid.d = kid.target;
          kid.dur = 0;
          kid.placed = true;
        }
        follow(false);
        draw = true; // the walk itself runs smooth
      }
      if (draw) {
        lastPaint = now;
        paint(now);
      }
      if (animating()) raf = requestAnimationFrame(step);
    }

    // anything on the map that moves (the scene is otherwise a still picture)
    function animating() {
      return kid.dur > 0 || (!reduceMotion() && (running || !!(layout && layout.fx)));
    }

    function kick() {
      if (!raf && visible && animating()) raf = requestAnimationFrame(step);
    }

    // keep the traveller in view
    function follow(smooth) {
      if (!layout) return;
      const p = pointAt(layout, kid.dur > 0 ? kid.target : kid.d);
      const y = p.y * S;
      const top = map.scrollTop;
      const h = map.clientHeight;
      if (!h) return;
      if (y < top + 50 || y > top + h - 50) {
        const to = Math.max(0, y - h / 2);
        if (smooth && !reduceMotion() && typeof map.scrollTo === 'function') map.scrollTo({ top: to, behavior: 'smooth' });
        else map.scrollTop = to;
      }
    }

    function renderHead() {
      const plan = payload && payload.plan;
      const { done, total } = counts();
      sub.textContent = plan && plan.checkboxes ? done + ' / ' + total : '';
      titleBtn.textContent = plan ? plan.title : 'no plan yet';
      titleBtn.disabled = !plan;
      titleBtn.title = payload && payload.rel ? 'Open ' + payload.rel : '';
      fileName.textContent = payload && payload.rel ? payload.rel : (payload && payload.pattern) || 'Plan-*.md';
      cycle.hidden = !(payload && payload.files && payload.files.length > 1);
      if (!cycle.hidden) cycle.title = 'Show the next plan file (' + payload.files.length + ' match ' + payload.pattern + ')';
      bar.hidden = !(plan && plan.checkboxes && total);
      fill.style.width = total ? (done / total) * 100 + '%' : '0';
    }

    function render() {
      if (!visible) {
        dirty = true;
        return;
      }
      renderHead();
      renderBox();
      const key = frameKey();
      if (dirty || key !== lastKey || !layout || layout.aw !== Math.max(80, Math.floor(map.clientWidth / S))) {
        lastKey = key;
        relayout();
      }
    }

    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(() => {
        if (!visible || !layout) return;
        if (layout.aw !== Math.max(80, Math.floor(map.clientWidth / S))) relayout();
      }).observe(map);
    }

    return {
      setPlan(p) {
        payload = p && typeof p === 'object' ? p : null;
        render();
      },
      setTodos(list, isRunning) {
        todos = Array.isArray(list) ? list : [];
        const was = running;
        running = !!isRunning;
        if (!visible) return;
        renderBox();
        if (running !== was) {
          if (running) kick();
          else paint(performance.now());
        }
      },
      setPets(list) {
        pets = Array.isArray(list) ? list : [];
        if (visible && layout) paint(performance.now());
      },
      setTheme(mode) {
        theme = mode === 'dark' ? 'dark' : 'light';
        dirty = true;
        render();
      },
      setVisible(on) {
        if (visible === on) return;
        visible = on;
        if (on) {
          dirty = true;
          render();
          kick();
        } else if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
      },
      /** current plan info, for the composer templates */
      info() {
        const all = steps();
        const cur = currentStep();
        return {
          pattern: (payload && payload.pattern) || 'Plan-*.md',
          rel: payload && payload.rel,
          step: cur >= 0 && cur < all.length ? all[cur].st.text : ''
        };
      }
    };
  }

  window.StarbitRoadmap = { mount };
})();
