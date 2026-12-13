// Starlane Command — game state and rules. Pure logic, no drawing and no DOM,
// so the same code drives the browser game, the deterministic screenshot
// scenes and headless rule tests.
//
// Turn structure: each round, every living unit activates in initiative
// order (the strip at the top of the screen). Player units are commanded in
// any order during the player phase; then enemies act one by one under AI.
// Each unit has 2 AP: a move (up to its move stat), a shot, overwatch, or a
// class ability each cost 1 AP.

import {
  AP_PER_TURN, CLASSES, COLS, HACK_RANGE, OVERWATCH_HIT_PENALTY, ROWS,
  SECTORS, SHIELD_RANGE, SHIELD_RESTORE, TERRAIN,
} from './config.js';
import { makeRng } from './random.js';

let nextId = 1;

export function makeUnit(classKey, col, row) {
  const cls = CLASSES[classKey];
  return {
    id: nextId++,
    classKey,
    name: cls.name,
    callsign: cls.callsign,
    side: cls.side,
    glyph: cls.glyph,
    col, row,
    // Render position in tile units; animates toward col/row.
    x: col, y: row,
    hp: cls.hp, maxHp: cls.hp,
    shield: cls.shield, maxShield: cls.shield,
    move: cls.move,
    range: cls.range,
    damage: cls.damage,
    baseHit: cls.baseHit,
    weapon: cls.weapon,
    ability: cls.ability,
    color: cls.color, accent: cls.accent,
    ap: AP_PER_TURN,
    overwatch: false,
    disabled: 0, // rounds remaining while hacked
    cloaked: classKey === 'wraith',
    facing: cls.side === 'player' ? 0 : Math.PI, // radians, for the sprite
    flash: 0, // hit-flash timer for the renderer
    alive: true,
  };
}

export function createGame(seed = 1) {
  return {
    rng: makeRng(seed),
    seed,
    sectorIndex: 0,
    sector: null,
    grid: [],
    units: [],
    round: 1,
    phase: 'player', // 'player' | 'enemy' | 'victory' | 'defeat' | 'campaign'
    selectedId: null,
    hover: null, // {col,row}
    mode: 'move', // pending click meaning: 'move' | 'fire' | 'ability'
    log: [],
    effects: [], // tracers, beams, damage numbers, rings (renderer-owned lifetimes)
    stats: { shots: 0, hits: 0, kills: 0, losses: 0, hacks: 0 },
    message: '',
    messageTimer: 0,
    time: 0,
  };
}

export function loadSector(game, index, keepSquad = false) {
  const sector = SECTORS[index];
  game.sectorIndex = index;
  game.sector = sector;
  game.grid = sector.map.map((line) => line.split(''));
  const fresh = sector.players.map(([k, c, r]) => makeUnit(k, c, r));
  if (keepSquad && game.squad) {
    // Carry surviving mechs (and their damage) into the next sector; a mech
    // destroyed earlier is rebuilt at half hull by the dock crew.
    fresh.forEach((u, i) => {
      const old = game.squad[i];
      if (old) {
        u.hp = old.alive ? Math.min(u.maxHp, old.hp + 4) : Math.ceil(u.maxHp / 2);
        u.shield = u.maxShield;
      }
    });
  }
  game.squad = fresh;
  game.units = [...fresh, ...sector.enemies.map(([k, c, r]) => makeUnit(k, c, r))];
  game.round = 1;
  game.phase = 'player';
  game.effects = [];
  game.log = [];
  game.mode = 'move';
  for (const u of game.units) u.ap = AP_PER_TURN;
  game.selectedId = fresh[0].id;
  pushLog(game, `${sector.name} — ${sector.objective}.`);
  setMessage(game, sector.briefing);
  return game;
}

export function pushLog(game, text, kind = 'info') {
  game.log.push({ text, kind });
  if (game.log.length > 40) game.log.shift();
}

export function setMessage(game, text) {
  game.message = text;
  game.messageTimer = 4;
}

// ---------------------------------------------------------------- geometry

export const inBounds = (col, row) => col >= 0 && col < COLS && row >= 0 && row < ROWS;
export const terrainAt = (game, col, row) => TERRAIN[game.grid[row][col]];
export const manhattan = (a, b) => Math.abs(a.col - b.col) + Math.abs(a.row - b.row);

