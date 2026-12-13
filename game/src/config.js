// Starlane Command — static configuration: board geometry, unit classes,
// terrain kinds and the three sector maps. Everything here is data; the
// rules that use it live in world.js, the drawing in render.js.

export const VIEW_W = 1280;
export const VIEW_H = 720;

// The battlefield: an 11x8 square grid of starship-deck plates.
export const COLS = 11;
export const ROWS = 8;
export const TILE = 64;
export const BOARD_X = 24;
export const BOARD_Y = 118;

// Palette: deep navy deck, cyan player systems, magenta hostile systems.
export const COLORS = {
  bg: '#050914',
  bgGlow: '#0a1633',
  panel: '#0b152e',
  panelEdge: '#1d3a6e',
  ink: '#dceaff',
  dim: '#7e97c4',
  faint: '#46598a',
  cyan: '#22e6ff',
  cyanSoft: 'rgba(34,230,255,0.48)',
  magenta: '#ff2e88',
  magentaSoft: 'rgba(255,46,136,0.26)',
  amber: '#ffb02e',
  green: '#3dff8e',
  violet: '#9d6bff',
  red: '#ff4747',
};

// Terrain kinds. Map legend:
//   '.' deck plate        'c' half-cover crate   'C' full-cover cargo block
//   '#' bulkhead (blocks movement and line of sight)
//   'R' reactor vent (hazard: 3 damage at end of a unit's activation)
//   'E' energy conduit (+10% hit chance, +1 damage while standing on it)
export const TERRAIN = {
  '.': { name: 'Deck plate', cover: 0, blocksMove: false, blocksSight: false },
  c: { name: 'Half cover', cover: 25, blocksMove: true, blocksSight: false },
  C: { name: 'Full cover', cover: 40, blocksMove: true, blocksSight: true },
  '#': { name: 'Bulkhead', cover: 0, blocksMove: true, blocksSight: true },
  R: { name: 'Reactor vent', cover: 0, blocksMove: false, blocksSight: false, hazard: 3 },
  E: { name: 'Energy conduit', cover: 0, blocksMove: false, blocksSight: false, conduit: true },
};

// Unit classes. range is [min, max] in Manhattan tiles; every unit has 2 AP.
// A move of up to `move` tiles costs 1 AP; firing, overwatch and abilities
// cost 1 AP each.
export const CLASSES = {
  striker: {
    name: 'STRIKER', callsign: 'Vex', side: 'player', glyph: 'S',
    hp: 16, shield: 4, move: 5, range: [1, 1], damage: 7, baseHit: 88,
    weapon: 'Arc blade', color: '#22e6ff', accent: '#bffbff',
    blurb: 'Fast melee mech. The arc blade never misses cover.',
    ability: null,
  },
  lancer: {
    name: 'LANCER', callsign: 'Iona', side: 'player', glyph: 'L',
    hp: 12, shield: 3, move: 3, range: [3, 5], damage: 8, baseHit: 78,
    weapon: 'Railgun', color: '#37b6ff', accent: '#d6f3ff',
    blurb: 'Long-range railgun, dead zone inside 3 tiles.',
    ability: null,
  },
  aegis: {
    name: 'AEGIS', callsign: 'Bastion', side: 'player', glyph: 'A',
    hp: 20, shield: 8, move: 3, range: [1, 3], damage: 5, baseHit: 80,
    weapon: 'Pulse cannon', color: '#3dff8e', accent: '#dcffe9',
    blurb: 'Shield projector. Aegis field restores ally shields.',
    ability: 'shield',
  },
  wraith: {
    name: 'WRAITH', callsign: 'Null', side: 'player', glyph: 'W',
    hp: 11, shield: 3, move: 5, range: [1, 3], damage: 4, baseHit: 82,
    weapon: 'Needler', color: '#9d6bff', accent: '#eadfff',
    blurb: 'Cloaked infiltrator. Hack disables a machine for a round.',
    ability: 'hack',
  },
  drone: {
    name: 'DRONE', callsign: 'Drone', side: 'enemy', glyph: 'd',
    hp: 8, shield: 0, move: 4, range: [1, 3], damage: 3, baseHit: 66,
    weapon: 'Stinger', color: '#ff2e88', accent: '#ffd3e7',
    blurb: 'Skittering patrol drone.', ability: null,
  },
  turret: {
    name: 'TURRET', callsign: 'Turret', side: 'enemy', glyph: 't',
    hp: 14, shield: 4, move: 0, range: [2, 6], damage: 5, baseHit: 70,
    weapon: 'Deck gun', color: '#ff5e3a', accent: '#ffe0d3',
    blurb: 'Fixed deck gun with a long firing lane.', ability: null,
  },
  heavy: {
    name: 'HEAVY', callsign: 'Goliath', side: 'enemy', glyph: 'H',
    hp: 24, shield: 8, move: 2, range: [1, 4], damage: 8, baseHit: 68,
    weapon: 'Siege mauler', color: '#ff1744', accent: '#ffd3dc',
    blurb: 'Siege mech. Slow, armoured, devastating.', ability: null,
  },
};

// The three sectors. `deploy` lists [classKey, col, row] for each side.
// Initiative order is the order units are listed in the strip: players and
// enemies interleaved by the `speed` implied by class (see world.js).
export const SECTORS = [
  {
    name: 'SECTOR 1 — DOCKING SPINE',
    objective: 'Destroy all hostiles',
    briefing: 'Rogue deck machines hold the docking spine. Clear them out.',
    map: [
      '....c...c..',
      '.E..#...#..',
      '....c.C....',
      '..c.....c..',
      '....R.R....',
      '..c.....c..',
      '.E..#...#..',
      '....c...c..',
    ],
    players: [['striker', 1, 3], ['lancer', 0, 1], ['aegis', 1, 5], ['wraith', 0, 6]],
    enemies: [['drone', 8, 2], ['drone', 9, 5], ['drone', 7, 4], ['turret', 10, 3]],
  },
  {
    name: 'SECTOR 2 — REACTOR RING',
    objective: 'Destroy all hostiles',
    briefing: 'The reactor ring vents plasma. Mind the glowing deck plates.',
    map: [
      '..c..R..c..',
      '.#...E...#.',
      '....C.C....',
      '.c.R...R.c.',
      '.c...E...c.',
      '....C.C....',
      '.#...R...#.',
      '..c.....c..',
    ],
    players: [['striker', 1, 4], ['lancer', 0, 2], ['aegis', 1, 3], ['wraith', 0, 5]],
    enemies: [
      ['drone', 8, 1], ['drone', 9, 6], ['drone', 7, 3],
      ['turret', 10, 0], ['heavy', 9, 4],
    ],
  },
  {
    name: 'SECTOR 3 — COMMAND DECK',
    objective: 'Destroy Goliath and its guard',
    briefing: 'The siege mech Goliath has seized the command deck. Take it back.',
    map: [
      '.c...#...c.',
      '....E.E....',
      '..C.....C..',
      '....R.R....',
      '.c.......c.',
      '....C.C....',
      '..#..E..#..',
      '.c.......c.',
    ],
    players: [['striker', 1, 3], ['lancer', 0, 1], ['aegis', 1, 5], ['wraith', 0, 6]],
    enemies: [
      ['drone', 7, 1], ['drone', 7, 6], ['drone', 8, 4],
      ['turret', 10, 2], ['heavy', 9, 3], ['heavy', 9, 4],
    ],
  },
];

export const AP_PER_TURN = 2;
export const OVERWATCH_HIT_PENALTY = 15;
export const HACK_RANGE = 4;
export const SHIELD_RANGE = 3;
export const SHIELD_RESTORE = 6;
