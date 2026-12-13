// Starlane Command — entry point. Wires the canvas, the rules (world.js),
// the enemy AI (ai.js), input and the renderer together, and runs the
// animation loop: units glide between tiles, effects age, and the enemy
// phase plays out one activation at a time so the player can follow it.

import { activateEnemy, enemyActivations } from './ai.js';
import { sfx } from './audio.js';
import { VIEW_H, VIEW_W } from './config.js';
import { attachInput } from './input.js';
import { render } from './render.js';
import { setupShot } from './shots.js';
import {
  applyHazards, beginPlayerPhase, checkEnd, createGame, living, loadSector,
  pushLog, selectedUnit, setMessage,
} from './world.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || (Date.now() % 2147483647);
const game = createGame(seed);
game.muted = false;
loadSector(game, 0);

const shot = params.get('shot');
if (shot) setupShot(game, shot);

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

function resize() {
  const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  canvas.style.width = `${Math.floor(VIEW_W * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW_H * scale)}px`;
}
window.addEventListener('resize', resize);
resize();

// Enemy phase queue: activations run with a beat between them.
let enemyQueue = [];
let enemyTimer = 0;

const actions = {
  afterPlayerAction() {
    checkEnd(game);
    if (game.phase === 'victory' || game.phase === 'campaign') sfx.victory();
    // Auto-advance selection to a mech that still has AP.
    const sel = selectedUnit(game);
    if (game.phase === 'player' && sel && sel.ap <= 0) {
      const next = living(game, 'player').find((u) => u.ap > 0);
      if (next) { game.selectedId = next.id; game.mode = 'move'; }
    }
    announce();
  },
  endTurn() {
    if (game.phase !== 'player') return;
    for (const u of living(game, 'player')) applyHazards(game, u);
    checkEnd(game);
    if (game.phase !== 'player') return;
    game.phase = 'enemy';
    enemyQueue = enemyActivations(game);
    enemyTimer = 0.55;
    pushLog(game, '— Hostile phase —', 'bad');
    sfx.turn();
    announce();
  },
  restart() {
    const sector = game.sectorIndex;
    const squad = game.squad;
    loadSector(game, sector);
    game.squad = squad;
    enemyQueue = [];
    setMessage(game, 'Sector restarted. Fresh hulls, same hostiles.');
    announce();
  },
  advance() {
    if (game.phase === 'victory') {
      loadSector(game, game.sectorIndex + 1, true);
      sfx.turn();
    } else if (game.phase === 'campaign' || game.phase === 'defeat') {
      game.stats = { shots: 0, hits: 0, kills: 0, losses: 0, hacks: 0 };
      game.squad = null;
      loadSector(game, 0);
    }
    enemyQueue = [];
    announce();
  },
};

function announce() {
  if (!status) return;
  const sel = selectedUnit(game);
  status.textContent = game.phase === 'player' && sel
    ? `Round ${game.round}. ${sel.callsign} selected, ${sel.ap} action points. ` +
      `${living(game, 'enemy').length} hostiles remain. ${game.sector.objective}.`
    : game.message;
}
announce();

attachInput(canvas, game, actions);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!game.shot) {
    game.time += dt;
    if (game.messageTimer > 0) game.messageTimer -= dt;
    // Glide units toward their tiles; age effects and hit flashes.
    for (const u of game.units) {
      const speed = 7 * dt;
      u.x += Math.max(-speed, Math.min(speed, u.col - u.x));
      u.y += Math.max(-speed, Math.min(speed, u.row - u.y));
      if (u.flash > 0) u.flash -= dt;
    }
    for (const e of game.effects) e.t += dt;
    game.effects = game.effects.filter((e) => e.t < e.life);
    // Enemy phase, one activation per beat.
    if (game.phase === 'enemy') {
      enemyTimer -= dt;
      if (enemyTimer <= 0) {
        const next = enemyQueue.shift();
        if (next) {
          const before = living(game, 'player').length;
          activateEnemy(game, next);
          if (living(game, 'player').length < before) sfx.explosion();
          else sfx.shoot();
          checkEnd(game);
          enemyTimer = 0.75;
        }
        if (!enemyQueue.length && game.phase === 'enemy') {
          beginPlayerPhase(game);
          sfx.turn();
          announce();
        }
        if (game.phase === 'defeat') sfx.defeat();
      }
    }
  }
  render(ctx, game);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
