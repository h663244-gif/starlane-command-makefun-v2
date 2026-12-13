// Deterministic screenshot scenes (?shot=cover|fire|hack|victory&seed=1).
// Each scene arranges a real mid-game state through the same rules code the
// player uses, freezes animation time, and pre-places effects, so the
// screenshots are honest renders of the game's own code.

import { loadSector, pushLog } from './world.js';

function place(game, classKey, col, row, patch = {}) {
  const unit = game.units.find((u) => u.classKey === classKey && u.alive && !u._placed);
  if (!unit) return null;
  unit._placed = true;
  unit.col = col; unit.row = row; unit.x = col; unit.y = row;
  Object.assign(unit, patch);
  return unit;
}

function resetPlaced(game) {
  for (const u of game.units) delete u._placed;
}

export function setupShot(game, name) {
  game.shot = name;
  game.time = 2.35; // a flattering pulse phase, frozen
  if (name === 'cover') {
    // Sector 1 mid-battle: Lancer selected, cyan move tiles inside the
    // magenta railgun diamond, whole enemy force on the right.
    loadSector(game, 0);
    resetPlaced(game);
    place(game, 'striker', 4, 3, { ap: 2, facing: 0.2 });
    const lancer = place(game, 'lancer', 2, 4, { ap: 2, facing: 0.1 });
    place(game, 'aegis', 1, 5, { ap: 2, overwatch: true });
    place(game, 'wraith', 3, 7, { ap: 1 });
    place(game, 'drone', 7, 2, { hp: 8 });
    place(game, 'drone', 8, 5, { hp: 5 });
    place(game, 'drone', 7, 4, { hp: 8 });
    place(game, 'turret', 10, 3, {});
    game.selectedId = lancer.id;
    game.mode = 'move';
    game.hover = { col: 7, row: 4 };
    game.round = 2;
    game.log = [];
    pushLog(game, 'Vex advances up the docking spine.', 'info');
    pushLog(game, 'Bastion on overwatch covering the lane.', 'info');
    pushLog(game, 'Iona, railgun free — pick a target.', 'good');
  } else if (name === 'fire') {
    // The shot itself: Lancer firing down the lane, hit preview up,
    // tracer in flight, damage number rising off the drone.
    loadSector(game, 0);
    resetPlaced(game);
    place(game, 'striker', 4, 3, { ap: 1, facing: -0.3 });
    const lancer = place(game, 'lancer', 3, 2, { ap: 2, facing: 0.35 });
    place(game, 'aegis', 2, 5, { ap: 2 });
    place(game, 'wraith', 3, 6, { ap: 2 });
    const drone = place(game, 'drone', 6, 4, { hp: 3 });
    place(game, 'drone', 8, 5, {});
    place(game, 'drone', 7, 4, {});
    place(game, 'turret', 10, 3, {});
    game.selectedId = lancer.id;
    game.mode = 'fire';
    game.hover = { col: 6, row: 4 };
    game.round = 3;
    game.effects = [
      {
        kind: 'tracer', from: { col: 3, row: 2 }, to: { col: 6, row: 4 },
        color: '#22e6ff', hit: true, t: 0.12, life: 0.45,
      },
      { kind: 'damage', col: 6, row: 4, text: '-8', color: '#ff5e3a', t: 0.08, life: 1.1 },
      { kind: 'ring', col: 3, row: 2, color: '#22e6ff', t: 0.2, life: 0.7 },
    ];
    drone.flash = 0.3;
    game.log = [];
    pushLog(game, 'Iona fires the railgun — 8 damage!', 'good');
    pushLog(game, 'Drone hull critical.', 'good');
  } else if (name === 'hack') {
    // Sector 2: Wraith's hack beam disables the heavy while Aegis projects
    // a shield and Striker holds overwatch by the reactor ring.
    loadSector(game, 1);
    resetPlaced(game);
    const striker = place(game, 'striker', 4, 4, { ap: 1, overwatch: true, facing: 0 });
    place(game, 'lancer', 1, 2, { ap: 2 });
    place(game, 'aegis', 3, 5, { ap: 1 });
    const wraith = place(game, 'wraith', 5, 4, { ap: 1, facing: -0.4 });
    place(game, 'drone', 8, 1, {});
    place(game, 'drone', 9, 6, {});
    place(game, 'drone', 7, 3, { hp: 4 });
    place(game, 'turret', 10, 0, {});
    const heavy = place(game, 'heavy', 8, 4, { hp: 19, shield: 3, disabled: 1 });
    game.selectedId = wraith.id;
    game.mode = 'ability';
    game.hover = { col: 8, row: 4 };
    game.round = 4;
    game.effects = [
      {
        kind: 'beam', from: { col: 5, row: 4 }, to: { col: 8, row: 4 },
        color: '#9d6bff', t: 0.25, life: 0.8,
      },
      { kind: 'damage', col: 8, row: 4, text: 'DISABLED', color: '#9d6bff', t: 0.3, life: 1.2 },
      { kind: 'ring', col: 4, row: 4, color: '#3dff8e', t: 0.3, life: 0.8 },
      { kind: 'damage', col: 4, row: 4, text: '+6 SHIELD', color: '#3dff8e', t: 0.35, life: 1.1 },
    ];
    void striker; void heavy;
    game.log = [];
    pushLog(game, 'Null hacks Goliath — disabled for a round.', 'good');
    pushLog(game, 'Bastion restores Vex\'s shield.', 'good');
    pushLog(game, 'Vex on overwatch by the reactor vent.', 'info');
  } else if (name === 'victory') {
    // Campaign victory over the cleared command deck, sector map + stats.
    loadSector(game, 2);
    resetPlaced(game);
    place(game, 'striker', 6, 3, { ap: 0, hp: 9, shield: 0 });
    place(game, 'lancer', 4, 1, { ap: 0, hp: 12 });
    place(game, 'aegis', 5, 5, { ap: 0, hp: 14, shield: 5 });
    place(game, 'wraith', 7, 6, { ap: 0, hp: 7, shield: 1 });
    for (const u of game.units) if (u.side === 'enemy') { u.alive = false; u.hp = 0; }
    game.phase = 'campaign';
    game.round = 6;
    game.stats = { shots: 31, hits: 24, kills: 15, losses: 0, hacks: 4 };
    game.message = 'Command deck retaken. The starlane is ours.';
    game.messageTimer = 99;
    game.effects = [
      { kind: 'explosion', col: 9, row: 3, t: 0.35, life: 0.9 },
      { kind: 'ring', col: 6, row: 3, color: '#3dff8e', t: 0.3, life: 0.8 },
    ];
    game.log = [];
    pushLog(game, 'Goliath destroyed. All hostiles down.', 'good');
  }
  return game;
}