export function unitAt(game, col, row) {
  return game.units.find((u) => u.alive && u.col === col && u.row === row) || null;
}

export const living = (game, side) =>
  game.units.filter((u) => u.alive && (side === undefined || u.side === side));

export function selectedUnit(game) {
  return game.units.find((u) => u.id === game.selectedId && u.alive) || null;
}

/** Initiative order for the turn strip: fastest classes first, players win ties. */
const SPEED = { wraith: 9, striker: 8, drone: 7, lancer: 6, aegis: 5, heavy: 4, turret: 3 };
export function initiative(game) {
  return living(game).slice().sort((a, b) =>
    SPEED[b.classKey] - SPEED[a.classKey] ||
    (a.side === b.side ? a.id - b.id : a.side === 'player' ? -1 : 1));
}

/** Line of sight between tile centres; bulkheads and cargo blocks stop it. */
export function hasLineOfSight(game, a, b) {
  let x0 = a.col, y0 = a.row;
  const x1 = b.col, y1 = b.row;
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  for (let guard = 0; guard < 64; guard++) {
    if (x0 === x1 && y0 === y1) return true;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x0 += sx; }
    if (e2 < dx) { err += dx; y0 += sy; }
    if (x0 === x1 && y0 === y1) return true;
    if (terrainAt(game, x0, y0).blocksSight) return false;
  }
  return true;
}

/** Cover value protecting a unit: best adjacent cover facing the shooter. */
export function coverAgainst(game, target, shooter) {
  if (manhattan(target, shooter) <= 1) return 0; // point blank: cover is moot
  let best = 0;
  for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const c = target.col + dc, r = target.row + dr;
    if (!inBounds(c, r)) continue;
    // The cover must sit between target and shooter (same general direction).
    const toward = (shooter.col - target.col) * dc + (shooter.row - target.row) * dr;
    if (toward > 0) best = Math.max(best, terrainAt(game, c, r).cover);
  }
  return best;
}

/**
 * Breadth-first movement range: Map of "col,row" -> {col,row,cost,path}.
 * Blocked by terrain and by any living unit.
 */
export function moveRange(game, unit) {
  const result = new Map();
  if (unit.move === 0 || unit.ap <= 0) return result;
  const key = (c, r) => `${c},${r}`;
  const queue = [{ col: unit.col, row: unit.row, cost: 0, path: [] }];
  const seen = new Map([[key(unit.col, unit.row), 0]]);
  while (queue.length) {
    const cur = queue.shift();
    if (cur.cost > 0) result.set(key(cur.col, cur.row), cur);
    if (cur.cost >= unit.move) continue;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = cur.col + dc, r = cur.row + dr;
      if (!inBounds(c, r)) continue;
      if (terrainAt(game, c, r).blocksMove) continue;
      const occupant = unitAt(game, c, r);
      if (occupant && occupant.id !== unit.id) continue;
      const cost = cur.cost + 1;
      if (seen.has(key(c, r)) && seen.get(key(c, r)) <= cost) continue;
      seen.set(key(c, r), cost);
      queue.push({ col: c, row: r, cost, path: [...cur.path, { col: c, row: r }] });
    }
  }
  return result;
}

/** Tiles the unit could fire into right now (weapon range + line of sight). */
export function fireRangeTiles(game, unit) {
  const tiles = [];
  const [min, max] = unit.range;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const d = Math.abs(c - unit.col) + Math.abs(r - unit.row);
      if (d < min || d > max) continue;
      if (!hasLineOfSight(game, unit, { col: c, row: r })) continue;
      tiles.push({ col: c, row: r });
    }
  }
  return tiles;
}

export function canShoot(game, shooter, target) {
  if (!shooter.alive || !target.alive || shooter.side === target.side) return false;
  const d = manhattan(shooter, target);
  return d >= shooter.range[0] && d <= shooter.range[1] &&
    hasLineOfSight(game, shooter, target);
}

