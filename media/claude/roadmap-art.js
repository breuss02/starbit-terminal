/* Roadmap art: biomes, buildings, city landmarks, scenery and animals for
   the roadmap rail (roadmap.js does layout, labels and the clock). All
   original pixel art: one character = one art pixel, '.' = clear, the
   letters are looked up in a colour map when the sprite is blitted.

   A plan travels through more biomes the longer it is:
     meadow → forest → autumn → coast → desert → snow
   Each biome brings its own ground, path, trees, houses, a landmark for its
   cities (phase ends), animals that wander about, and sometimes weather.
   Dark theme = the same world at dusk: every colour is pulled toward a
   night blue, and windows, lamps and the lighthouse light up. */
(function () {
  const OUTLINE = '#2e3440';
  const NIGHT = '#1b2440';

  /* ---- colour helpers ----------------------------------------------- */

  function mix(a, b, t) {
    const pa = parseInt(a.slice(1), 16);
    const pb = parseInt(b.slice(1), 16);
    const ch = (s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
    return '#' + ((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1);
  }

  function hash(x, y, seed) {
    let h = (x * 374761393 + y * 668265263 + (seed || 0) * 2246822519) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function mirror(rows) {
    return rows.map((r) => r.split('').reverse().join(''));
  }

  function blit(g, rows, x, y, colors, flip) {
    const src = flip ? mirror(rows) : rows;
    for (let j = 0; j < src.length; j++) {
      const row = src[j];
      for (let i = 0; i < row.length; i++) {
        const c = colors[row[i]];
        if (!c) continue;
        g.fillStyle = c;
        g.fillRect(x + i, y + j, 1, 1);
      }
    }
  }

  /** a colour map with every colour but the outline pulled toward grey (not yet reached) */
  function muted(colors, grey) {
    const out = {};
    for (const k in colors) out[k] = k === 'k' || !/^#/.test(colors[k]) ? colors[k] : mix(colors[k], grey, 0.5);
    return out;
  }

  /* ---- programmatic sprites ------------------------------------------ */

  function grid(w, h) {
    const g = [];
    for (let y = 0; y < h; y++) g.push(new Array(w).fill('.'));
    const b = {
      set(x, y, c) {
        if (x >= 0 && y >= 0 && x < w && y < h) g[y][x] = c;
      },
      fill(x, y, ww, hh, c) {
        for (let j = 0; j < hh; j++) for (let i = 0; i < ww; i++) b.set(x + i, y + j, c);
      },
      box(x, y, ww, hh, c) {
        b.fill(x, y, ww, hh, 'k');
        b.fill(x + 1, y + 1, ww - 2, hh - 2, c);
      },
      rows: () => g.map((r) => r.join(''))
    };
    return b;
  }

  // a round canopy (forest landmark)
  function bigTree() {
    const b = grid(22, 24);
    const cx = 10.5;
    const cy = 9;
    for (let y = 0; y < 19; y++) {
      for (let x = 0; x < 22; x++) {
        const d = Math.hypot(x - cx, (y - cy) * 1.08);
        if (d <= 9.6) b.set(x, y, d > 8.7 ? 'k' : hash(x, y, 5) < 0.16 ? 'l' : 'L');
      }
    }
    b.box(7, 15, 8, 9, 'T');
    b.box(9, 18, 4, 6, 'd');
    b.set(8, 17, 't');
    b.set(13, 20, 't');
    b.fill(15, 9, 3, 2, 'g'); // a window in the leaves
    b.set(14, 9, 'k');
    b.set(18, 9, 'k');
    b.fill(14, 8, 5, 1, 'k');
    b.fill(14, 11, 5, 1, 'k');
    return b.rows();
  }

  // a stepped temple (desert landmark)
  function pyramid() {
    const b = grid(24, 15);
    for (let i = 0; i < 14; i++) {
      const half = i + 1;
      const x0 = 12 - half;
      b.fill(x0, i, half * 2, 1, i % 3 === 2 ? 'a' : 'A');
      b.set(x0, i, 'k');
      b.set(x0 + half * 2 - 1, i, 'k');
    }
    b.fill(10, 0, 4, 1, 'k');
    b.fill(0, 14, 24, 1, 'k');
    b.box(9, 8, 6, 7, 'd');
    b.fill(10, 4, 4, 2, 'g');
    b.set(9, 4, 'k');
    b.set(14, 4, 'k');
    return b.rows();
  }

  // a castle for the plan's goal
  function castle() {
    const b = grid(28, 24);
    // side towers with merlons
    for (const x0 of [0, 20]) {
      for (let i = 0; i < 8; i += 3) b.box(x0 + i, 5, 3, 3, 'S');
      b.box(x0, 7, 8, 17, 'S');
      b.fill(x0 + 3, 10, 2, 3, 'g');
      b.fill(x0 + 3, 16, 2, 3, 'g');
      b.fill(x0 + 1, 20, 6, 1, 's');
    }
    // the keep
    for (let i = 0; i < 14; i += 3) b.box(7 + i, 2, 3, 3, 'S');
    b.box(7, 4, 14, 20, 'S');
    b.fill(8, 9, 12, 1, 's');
    b.fill(9, 6, 2, 2, 'g');
    b.fill(17, 6, 2, 2, 'g');
    b.box(10, 14, 8, 10, 'd');
    b.fill(11, 15, 6, 1, 'D');
    b.set(10, 14, 'S');
    b.set(17, 14, 'S');
    // flags
    b.fill(3, 0, 1, 5, 'k');
    b.fill(4, 0, 3, 2, 'F');
    b.fill(24, 0, 1, 5, 'k');
    b.fill(25, 0, 3, 2, 'F');
    return b.rows();
  }

  /* ---- hand-drawn sprites -------------------------------------------- */

  const SPR = {
    // houses: 16 × 13, the door's bottom at the centre of the last row
    cottage: [
      '......kkkk......',
      '....kkRRRRkk....',
      '..kkRRRRRRRRkk..',
      '.kRRRRRRRRRRRRk.',
      'kRRRRRRRRRRRRRRk',
      'krrrrrrrrrrrrrrk',
      '.kWWWWWWWWWWWWk.',
      '.kWggWWWWWWggWk.',
      '.kWggWWWWWWggWk.',
      '.kWWWWWkkWWWWWk.',
      '.kwwwwkddkwwwwk.',
      '.kwwwwkddkwwwwk.',
      '.kkkkkkkkkkkkkk.'
    ],
    barn: [
      '......kkkk......',
      '....kkGGGGkk....',
      '..kkGGGGGGGGkk..',
      '.kGGGGGGGGGGGGk.',
      'kggggggggggggggk',
      '.kBBBBBBBBBBBBk.',
      '.kBBBBkWWkBBBBk.',
      '.kBBBBknnkBBBBk.',
      '.kBBBBBBBBBBBBk.',
      '.kBBBkkkkkkBBBk.',
      '.kBBBkWddWkBBBk.',
      '.kBBBkdWWdkBBBk.',
      '.kkkkkkkkkkkkkk.'
    ],
    windmill: [
      '......kkkk......',
      '.....kRRRRk.....',
      '....kRRRRRRk....',
      '....kkkkkkkk....',
      '....kWWWWWWk....',
      '....kWWggWWk....',
      '...kWWWggWWWk...',
      '...kWWWWWWWWk...',
      '...kwWWWWWWwk...',
      '..kWWWWkkWWWWk..',
      '..kwWWkddkWWwk..',
      '..kWWWkddkWWWk..',
      '..kkkkkkkkkkkk..'
    ],
    cabin: [
      '......kkkk......',
      '....kkGGGGkk....',
      '..kkGGGGGGGGkk..',
      '.kGGGGGGGGGGGGk.',
      'kGGGGGGGGGGGGGGk',
      'kggggggggggggggk',
      '.kLLLLLLLLLLLLk.',
      '.klggllllllgglk.',
      '.kLggLLLLLLggLk.',
      '.klllllkklllllk.',
      '.kLLLLkddkLLLLk.',
      '.kllllkddkllllk.',
      '.kkkkkkkkkkkkkk.'
    ],
    hut: [
      '.......kk.......',
      '.....kkTTkk.....',
      '...kkTTTTTTkk...',
      '.kkTTTTTTTTTTkk.',
      'kTtTtTtTtTtTtTtk',
      'kkkkkkkkkkkkkkkk',
      '.kSWSWSWSWSWSWk.',
      '.kSggSWSWSggSWk.',
      '.kSggSWSWSggSWk.',
      '.kSWSWSkkWSWSWk.',
      '.kSWSWkddkSWSWk.',
      '.kkkkkkddkkkkkk.',
      '..kk...dd...kk..'
    ],
    adobe: [
      '................',
      '................',
      '.kkkkkkkkkkkkkk.',
      'kbAAbAAAAAAbAAbk',
      '.kaaaaaaaaaaaak.',
      '.kAAAAAAAAAAAAk.',
      '.kAAggAAAAggAAk.',
      '.kAAggAAAAggAAk.',
      '.kAAAAAAAAAAAAk.',
      '.kAAAAAkkAAAAAk.',
      '.kaAAAkddkAAAak.',
      '.kaAAAkddkAAAak.',
      '.kkkkkkkkkkkkkk.'
    ],
    tent: [
      '.......kk.......',
      '......kTTk......',
      '.....kTTttk.....',
      '....kTTTttTk....',
      '....kTTTttTk....',
      '...kTTTTttTTk...',
      '...kTTTkkTTTk...',
      '..kTTTkddkTTTk..',
      '..kTTTkddkTTTk..',
      '.kTTTkddddkTTTk.',
      '.kTTTkddddkTTTk.',
      'kTTTTkddddkTTTTk',
      'kkkkkkkkkkkkkkkk'
    ],
    igloo: [
      '................',
      '................',
      '.....kkkkkk.....',
      '...kkWWWWWWkk...',
      '..kWWWiWWWiWWk..',
      '.kWWWWWWWWWWWWk.',
      '.kiiiiiiiiiiiik.',
      'kWWWiWWWWWWiWWWk',
      'kWWWWWkkkkWWWWWk',
      'kiiiikddddkiiiik',
      'kWWWkddddddkWWWk',
      'kWWWkddddddkWWWk',
      'kkkkkkkkkkkkkkkk'
    ],

    // landmarks (city centres), door at the bottom centre
    tower: [
      '...kkkkkkkk...',
      '..kSSSSSSSSk..',
      '..kssssssssk..',
      '...kSSSSSSk...',
      '...kSSggSSk...',
      '...kSSggSSk...',
      '...kSSSSSSk...',
      '...kSsSSsSk...',
      '...kSSSSSSk...',
      '..kSSSSSSSSk..',
      '..kSSSkkSSSk..',
      '..kSSkddkSSk..',
      '..kSSkddkSSk..',
      '.kkkkkkkkkkkk.'
    ],
    lighthouse: [
      '...kkkk...',
      '..kYYYYk..',
      '..kkkkkk..',
      '...kRRk...',
      '...kWWk...',
      '..kRRRRk..',
      '..kWWWWk..',
      '..kRRRRk..',
      '..kWWWWk..',
      '..kRRRRk..',
      '.kWWWWWWk.',
      '.kRRRRRRk.',
      '.kWWkkWWk.',
      '.kWkddkWk.',
      'kkkkkkkkkk'
    ],
    bigtree: bigTree(),
    pyramid: pyramid(),
    castle: castle(),

    // scenery
    tree: [
      '....kkkk....',
      '..kkLLLLkk..',
      '.kLLlLLLLLk.',
      'kLLllLLLlLLk',
      'kLLLLLLLLLLk',
      'kLlLLLLLLlLk',
      '.kLLLLLLLLk.',
      '..kkLLLLkk..',
      '....kTTk....',
      '....kTTk....',
      '.....kk.....'
    ],
    pine: [
      '.....k.....',
      '....kLk....',
      '....klk....',
      '...kLlLk...',
      '...kLLLk...',
      '..kLlLLLk..',
      '..kkLLlkk..',
      '..kLLLLLk..',
      '.kLlLLLlLk.',
      '.kLLLLLLLk.',
      'kLLlLLLLlLk',
      'kkkkLLLkkkk',
      '....kTk....',
      '....kkk....'
    ],
    bush: ['..kkkk..', '.kLLlLk.', 'kLlLLLLk', 'kLLLLlLk', '.kkkkkk.'],
    rock: ['..kkk..', '.kRRhk.', 'kRRRRhk', 'kRRRRRk', '.kkkkk.'],
    mushroom: ['.kkk.', 'kMwMk', 'kMMMk', '.kWk.', '.kkk.'],
    pumpkin: ['..kGk..', '.kkkkk.', 'kOoOoOk', 'kOoOoOk', '.kkkkk.'],
    palm: [
      '...kkk.kkk...',
      '..kLLLkLLLk..',
      '.kLLlLLLlLLk.',
      'kLLkkLLLkkLLk',
      'kLk.ckTkc.kLk',
      'kk...kTk...kk',
      '.....kTk.....',
      '......kTk....',
      '......kTk....',
      '.....kTk.....',
      '.....kTk.....',
      '....kkkkk....'
    ],
    cactus: [
      '...kkk...',
      '..kCcCk..',
      '.kkCCCk..',
      'kCkCcCkk.',
      'kCkCCCkCk',
      'kCCCcCkCk',
      '.kkCCCCCk',
      '..kCcCkk.',
      '..kCCCk..',
      '..kCcCk..',
      '.kkkkkkk.'
    ],
    skull: ['.kkk.', 'kWWWk', 'kkWkk', '.kWk.', '.....'],
    ice: ['..kkkkkk..', '.kIIIhIIk.', 'kIIhIIIIIk', 'kIIIIIhIIk', '.kIIIIIIk.', '..kkkkkk..'],
    snowman: ['..kkk..', '.kWWWk.', '.kWkWk.', '..kOk..', '.kWWWk.', 'kWWkWWk', 'kWWWWWk', 'kWWkWWk', '.kkkkk.'],
    flag: ['kYY.', 'kYYY', 'kYY.', 'k...', 'k...'],
    star: [
      '.....k.....',
      '....kYk....',
      '....kYk....',
      'kkkkYYYkkkk',
      'kYYYYhYYYYk',
      '.kYYhhYYYk.',
      '..kYYYYYk..',
      '..kYYkYYk..',
      '.kYYk.kYYk.',
      '.kYk...kYk.',
      '.kk.....kk.'
    ],
    egg: ['..kkk..', '.kWWWk.', 'kWWsWWk', 'kWsWWWk', 'kWWWWsk', 'kWWWWWk', '.kkkkk.'],
    eggCrack: ['..kkk..', '.kWWWk.', 'kWkWkWk', 'kkWkWkk', 'kWWWWsk', 'kWWWWWk', '.kkkkk.'],
    signpost: ['kkkkkkk', 'kWWWWWk', 'kwwwwwk', 'kkkkkkk', '..kTk..', '..kTk..'],
    lamp: ['kYk', '.k.', '.k.', '.k.', 'kkk']
  };

  /* ---- animals (facing right; mirrored to face left) ----------------- */

  const ANIMALS = {
    squirrel: {
      kind: 'hopper', range: 18, speed: 12,
      frames: [
        ['.kkkk.....k.k.', 'kOOOOk...kOkOk', 'kOooOOk..kOOEk', '.kkkoOk.kOOOOk', '...kOOkkOOOkk.', '...kOOOOOOk...', '...kOOOWWOk...', '....kOkkOk....', '....kk..kk....'],
        ['.kkkk.....k.k.', 'kOOOOk...kOkOk', 'kOooOOk..kOOEk', '.kkkoOk.kOOOOk', '...kOOkkOOOkk.', '...kOOOOOOk...', '...kOOOWWOk...', '...kOk..kOk...', '...kk....kk...']
      ],
      colors: (P) => ({ k: P.k, O: '#c0703a', o: '#e8a86a', W: '#f4e2bc', E: P.k })
    },
    fennec: {
      kind: 'walker', range: 22, speed: 12,
      frames: [
        ['.........k...k.', '........kPk.kPk', '........kSkkkSk', '........kSSSSEk', 'kWSSkkkkkSSSSSk', 'kWSSSSSSSSSSkk.', '.kkSSSSSSSSk...', '...kk.k.kk.....'],
        ['.........k...k.', '........kPk.kPk', '........kSkkkSk', '........kSSSSEk', 'kWSSkkkkkSSSSSk', 'kWSSSSSSSSSSkk.', '.kkSSSSSSSSk...', '....kk.kk.k....']
      ],
      colors: (P) => ({ k: P.k, S: '#e9c48a', W: '#8a6a40', P: '#f4a6b8', E: P.k })
    },
    // water pets (the pet yard's lakes and ocean)
    duck: {
      kind: 'swimmer', range: 0, speed: 7,
      frames: [
        ['......kkk..', '.....kGGGk.', '.....kGEGYk', 'kk...kWWk..', 'kBBkkBBBBk.', 'kBBBBBBBBk.', '.kkkkkkkk..'],
        ['......kkk..', '.....kGGGk.', '.....kGEGYk', '.k...kWWk..', 'kBBkkBBBBk.', 'kBBBBBBBBk.', '.kkkkkkkk..']
      ],
      colors: (P) => ({ k: P.k, G: '#2f7d4a', E: P.k, Y: '#f5c84c', W: '#ffffff', B: '#a87a52' })
    },
    koi: {
      kind: 'swimmer', range: 0, speed: 9, dive: true,
      frames: [
        ['...kkkk..', 'k.kOOWOk.', 'OkOWOOOEk', 'k.kOOWOk.', '...kkkk..'],
        ['...kkkk..', '.kkOOWOk.', 'kOOWOOOEk', '.kkOOWOk.', '...kkkk..']
      ],
      colors: (P) => ({ k: P.k, O: '#f7941d', W: '#ffffff', E: P.k })
    },
    turtle: {
      kind: 'swimmer', range: 0, speed: 5,
      frames: [
        ['...kkkkk....', '..kGgGgGkkk.', '.kGgGgGgkSSk', 'kGGGGGGGkSEk', '.kSkkkkSkkk.', '..k....k....'],
        ['...kkkkk....', '..kGgGgGkkk.', '.kGgGgGgkSSk', 'kGGGGGGGkSEk', '.kkSkkSkkkk.', '...k..k.....']
      ],
      colors: (P) => ({ k: P.k, G: '#4f9a5a', g: '#2f7d4a', S: '#9fd08a', E: P.k })
    },
    dolphin: {
      kind: 'swimmer', range: 0, speed: 16, dive: true,
      frames: [
        ['.......kk.....', '......kBk.....', 'k...kkBBBkkk..', 'kBkkBBBBBBBEkk', 'kBBBBBWWWWBBBk', '.k..kkkkkkkk..'],
        ['.......kk.....', '......kBk.....', '....kkBBBkkk..', '.kkkBBBBBBBEkk', 'kBBBBBWWWWBBBk', 'k...kkkkkkkk..']
      ],
      colors: (P) => ({ k: P.k, B: '#6f9fd8', W: '#e8f2fb', E: P.k })
    },
    rabbit: {
      kind: 'hopper', range: 18, speed: 9,
      frames: [
        ['.....kk.', '....kWk.', '..kkkWWk', '.kWWWWEk', 'kWWWWWWk', '.kkkkkk.'],
        ['......kk', '.....kWk', '.kkkkWWk', 'kWWWWWEk', '.kWWWWk.', 'kk...kk.']
      ],
      colors: (P) => ({ k: P.k, W: P.fur || '#c9a27a', E: P.k })
    },
    hare: {
      kind: 'hopper', range: 20, speed: 11,
      frames: [
        ['.....kk.', '....kWk.', '..kkkWWk', '.kWWWWEk', 'kWWWWWWk', '.kkkkkk.'],
        ['......kk', '.....kWk', '.kkkkWWk', 'kWWWWWEk', '.kWWWWk.', 'kk...kk.']
      ],
      colors: (P) => ({ k: P.k, W: '#ffffff', E: P.k })
    },
    butterfly: {
      kind: 'flyer', range: 16, speed: 1,
      frames: [
        ['BB.BB', 'BBkBB', '.B.B.'],
        ['.BkB.', '.BkB.', '..k..']
      ],
      colors: (P, h) => ({ k: P.k, B: ['#ff9ec4', '#f7941d', '#7cc4f0', '#ffd84a'][Math.floor(h * 4)] })
    },
    bird: {
      kind: 'walker', range: 14, speed: 10, peck: true,
      frames: [
        ['.....kk..', '....kBEk.', 'kkkkBBBkY', '.kBBBBBk.', '..kk.k...'],
        ['.........', '.........', 'kkkk.kk..', '.kBBkBEk.', '..kkkBBkY']
      ],
      colors: (P) => ({ k: P.k, B: '#c0574f', E: P.k, Y: '#f5c84c' })
    },
    fox: {
      kind: 'walker', range: 26, speed: 14,
      frames: [
        ['..........k.k.', '.........kOkOk', '.kkk.....kOOEk', 'kWOOkkkkkOOOOk', 'kWOOOOOOOOOkk.', '.kkOOOOOOOk...', '...kk.k.kk....'],
        ['..........k.k.', '.........kOkOk', '.kkk.....kOOEk', 'kWOOkkkkkOOOOk', 'kWOOOOOOOOOkk.', '.kkOOOOOOOk...', '....kk.kk.k...']
      ],
      colors: (P) => ({ k: P.k, O: '#e8823a', W: '#fbf6ea', E: P.k })
    },
    hedgehog: {
      kind: 'walker', range: 16, speed: 6,
      frames: [
        ['..kkkkk....', '.kSsSsSkk..', 'kSsSsSkFFk.', 'kSSSSSkFEFk', '.kkkkkkFFk.', '..k.k..kk..'],
        ['..kkkkk....', '.kSsSsSkk..', 'kSsSsSkFFk.', 'kSSSSSkFEFk', '.kkkkkkFFk.', '...k.k.k...']
      ],
      colors: (P) => ({ k: P.k, S: '#8a6a4a', s: '#5e4630', F: '#e8c9a0', E: P.k })
    },
    crab: {
      kind: 'walker', range: 16, speed: 8, sideways: true,
      frames: [
        ['kk.....kk', 'kRk...kRk', '.kkRRRkk.', '.kRERERk.', '.kRRRRRk.', 'k.k...k.k'],
        ['.........', 'kk.....kk', 'kRkRRRkRk', '.kRERERk.', '.kRRRRRk.', '.k.k.k.k.']
      ],
      colors: (P) => ({ k: P.k, R: '#e0655c', E: '#ffffff' })
    },
    gull: {
      kind: 'glider', range: 0, speed: 16,
      frames: [
        ['k.......k', 'Wk.....kW', '.Wk.k.kW.', '..kWWWk..', '...kWk...'],
        ['.........', '.........', 'kWWkkkWWk', '.kkWWWkk.', '...kWk...']
      ],
      colors: (P) => ({ k: P.k, W: '#ffffff' })
    },
    fish: {
      kind: 'jumper', range: 0, speed: 0,
      frames: [['.kkk.k', 'kFFFkF', '.kkk.k']],
      colors: (P) => ({ k: P.k, F: '#f7941d' })
    },
    lizard: {
      kind: 'darter', range: 22, speed: 34,
      frames: [
        ['....k..k..', '....kGGkk.', 'kkkkGGGGEk', '....kGGkk.', '....k..k..'],
        ['...k....k.', '....kGGkk.', 'kkkkGGGGEk', '....kGGkk.', '...k....k.']
      ],
      colors: (P) => ({ k: P.k, G: '#5aa06a', E: '#ffffff' })
    },
    tumbleweed: {
      kind: 'roller', range: 0, speed: 18,
      frames: [
        ['..kkk..', '.kTkTk.', 'kTkTkTk', 'kkTkTkk', 'kTkTkTk', '.kTkTk.', '..kkk..'],
        ['..kkk..', '.kkTkk.', 'kTkTkTk', 'kTkkkTk', 'kTkTkTk', '.kkTkk.', '..kkk..']
      ],
      colors: (P) => ({ k: '#8a6a40', T: '#c9a06a' })
    },
    penguin: {
      kind: 'walker', range: 14, speed: 5, waddle: true,
      frames: [
        ['..kkk..', '.kKKKk.', '.kWkWk.', '.kWYWk.', 'kKWWWKk', 'kKWWWKk', '.kWWWk.', '.kkkkk.', '.Y...Y.'],
        ['..kkk..', '.kKKKk.', '.kWkWk.', '.kWYWk.', 'kKWWWKk', 'kKWWWKk', '.kWWWk.', '.kkkkk.', '..Y.Y..']
      ],
      colors: (P) => ({ k: P.k, K: '#3a4256', W: '#ffffff', Y: '#f7941d' })
    }
  };

  /* ---- biomes ---------------------------------------------------------- */

  const COMMON = {
    k: OUTLINE, trunk: '#8a5a34', wall: '#fbf6ea', wallSh: '#e1d6bf', glass: '#7cc4f0', door: '#6e4a2c',
    stone: '#d3d6de', stoneSh: '#a4aab8', star: '#f5c84c', starHi: '#fff1b0', starOff: '#c1c5ce', mute: '#c4c8d0',
    rock: '#a4aab8', rockHi: '#d3d6de', pave: '#d9d4c7', paveLine: '#b9b2a2', lampLit: '#ffe08a',
    shadow: 'rgba(30, 60, 30, 0.22)', flowers: ['#ffffff', '#ff9ec4', '#ffd84a']
  };

  const BIOMES = {
    meadow: {
      ground: '#93d58a', tuft: '#74bb6e', hi: '#b3e6a6', path: '#ecd39c', pathEdge: '#cfae72', pebble: '#d9bb82',
      leaf: '#3e9b57', leafHi: '#67c172', detail: 'flowers', fireflies: true,
      decor: [['tree', 0.48], ['bush', 0.12], ['rock', 0.04]],
      houses: ['cottage', 'cottage', 'barn', 'windmill'],
      landmark: 'tower', animals: ['rabbit', 'butterfly', 'rabbit', 'butterfly']
    },
    forest: {
      ground: '#6cb874', tuft: '#4f9a5a', hi: '#86c98a', path: '#c9a774', pathEdge: '#9c7a4b', pebble: '#b38f5e',
      leaf: '#2f7d4a', leafHi: '#4c9e5e', detail: 'mushrooms', fireflies: true, dense: true,
      decor: [['pine', 0.6], ['tree', 0.16], ['mushroom', 0.05]],
      houses: ['cabin', 'cabin', 'cottage'],
      landmark: 'bigtree', animals: ['fox', 'bird', 'bird', 'fox']
    },
    autumn: {
      ground: '#c8c272', tuft: '#a9a252', hi: '#e0da92', path: '#e3c58e', pathEdge: '#bb9860', pebble: '#cfae78',
      leaf: '#e0823a', leafHi: '#f5b65a', detail: 'leaves', weather: 'leaves', fireflies: true,
      leafAlt: [['#d0574f', '#ef8a6a'], ['#e8b830', '#f8dc6a'], ['#e0823a', '#f5b65a']],
      decor: [['tree', 0.42], ['bush', 0.06], ['pumpkin', 0.05]],
      houses: ['cottage', 'barn', 'windmill'],
      landmark: 'windmill', animals: ['hedgehog', 'squirrel', 'hedgehog', 'squirrel', 'bird']
    },
    coast: {
      ground: '#f2e2a8', tuft: '#e2cd8c', hi: '#fff4cf', path: '#b98a58', pathEdge: '#7d5634', pebble: '#a07444',
      plank: '#9a7046', water: '#5cc3e8', waterDeep: '#3fa4d6', foam: '#eafbff', leaf: '#3e9b57', leafHi: '#67c172',
      detail: 'shells',
      decor: [['palm', 0.28], ['water', 0.14], ['rock', 0.04]],
      houses: ['hut', 'hut', 'cottage'],
      landmark: 'lighthouse', animals: ['crab', 'crab', 'gull', 'fish', 'fish']
    },
    desert: {
      ground: '#f0c987', tuft: '#d9ad6c', hi: '#f9dfab', path: '#dcae70', pathEdge: '#b07e44', pebble: '#c69660',
      leaf: '#4fae5c', leafHi: '#3a8a48', detail: 'ripples',
      decor: [['cactus', 0.3], ['rock', 0.1], ['skull', 0.04]],
      houses: ['adobe', 'adobe', 'tent'],
      landmark: 'pyramid', animals: ['lizard', 'fennec', 'lizard', 'tumbleweed']
    },
    snow: {
      ground: '#eef4fb', tuft: '#d2deed', hi: '#ffffff', path: '#c3d2e6', pathEdge: '#9fb3cf', pebble: '#b2c3da',
      leaf: '#2f6f5e', leafHi: '#ffffff', detail: 'sparkle', weather: 'snow',
      decor: [['pine', 0.55], ['ice', 0.07], ['snowman', 0.03]],
      houses: ['igloo', 'igloo', 'cottage'],
      landmark: 'tower', icy: true, animals: ['penguin', 'penguin', 'hare']
    }
  };

  const ORDER = ['meadow', 'forest', 'autumn', 'coast', 'desert', 'snow'];

  /** The biomes a plan of `steps` steps walks through, in order. */
  function biomesFor(steps) {
    if (steps <= 5) return ['meadow'];
    if (steps <= 10) return ['meadow', 'forest'];
    if (steps <= 16) return ['meadow', 'forest', 'coast'];
    if (steps <= 22) return ['meadow', 'forest', 'coast', 'desert'];
    if (steps <= 30) return ['meadow', 'forest', 'coast', 'desert', 'snow'];
    return ORDER.slice();
  }

  // these stay bright at dusk
  const LIGHTS = new Set(['star', 'starHi', 'lampLit', 'foam']);

  const palCache = new Map();
  /** One biome's colours in a theme: dusk pulls everything toward night blue. */
  function palette(id, theme) {
    const key = id + '/' + theme;
    if (palCache.has(key)) return palCache.get(key);
    const base = Object.assign({}, COMMON, BIOMES[id] || BIOMES.meadow);
    const P = {};
    for (const k in base) {
      const v = base[k];
      const isCol = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
      if (theme !== 'dark' || LIGHTS.has(k)) P[k] = v;
      else if (isCol(v)) P[k] = mix(v, NIGHT, k === 'k' ? 0.3 : 0.42);
      // colour lists only (flowers, leafAlt); decor / houses / animals are names
      else if (k === 'flowers') P[k] = v.map((c) => mix(c, NIGHT, 0.42));
      else if (k === 'leafAlt') P[k] = v.map((pair) => pair.map((c) => mix(c, NIGHT, 0.42)));
      else P[k] = v;
    }
    if (theme === 'dark') {
      P.glass = '#ffd76a'; // lamplight in the windows
      P.shadow = 'rgba(0, 0, 0, 0.3)';
      P.mute = '#59607a';
      P.night = true;
    }
    P.id = id;
    palCache.set(key, P);
    return P;
  }

  /* ---- what to draw ------------------------------------------------------ */

  const ROOFS = [
    ['#e0655c', '#b8463f'],
    ['#2f9df4', '#2378bd'],
    ['#a86cc4', '#84509d'],
    ['#33b8c9', '#24909e'],
    ['#f7941d', '#c67312'],
    ['#ef7fae', '#c75d89']
  ];

  function roof(P, i) {
    const r = ROOFS[((i % ROOFS.length) + ROOFS.length) % ROOFS.length];
    return P.night ? r.map((c) => mix(c, NIGHT, 0.42)) : r;
  }

  /** A house sprite + colours. `kind` from the biome's list, `v` a 0..1 variant. */
  function house(kind, P, v, lit) {
    const g = lit ? P.glass : mix(P.glass, P.k, 0.45);
    const [R, r] = roof(P, Math.floor(v * 97));
    switch (kind) {
      case 'barn':
        return { rows: SPR.barn, colors: { k: P.k, G: shade(P, '#6b7280'), g: shade(P, '#525866'), B: shade(P, '#c44f45'), W: shade(P, '#fbf6ea'), d: P.door, n: g } };
      case 'windmill':
        return { rows: SPR.windmill, colors: { k: P.k, R, W: P.wall, w: P.wallSh, g, d: P.door }, blades: { x: 8, y: 2, len: 7 } };
      case 'cabin':
        return { rows: SPR.cabin, colors: { k: P.k, G: shade(P, '#5f8a4a'), g, L: shade(P, '#a0693a'), l: shade(P, '#7d4f2a'), d: P.door } };
      case 'hut':
        return { rows: SPR.hut, colors: { k: P.k, T: shade(P, '#e0b85a'), t: shade(P, '#b8913c'), S: shade(P, v < 0.5 ? '#5cc3e8' : '#ef7fae'), W: P.wall, g, d: P.door } };
      case 'adobe':
        return { rows: SPR.adobe, colors: { k: P.k, A: shade(P, '#e7a86a'), a: shade(P, '#c98a50'), b: P.trunk, g, d: P.door } };
      case 'tent':
        return { rows: SPR.tent, colors: { k: P.k, T: shade(P, '#f4e2bc'), t: shade(P, v < 0.5 ? '#d9805a' : '#5c9fd6'), d: shade(P, '#5a3c26') } };
      case 'igloo':
        return { rows: SPR.igloo, colors: { k: P.k, W: shade(P, '#f4f8ff'), i: shade(P, '#b9cbe2'), d: shade(P, '#3a4a66') } };
      default:
        if (P.id === 'snow') {
          // a cottage under snow
          return { rows: SPR.cottage, colors: { k: P.k, R: shade(P, '#ffffff'), r: shade(P, '#cfdcec'), W: shade(P, '#b07a4a'), w: shade(P, '#8a5a34'), g, d: P.door } };
        }
        return { rows: SPR.cottage, colors: { k: P.k, R, r, W: P.wall, w: P.wallSh, g, d: P.door } };
    }
  }

  function shade(P, c) {
    return P.night ? mix(c, NIGHT, 0.42) : c;
  }

  /** A city's centre piece for this biome (or the castle for the goal). */
  function landmark(kind, P, lit) {
    const g = lit ? P.glass : mix(P.glass, P.k, 0.45);
    switch (kind) {
      case 'lighthouse':
        return { rows: SPR.lighthouse, colors: { k: P.k, Y: lit ? P.lampLit : shade(P, '#e8e2c8'), R: shade(P, '#e0655c'), W: shade(P, '#ffffff'), d: P.door }, beam: { x: 5, y: 1 } };
      case 'bigtree':
        return { rows: SPR.bigtree, colors: { k: P.k, L: P.leaf, l: P.leafHi, T: P.trunk, t: shade(P, '#6e4a2c'), d: P.door, g } };
      case 'pyramid':
        return { rows: SPR.pyramid, colors: { k: P.k, A: shade(P, '#e9be7a'), a: shade(P, '#c99a58'), d: shade(P, '#5a3c26'), g } };
      case 'windmill':
        return { rows: SPR.windmill, colors: { k: P.k, R: shade(P, '#d0574f'), W: P.wall, w: P.wallSh, g, d: P.door }, blades: { x: 8, y: 2, len: 9 } };
      case 'castle': {
        const icy = P.id === 'snow';
        const sand = P.id === 'desert';
        const S = icy ? '#cfe6f5' : sand ? '#ecc98c' : P.id === 'coast' ? '#f2f2ee' : '#d3d6de';
        const s = icy ? '#9cc4de' : sand ? '#c99a58' : P.id === 'coast' ? '#8fb7d6' : '#a4aab8';
        return { rows: SPR.castle, colors: { k: P.k, S: shade(P, S), s: shade(P, s), g, d: shade(P, '#4a3424'), D: shade(P, '#6e4a2c'), F: shade(P, '#e0655c') } };
      }
      default: {
        const icy = P.id === 'snow';
        return { rows: SPR.tower, colors: { k: P.k, S: shade(P, icy ? '#cfe6f5' : '#d3d6de'), s: shade(P, icy ? '#9cc4de' : '#a4aab8'), g, d: P.door } };
      }
    }
  }

  /** A piece of scenery; `v` picks colour variants. */
  function decor(kind, P, v) {
    switch (kind) {
      case 'pine':
        return { rows: SPR.pine, colors: { k: P.k, L: P.leaf, l: P.leafHi, T: P.trunk } };
      case 'bush':
        return { rows: SPR.bush, colors: { k: P.k, L: P.leaf, l: P.leafHi } };
      case 'rock':
        return { rows: SPR.rock, colors: { k: P.k, R: P.rock, h: P.rockHi } };
      case 'mushroom':
        return { rows: SPR.mushroom, colors: { k: P.k, M: shade(P, '#e0655c'), w: shade(P, '#ffffff'), W: shade(P, '#f4ead6') } };
      case 'pumpkin':
        return { rows: SPR.pumpkin, colors: { k: P.k, G: shade(P, '#4f9a5a'), O: shade(P, '#f7941d'), o: shade(P, '#d9761a') } };
      case 'palm':
        return { rows: SPR.palm, colors: { k: P.k, L: P.leaf, l: P.leafHi, T: P.trunk, c: shade(P, '#6e4a2c') } };
      case 'cactus':
        return { rows: SPR.cactus, colors: { k: P.k, C: P.leaf, c: P.leafHi } };
      case 'skull':
        return { rows: SPR.skull, colors: { k: P.k, W: shade(P, '#f4ead6') } };
      case 'ice':
        return { rows: SPR.ice, colors: { k: P.k, I: shade(P, '#a9dcf2'), h: shade(P, '#e2f6ff') } };
      case 'snowman':
        return { rows: SPR.snowman, colors: { k: P.k, W: shade(P, '#ffffff'), O: shade(P, '#f7941d') } };
      default: {
        // round tree; autumn trees come in three colours
        let L = P.leaf;
        let l = P.leafHi;
        if (P.leafAlt) [L, l] = P.leafAlt[Math.floor(v * P.leafAlt.length)];
        return { rows: SPR.tree, colors: { k: P.k, L, l, T: P.trunk } };
      }
    }
  }

  /** Small ground details for one 8×8 tile. */
  function groundTile(s, P, tx, ty) {
    const r = hash(tx, ty, 1);
    const ox = tx + Math.floor(hash(tx, ty, 2) * 6);
    const oy = ty + Math.floor(hash(tx, ty, 3) * 6);
    const px = (x, y, c) => {
      s.fillStyle = c;
      s.fillRect(x, y, 1, 1);
    };
    if (P.detail === 'ripples') {
      // dune ripples: short curved strokes
      if (r < 0.5) {
        px(ox, oy + 1, P.tuft);
        px(ox + 1, oy, P.tuft);
        px(ox + 2, oy, P.tuft);
        px(ox + 3, oy + 1, P.tuft);
        px(ox + 1, oy + 1, P.hi);
      } else if (r < 0.58) px(ox, oy, P.pebble);
      return;
    }
    if (P.detail === 'sparkle') {
      if (r < 0.35) px(ox, oy, P.tuft);
      else if (r < 0.45) {
        px(ox, oy, P.tuft);
        px(ox + 1, oy, P.tuft);
      } else if (r < 0.5) px(ox, oy, P.night ? '#cfe0ff' : '#ffffff');
      return;
    }
    if (P.detail === 'shells') {
      if (r < 0.3) px(ox, oy, P.tuft);
      else if (r < 0.36) {
        px(ox, oy, shade(P, '#f4a6b8'));
        px(ox + 1, oy, shade(P, '#ffffff'));
      } else if (r < 0.4) px(ox, oy, P.hi);
      return;
    }
    // grassy biomes: tufts, plus flowers / mushrooms / fallen leaves
    if (r < 0.55) {
      px(ox, oy, P.tuft);
      px(ox + 2, oy, P.tuft);
      px(ox + 1, oy + 1, P.tuft);
    } else if (r < 0.62) px(ox, oy, P.hi);
    else if (r < 0.67) {
      if (P.detail === 'flowers') {
        const c = P.flowers[Math.floor(hash(tx, ty, 4) * P.flowers.length)];
        px(ox + 1, oy, c);
        px(ox, oy + 1, c);
        px(ox + 2, oy + 1, c);
        px(ox + 1, oy + 2, c);
        px(ox + 1, oy + 1, P.star);
      } else if (P.detail === 'mushrooms') {
        px(ox, oy, shade(P, '#e0655c'));
        px(ox + 1, oy, shade(P, '#e0655c'));
        px(ox, oy + 1, shade(P, '#f4ead6'));
      } else if (P.detail === 'leaves') {
        const pair = P.leafAlt[Math.floor(hash(tx, ty, 4) * P.leafAlt.length)];
        px(ox, oy, pair[0]);
        px(ox + 1, oy + 1, pair[1]);
        px(ox + 3, oy, pair[0]);
      }
    }
  }

  /* ---- pets: the animals earned by finishing plans --------------------- */

  /** Which animals can be earned in each biome (matches src/claude/pets.ts). */
  const PET_SPECIES = {
    meadow: ['rabbit', 'butterfly'],
    forest: ['fox', 'bird'],
    autumn: ['hedgehog', 'squirrel'],
    coast: ['crab', 'gull'],
    desert: ['lizard', 'fennec'],
    snow: ['penguin', 'hare'],
    lake: ['duck', 'koi'],
    ocean: ['turtle', 'dolphin']
  };
  /** The shortest plan that can bring home a pet of each area. */
  const FIRST_STEPS = { meadow: 3, forest: 6, lake: 8, coast: 11, desert: 17, ocean: 20, snow: 23, autumn: 31 };

  const RARITY = {
    common: { label: 'common', color: '#9aa1ad' },
    tinted: { label: 'tinted', color: '#3ec98f' },
    shiny: { label: 'shiny', color: '#2f9df4' },
    glow: { label: 'glowing', color: '#a86cc4' },
    golden: { label: 'golden', color: '#e0a020' }
  };

  function toHsl(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = ((n >> 16) & 255) / 255;
    const g = ((n >> 8) & 255) / 255;
    const b = (n & 255) / 255;
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const l = (mx + mn) / 2;
    if (mx === mn) return [0, 0, l];
    const d = mx - mn;
    const sat = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h / 6, sat, l];
  }

  function fromHsl(h, sat, l) {
    const f = (n) => {
      const k = (n + h * 12) % 12;
      const a = sat * Math.min(l, 1 - l);
      return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255);
    };
    return '#' + ((1 << 24) | (f(0) << 16) | (f(8) << 8) | f(4)).toString(16).slice(1);
  }

  /** A pet's colours: the species' own, re-coloured by its rarity. */
  function petColors(pet, P) {
    const A = ANIMALS[pet.species] || ANIMALS.rabbit;
    const base = A.colors(P, pet.hue || 0);
    const out = {};
    const night = P.night;
    for (const key in base) {
      let c = base[key];
      if (key === 'k' || key === 'E' || !/^#[0-9a-f]{6}$/i.test(c)) {
        out[key] = c;
        continue;
      }
      if (pet.rarity === 'tinted' || pet.rarity === 'shiny') {
        // a new hue, a third of the wheel or more away from the usual one
        const [h, sat, l] = toHsl(c);
        const turn = 0.25 + (pet.hue || 0) * 0.5;
        // white fur gets a pastel wash instead (it has no hue to turn)
        c = sat < 0.08 ? fromHsl((pet.hue || 0) % 1, 0.55, Math.min(l, 0.86)) : fromHsl((h + turn) % 1, Math.min(1, sat * (pet.rarity === 'shiny' ? 1.15 : 1)), l);
      } else if (pet.rarity === 'golden') {
        const l = toHsl(c)[2];
        c = l > 0.78 ? '#fff1b0' : l > 0.55 ? '#f5c84c' : l > 0.35 ? '#e0a020' : '#a8741a';
      }
      out[key] = night && pet.rarity !== 'golden' ? mix(c, NIGHT, 0.25) : c;
    }
    return out;
  }

  /** The glow colour of a pet (glowing ones only: their tint, softened). */
  function petGlow(pet) {
    return fromHsl(pet.hue || 0, 0.85, 0.7);
  }

  window.StarbitRoadmapArt = {
    SPR, ANIMALS, BIOMES, ORDER, OUTLINE,
    mix, hash, mirror, blit, muted, shade,
    biomesFor, palette, house, landmark, decor, groundTile,
    PET_SPECIES, FIRST_STEPS, RARITY, petColors, petGlow
  };
})();
