// Mouse + keyboard input. Clicks are interpreted by the current mode:
// a cyan tile moves, a hostile in magenta range is fired on (the hit
// preview was already showing on hover), ability mode targets the hack /
// aegis field. Keyboard mirrors every button for desktop play.

import { sfx, toggleMute, unlockAudio } from './audio.js';
import { buttonRects, tileAtPoint } from './render.js';
import {
  canShoot, fire, hack, living, moveUnit, selectedUnit, setMessage,
  setOverwatch, shieldAlly, unitAt,
} from './world.js';

export function attachInput(canvas, game, actions) {
  const toLogical = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * 1280,
      y: ((event.clientY - rect.top) / rect.height) * 720,
    };
  };

  canvas.addEventListener('pointermove', (event) => {
    const p = toLogical(event);
    game.hover = tileAtPoint(p.x, p.y);
  });
  canvas.addEventListener('pointerleave', () => { game.hover = null; });

  canvas.addEventListener('pointerdown', (event) => {
    unlockAudio();
    const p = toLogical(event);
    for (const b of buttonRects(game)) {
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        if (b.enabled) pressButton(game, actions, b.id);
        return;
      }
    }
    const tile = tileAtPoint(p.x, p.y);
    if (tile) clickTile(game, actions, tile);
  });

  window.addEventListener('keydown', (event) => {
    unlockAudio();
    const key = event.key.toLowerCase();
    if (key === 'tab') {
      event.preventDefault();
      cycleSelection(game, event.shiftKey ? -1 : 1);
    } else if (key === '1') setMode(game, 'move');
    else if (key === '2') setMode(game, 'fire');
    else if (key === '3') pressButton(game, actions, 'overwatch');
    else if (key === '4') setMode(game, 'ability');
    else if (key === 'enter' || key === ' ') {
      event.preventDefault();
      if (['victory', 'campaign', 'defeat'].includes(game.phase)) actions.advance();
      else actions.endTurn();
    } else if (key === 'r') actions.restart();
    else if (key === 'm') { game.muted = toggleMute(); }
    else if (key === 'escape') setMode(game, 'move');
    else if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
      event.preventDefault();
      const cur = game.hover || { col: 5, row: 4 };
      const d = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] }[key];
      game.hover = {
        col: Math.max(0, Math.min(10, cur.col + d[0])),
        row: Math.max(0, Math.min(7, cur.row + d[1])),
      };
    } else if (key === 'f' && game.hover) {
      clickTile(game, actions, game.hover);
    }
  });
}

function setMode(game, mode) {
  if (game.phase !== 'player') return;
  game.mode = mode;
  sfx.select();
}

function cycleSelection(game, dir) {
  const squad = living(game, 'player');
  if (!squad.length) return;
  const idx = squad.findIndex((u) => u.id === game.selectedId);
  const next = squad[(idx + dir + squad.length) % squad.length];
  game.selectedId = next.id;
  game.mode = 'move';
  sfx.select();
}

export function pressButton(game, actions, id) {
  const sel = selectedUnit(game);
  if (id === 'move' || id === 'fire' || id === 'ability') { setMode(game, id); return; }
  if (id === 'overwatch' && sel && game.phase === 'player') {
    if (setOverwatch(game, sel)) { sfx.overwatch(); actions.afterPlayerAction(); }
    return;
  }
  if (id === 'endturn') actions.endTurn();
  else if (id === 'restart') actions.restart();
  else if (id === 'mute') game.muted = toggleMute();
  else if (id === 'advance') actions.advance();
}

export function clickTile(game, actions, tile) {
  if (game.phase !== 'player') return;
  const clicked = unitAt(game, tile.col, tile.row);
  const sel = selectedUnit(game);
  // Selecting another mech always works.
  if (clicked && clicked.side === 'player' && (!sel || clicked.id !== sel.id) &&
      game.mode !== 'ability') {
    game.selectedId = clicked.id;
    game.mode = 'move';
    sfx.select();
    return;
  }
  if (!sel || sel.ap <= 0) {
    if (sel && sel.ap <= 0) setMessage(game, `${sel.callsign} is out of action points. Tab to the next mech, or End Turn.`);
    return;
  }
  if (game.mode === 'ability' && sel.ability) {
    const ok = sel.ability === 'hack'
      ? hack(game, sel, clicked)
      : shieldAlly(game, sel, clicked || sel);
    if (ok) {
      if (sel.ability === 'hack') sfx.hack(); else sfx.shield();
      game.mode = 'move';
      actions.afterPlayerAction();
    } else {
      setMessage(game, sel.ability === 'hack'
        ? 'Hack needs an enemy machine within 4 tiles and line of sight.'
        : 'Aegis field needs an ally within 3 tiles.');
    }
    return;
  }
  // Firing: any hostile the selected mech can shoot, in any mode, is a shot
  // (the hover preview already showed the odds).
  if (clicked && clicked.side === 'enemy') {
    if (canShoot(game, sel, clicked)) {
      const result = fire(game, sel, clicked);
      if (sel.classKey === 'striker') sfx.blade(); else sfx.shoot();
      if (result?.hit) sfx.hit(); else sfx.miss();
      if (!clicked.alive) sfx.explosion();
      actions.afterPlayerAction();
    } else {
      const d = Math.abs(clicked.col - sel.col) + Math.abs(clicked.row - sel.row);
      setMessage(game, d < sel.range[0]
        ? `Too close — ${sel.weapon} needs at least ${sel.range[0]} tiles.`
        : d > sel.range[1]
          ? `Out of range — ${sel.weapon} reaches ${sel.range[1]} tiles (target at ${d}).`
          : 'No line of sight — bulkheads and cargo block the shot.');
    }
    return;
  }
  // Otherwise: move there if the tile is in the cyan range.
  const path = moveUnit(game, sel, tile);
  if (path) {
    sfx.move();
    actions.afterPlayerAction();
  }
}