/** Full hit-chance breakdown, shown in the preview before firing. */
export function hitChance(game, shooter, target, reaction = false) {
  const parts = [{ label: 'Base', value: shooter.baseHit }];
  const d = manhattan(shooter, target);
  const rangePenalty = Math.max(0, (d - 2) * 4);
  if (rangePenalty) parts.push({ label: 'Range', value: -rangePenalty });
  const cover = coverAgainst(game, target, shooter);
  if (cover) parts.push({ label: cover >= 40 ? 'Full cover' : 'Half cover', value: -cover });
  if (terrainAt(game, shooter.col, shooter.row).conduit) {
    parts.push({ label: 'Conduit', value: 10 });
  }
  if (target.cloaked && d > 1) parts.push({ label: 'Cloak', value: -20 });
  if (reaction) parts.push({ label: 'Overwatch', value: -OVERWATCH_HIT_PENALTY });
  const total = Math.max(10, Math.min(95, parts.reduce((s, p) => s + p.value, 0)));
  return { total, parts, cover, distance: d };
}

export function damagePreview(game, shooter) {
  const bonus = terrainAt(game, shooter.col, shooter.row).conduit ? 1 : 0;
  return shooter.damage + bonus;
}

// ------------------------------------------------------------------- actions

function addEffect(game, effect) {
  game.effects.push({ t: 0, ...effect });
}

export function applyDamage(game, target, amount, sourceLabel) {
  let remaining = amount;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, remaining);
    target.shield -= absorbed;
    remaining -= absorbed;
  }
  target.hp -= remaining;
  target.flash = 0.35;
  addEffect(game, {
    kind: 'damage', col: target.col, row: target.row,
    text: `-${amount}`, color: remaining > 0 ? '#ff5e3a' : '#22e6ff', life: 1.1,
  });
  if (target.hp <= 0 && target.alive) {
    target.hp = 0;
    target.alive = false;
    target.overwatch = false;
    addEffect(game, { kind: 'explosion', col: target.col, row: target.row, life: 0.9 });
    pushLog(game, `${target.callsign} (${target.name}) destroyed${sourceLabel ? ` by ${sourceLabel}` : ''}.`,
      target.side === 'enemy' ? 'good' : 'bad');
    if (target.side === 'enemy') game.stats.kills++; else game.stats.losses++;
  }
  checkEnd(game);
  return amount;
}

/** Fire one shot. Returns {hit, chance, damage} or null if illegal. */
export function fire(game, shooter, target, reaction = false) {
  if (!canShoot(game, shooter, target)) return null;
  if (!reaction) {
    if (shooter.ap <= 0) return null;
    shooter.ap -= 1;
  }
  shooter.facing = Math.atan2(target.row - shooter.row, target.col - shooter.col);
  shooter.overwatch = false;
  const { total } = hitChance(game, shooter, target, reaction);
  const hit = game.rng.roll(total);
  if (shooter.side === 'player') game.stats.shots++;
  addEffect(game, {
    kind: shooter.classKey === 'striker' ? 'blade' : 'tracer',
    from: { col: shooter.col, row: shooter.row },
    to: { col: target.col, row: target.row },
    color: shooter.side === 'player' ? '#22e6ff' : '#ff2e88',
    hit, life: 0.45,
  });
  if (hit) {
    if (shooter.side === 'player') game.stats.hits++;
    const dmg = damagePreview(game, shooter);
    pushLog(game, `${shooter.callsign} hits ${target.callsign} for ${dmg} (${total}%).`,
      shooter.side === 'player' ? 'good' : 'bad');
    applyDamage(game, target, dmg, shooter.callsign);
    return { hit: true, chance: total, damage: dmg };
  }
  addEffect(game, {
    kind: 'damage', col: target.col, row: target.row,
    text: 'MISS', color: '#7e97c4', life: 0.9,
  });
  pushLog(game, `${shooter.callsign} misses ${target.callsign} (${total}%).`, 'info');
  return { hit: false, chance: total, damage: 0 };
}

/**
 * Move a unit along a BFS path (1 AP). Enemy movement may trigger player
 * overwatch reaction fire; player movement may trigger enemy overwatch.
 * Returns the path taken, or null if illegal.
 */
export function moveUnit(game, unit, dest) {
  if (unit.ap <= 0 || !unit.alive) return null;
  const range = moveRange(game, unit);
  const node = range.get(`${dest.col},${dest.row}`);
  if (!node) return null;
  unit.ap -= 1;
  unit.overwatch = false;
  const path = node.path;
  for (const step of path) {
    unit.facing = Math.atan2(step.row - unit.row, step.col - unit.col);
    unit.col = step.col;
    unit.row = step.row;
    // Overwatch: the first opposing watcher with a shot takes it.
    const watcher = living(game, unit.side === 'player' ? 'enemy' : 'player')
      .find((w) => w.overwatch && canShoot(game, w, unit));
    if (watcher) {
      pushLog(game, `${watcher.callsign} overwatch fires at ${unit.callsign}!`, 'info');
      fire(game, watcher, unit, true);
      if (!unit.alive) break;
    }
  }
  pushLog(game, `${unit.callsign} moves to ${String.fromCharCode(65 + unit.col)}${unit.row + 1}.`, 'info');
  return path;
}

