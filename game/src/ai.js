// Enemy AI: drones skitter into range and sting, turrets hold their lane,
// the heavy lumbers forward and mauls. Each enemy spends its 2 AP as some
// mix of move / fire / overwatch, preferring targets it can actually hurt:
// low hull first, cloaked Wraiths last, reactor vents avoided.

import {
  applyHazards, canShoot, fire, hitChance, living, manhattan, moveRange,
  moveUnit, pushLog, setOverwatch, terrainAt,
} from './world.js';

/** Score a target for this enemy: expected damage, finishing blows prized. */
function targetScore(game, enemy, target) {
  if (!canShoot(game, enemy, target)) return -Infinity;
  const { total } = hitChance(game, enemy, target);
  let score = (total / 100) * enemy.damage;
  if (target.hp + target.shield <= enemy.damage) score += 6; // finishing blow
  score += (1 - target.hp / target.maxHp) * 2; // prefer the wounded
  if (target.cloaked) score -= 1.5;
  return score;
}

function bestTarget(game, enemy) {
  let best = null;
  let bestScore = -Infinity;
  for (const target of living(game, 'player')) {
    const score = targetScore(game, enemy, target);
    if (score > bestScore) { bestScore = score; best = target; }
  }
  return bestScore > -Infinity ? best : null;
}

/**
 * Best tile to move to: somewhere it can shoot from next AP, in cover if
 * possible, never on a reactor vent, closer to the squad otherwise.
 */
function bestMove(game, enemy) {
  const range = moveRange(game, enemy);
  let best = null;
  let bestScore = -Infinity;
  const squad = living(game, 'player');
  for (const node of range.values()) {
    const probe = { ...enemy, col: node.col, row: node.row };
    let score = 0;
    const terrain = terrainAt(game, node.col, node.row);
    if (terrain.hazard) score -= 12;
    if (terrain.conduit) score += 1.5;
    // Adjacent cover is safety.
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = node.col + dc, r = node.row + dr;
      if (c >= 0 && c < 11 && r >= 0 && r < 8) score += terrainAt(game, c, r).cover / 40;
    }
    let canFire = false;
    let nearest = Infinity;
    for (const target of squad) {
      nearest = Math.min(nearest, manhattan(probe, target));
      if (canShoot(game, probe, target)) canFire = true;
    }
    if (canFire) score += 10;
    score -= nearest * 0.6;
    // Heavy mechs like to be close; turrets never reach here (move 0).
    if (enemy.classKey === 'heavy') score -= Math.max(0, nearest - 2) * 0.8;
    if (score > bestScore) { bestScore = score; best = node; }
  }
  return best;
}

/** Run one enemy's full activation. Returns a short narration string. */
export function activateEnemy(game, enemy) {
  if (!enemy.alive) return '';
  enemy.ap = 2;
  if (enemy.disabled > 0) {
    enemy.disabled -= 1;
    enemy.ap = 0;
    pushLog(game, `${enemy.callsign} is disabled and cannot act.`, 'good');
    return 'disabled';
  }
  enemy.overwatch = false;
  let acted = [];
  // Spend AP until gone: shoot if a target is in reach, else advance,
  // else watch the lane.
  for (let guard = 0; guard < 4 && enemy.ap > 0 && enemy.alive; guard++) {
    const target = bestTarget(game, enemy);
    if (target && enemy.ap >= 1) {
      // A drone with a clean shot and AP to spare sometimes repositions
      // first for cover; simpler and scarier: just shoot.
      fire(game, enemy, target);
      acted.push('fire');
      continue;
    }
    if (enemy.move > 0 && enemy.ap >= 1) {
      const dest = bestMove(game, enemy);
      if (dest && (dest.col !== enemy.col || dest.row !== enemy.row)) {
        moveUnit(game, enemy, dest);
        acted.push('move');
        continue;
      }
    }
    if (enemy.ap >= 1) {
      setOverwatch(game, enemy);
      acted.push('overwatch');
    }
    break;
  }
  applyHazards(game, enemy);
  return acted.join('+');
}

/** The enemy phase as a list of activations, in initiative order. */
export function enemyActivations(game) {
  const speed = { drone: 7, heavy: 4, turret: 3 };
  return living(game, 'enemy').slice()
    .sort((a, b) => (speed[b.classKey] || 0) - (speed[a.classKey] || 0) || a.id - b.id);
}