export function setOverwatch(game, unit) {
  if (unit.ap <= 0 || !unit.alive) return false;
  unit.ap -= 1;
  unit.overwatch = true;
  addEffect(game, { kind: 'ring', col: unit.col, row: unit.row, color: '#ffb02e', life: 0.7 });
  pushLog(game, `${unit.callsign} on overwatch.`, 'info');
  return true;
}

/** Wraith hack: disable an enemy machine for its next activation. */
export function hack(game, unit, target) {
  if (unit.ability !== 'hack' || unit.ap <= 0) return false;
  if (!target || target.side !== 'enemy' || !target.alive) return false;
  if (manhattan(unit, target) > HACK_RANGE || !hasLineOfSight(game, unit, target)) return false;
  unit.ap -= 1;
  target.disabled = Math.max(target.disabled, 1);
  target.overwatch = false;
  game.stats.hacks++;
  addEffect(game, {
    kind: 'beam', from: { col: unit.col, row: unit.row },
    to: { col: target.col, row: target.row }, color: '#9d6bff', life: 0.8,
  });
  addEffect(game, {
    kind: 'damage', col: target.col, row: target.row,
    text: 'DISABLED', color: '#9d6bff', life: 1.2,
  });
  pushLog(game, `${unit.callsign} hacks ${target.callsign} — disabled for a round.`, 'good');
  return true;
}

/** Aegis field: restore an ally's shield (or its own). */
export function shieldAlly(game, unit, target) {
  if (unit.ability !== 'shield' || unit.ap <= 0) return false;
  if (!target || target.side !== 'player' || !target.alive) return false;
  if (manhattan(unit, target) > SHIELD_RANGE) return false;
  unit.ap -= 1;
  target.shield = Math.min(target.maxShield, target.shield + SHIELD_RESTORE);
  addEffect(game, { kind: 'ring', col: target.col, row: target.row, color: '#3dff8e', life: 0.8 });
  addEffect(game, {
    kind: 'damage', col: target.col, row: target.row,
    text: `+${SHIELD_RESTORE} SHIELD`, color: '#3dff8e', life: 1.1,
  });
  pushLog(game, `${unit.callsign} restores ${target.callsign}'s shield.`, 'good');
  return true;
}

/** Reactor vents and other end-of-activation hazards. */
export function applyHazards(game, unit) {
  if (!unit.alive) return;
  const terrain = terrainAt(game, unit.col, unit.row);
  if (terrain.hazard) {
    pushLog(game, `${unit.callsign} stands in a reactor vent (-${terrain.hazard}).`, 'bad');
    applyDamage(game, unit, terrain.hazard, 'the reactor');
  }
}

export function checkEnd(game) {
  if (game.phase === 'victory' || game.phase === 'defeat' || game.phase === 'campaign') return;
  if (living(game, 'enemy').length === 0) {
    game.phase = game.sectorIndex >= SECTORS.length - 1 ? 'campaign' : 'victory';
    setMessage(game, game.phase === 'campaign'
      ? 'Command deck retaken. The starlane is ours.'
      : 'Sector clear. All hostiles destroyed.');
    pushLog(game, 'All hostiles destroyed.', 'good');
  } else if (living(game, 'player').length === 0) {
    game.phase = 'defeat';
    setMessage(game, 'Squad lost. The deck falls silent.');
    pushLog(game, 'Squad destroyed.', 'bad');
  }
}

/** Start the player phase of a fresh round. */
export function beginPlayerPhase(game) {
  game.round += 1;
  game.phase = 'player';
  for (const u of living(game, 'player')) {
    u.ap = AP_PER_TURN;
    u.overwatch = false;
  }
  const first = living(game, 'player').find((u) => u.ap > 0);
  if (first) game.selectedId = first.id;
  game.mode = 'move';
  pushLog(game, `— Round ${game.round}: your move, Commander. —`, 'info');
}
