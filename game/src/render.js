// Starlane Command — canvas renderer. Dark navy deck, cyan player systems,
// magenta hostiles. Everything is drawn with canvas paths: deck plates,
// crates, reactor vents, top-down mechs, tracers and HUD. No images, no
// fonts beyond the system stack, no network.
//
// Layout (1280x720 logical): title/objective bar, initiative strip, the
// 11x8 board on the left, command panel on the right, hint bar at the foot.

import {
  BOARD_X, BOARD_Y, COLORS, COLS, ROWS, SECTORS, TILE, VIEW_H, VIEW_W,
} from './config.js';
import {
  canShoot, damagePreview, fireRangeTiles, hitChance, initiative, living,
  manhattan, moveRange, selectedUnit, terrainAt, unitAt,
} from './world.js';

const PANEL_X = 748;
const PANEL_W = VIEW_W - PANEL_X - 24;

export const tileCenter = (col, row) => ({
  x: BOARD_X + col * TILE + TILE / 2,
  y: BOARD_Y + row * TILE + TILE / 2,
});

export function tileAtPoint(px, py) {
  const col = Math.floor((px - BOARD_X) / TILE);
  const row = Math.floor((py - BOARD_Y) / TILE);
  if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return null;
  return { col, row };
}

/** Clickable buttons, shared by renderer and input so they never disagree. */
export function buttonRects(game) {
  const buttons = [];
  const sel = selectedUnit(game);
  const canAct = game.phase === 'player' && sel && sel.ap > 0;
  const defs = [
    { id: 'move', label: 'MOVE', key: '1', hint: sel ? `up to ${sel.move} tiles` : '', enabled: canAct },
    { id: 'fire', label: 'FIRE', key: '2', hint: sel ? `${sel.weapon} ${sel.range[0]}-${sel.range[1]}` : '', enabled: canAct },
    { id: 'overwatch', label: 'OVERWATCH', key: '3', hint: 'reaction shot', enabled: canAct },
    {
      id: 'ability', key: '4',
      label: sel?.ability === 'hack' ? 'HACK' : sel?.ability === 'shield' ? 'AEGIS FIELD' : 'ABILITY',
      hint: sel?.ability === 'hack' ? 'disable machine' : sel?.ability === 'shield' ? '+6 shield' : '—',
      enabled: canAct && !!sel?.ability,
    },
  ];
  defs.forEach((d, i) => {
    buttons.push({
      ...d,
      x: PANEL_X + (i % 2) * (PANEL_W / 2 + 4),
      y: 318 + Math.floor(i / 2) * 58,
      w: PANEL_W / 2 - 4, h: 50,
      active: game.mode === d.id || (d.id === 'ability' && game.mode === 'ability'),
    });
  });
  buttons.push({
    id: 'endturn', label: game.phase === 'enemy' ? 'ENEMY PHASE…' : 'END TURN', key: 'Enter',
    hint: '', x: PANEL_X, y: 438, w: PANEL_W, h: 46,
    enabled: game.phase === 'player', active: false, primary: true,
  });
  buttons.push({
    id: 'restart', label: 'RESTART SECTOR', key: 'R', hint: '',
    x: PANEL_X, y: 492, w: PANEL_W / 2 - 4, h: 34, enabled: true, active: false,
  });
  buttons.push({
    id: 'mute', label: game.muted ? 'SOUND OFF' : 'SOUND ON', key: 'M', hint: '',
    x: PANEL_X + PANEL_W / 2 + 4, y: 492, w: PANEL_W / 2 - 4, h: 34, enabled: true, active: false,
  });
  if (game.phase === 'victory' || game.phase === 'campaign' || game.phase === 'defeat') {
    buttons.push({
      id: 'advance',
      label: game.phase === 'victory' ? 'NEXT SECTOR ▸' : 'PLAY AGAIN',
      key: 'Enter', hint: '', x: VIEW_W / 2 - 150, y: 520, w: 300, h: 54,
      enabled: true, active: false, primary: true,
    });
  }
  return buttons;
}

// ------------------------------------------------------------------- helpers

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color, align = 'left', weight = 700, spacing = 0) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (spacing && 'letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
  ctx.fillText(str, x, y);
  if (spacing && 'letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

function bar(ctx, x, y, w, h, frac, color, bg = 'rgba(255,255,255,0.12)') {
  ctx.fillStyle = bg;
  rr(ctx, x, y, w, h, h / 2); ctx.fill();
  if (frac > 0) {
    ctx.fillStyle = color;
    rr(ctx, x, y, Math.max(h, w * Math.min(1, frac)), h, h / 2); ctx.fill();
  }
}

// Deterministic pseudo-random from an integer seed (stable starfield etc).
function prand(n) {
  let t = (n * 2654435761) >>> 0;
  t ^= t >> 15; t = Math.imul(t, 2246822519); t ^= t >> 13;
  return (t >>> 0) / 4294967296;
}

// -------------------------------------------------------------------- pieces

function drawBackground(ctx, game) {
  const g = ctx.createRadialGradient(420, 320, 80, 640, 360, 900);
  g.addColorStop(0, '#0d1d42');
  g.addColorStop(0.55, '#071129');
  g.addColorStop(1, COLORS.bg);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Starfield beyond the hull + faint deck grid.
  for (let i = 0; i < 130; i++) {
    const x = prand(i * 3 + 1) * VIEW_W;
    const y = prand(i * 3 + 2) * VIEW_H;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(game.time * 0.7 + i));
    ctx.fillStyle = `rgba(170,210,255,${0.25 * tw})`;
    ctx.fillRect(x, y, prand(i * 3 + 3) > 0.9 ? 2 : 1, 1);
  }
}

function drawTopBar(ctx, game) {
  ctx.fillStyle = 'rgba(8,17,40,0.88)';
  ctx.fillRect(0, 0, VIEW_W, 58);
  ctx.fillStyle = COLORS.cyan;
  ctx.fillRect(0, 58, VIEW_W, 2);
  text(ctx, '◆ STARLANE COMMAND', 24, 30, 25, COLORS.ink, 'left', 800, 2);
  text(ctx, game.sector.name, 24, 50, 11, COLORS.dim, 'left', 700, 2);
  // Objective banner, centre.
  const bw = 430;
  ctx.fillStyle = 'rgba(255,46,136,0.14)';
  rr(ctx, VIEW_W / 2 - bw / 2, 9, bw, 42, 8); ctx.fill();
  ctx.strokeStyle = COLORS.magenta; ctx.lineWidth = 1.5;
  rr(ctx, VIEW_W / 2 - bw / 2, 9, bw, 42, 8); ctx.stroke();
  text(ctx, `◎ OBJECTIVE: ${game.sector.objective.toUpperCase()}`, VIEW_W / 2, 30, 17, '#ffd3e7', 'center', 800, 1);
  // Round + forces, right.
  const foes = living(game, 'enemy').length;
  const squad = living(game, 'player').length;
  text(ctx, `ROUND ${game.round}`, VIEW_W - 24, 22, 20, COLORS.amber, 'right', 800, 2);
  text(ctx, `SQUAD ${squad}   ·   HOSTILES ${foes}`, VIEW_W - 24, 44, 13, COLORS.dim, 'right', 700, 1);
}

function drawInitiative(ctx, game) {
  const y = 66;
  text(ctx, 'TURN ORDER', 24, y + 19, 11, COLORS.faint, 'left', 800, 2);
  const order = initiative(game);
  const chipW = 86, gap = 6;
  let x = 112;
  for (const u of order) {
    const isSel = u.id === game.selectedId;
    const spent = u.side === 'player' && u.ap <= 0;
    ctx.fillStyle = isSel ? 'rgba(34,230,255,0.20)' : 'rgba(11,21,46,0.92)';
    rr(ctx, x, y, chipW, 38, 7); ctx.fill();
    ctx.strokeStyle = isSel ? COLORS.cyan : u.side === 'player' ? COLORS.panelEdge : 'rgba(255,46,136,0.55)';
    ctx.lineWidth = isSel ? 2 : 1;
    rr(ctx, x, y, chipW, 38, 7); ctx.stroke();
    // Glyph disc.
    ctx.beginPath();
    ctx.arc(x + 17, y + 19, 12, 0, Math.PI * 2);
    ctx.fillStyle = u.color; ctx.fill();
    text(ctx, u.glyph.toUpperCase(), x + 17, y + 20, 14, '#04101f', 'center', 900);
    text(ctx, u.name, x + 34, y + 13, 10.5, spent ? COLORS.faint : COLORS.ink, 'left', 800);
    bar(ctx, x + 34, y + 22, 44, 5, u.hp / u.maxHp, u.side === 'player' ? COLORS.green : COLORS.magenta);
    if (u.disabled > 0) text(ctx, '✕', x + chipW - 10, y + 12, 13, COLORS.violet, 'center', 900);
    else if (u.overwatch) text(ctx, '◉', x + chipW - 10, y + 12, 12, COLORS.amber, 'center', 900);
    x += chipW + gap;
    if (x > VIEW_W - chipW) break;
  }
}

function drawTile(ctx, game, col, row) {
  const x = BOARD_X + col * TILE, y = BOARD_Y + row * TILE;
  const kind = game.grid[row][col];
  const checker = (col + row) % 2 === 0;
  ctx.fillStyle = checker ? '#0e1c3d' : '#0a1730';
  ctx.fillRect(x, y, TILE, TILE);
  // Deck plate seams and rivets.
  ctx.strokeStyle = 'rgba(70,120,220,0.28)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
  ctx.strokeStyle = 'rgba(70,120,220,0.12)';
  ctx.strokeRect(x + 6.5, y + 6.5, TILE - 13, TILE - 13);
  ctx.fillStyle = 'rgba(140,180,255,0.35)';
  for (const [dx, dy] of [[5, 5], [TILE - 5, 5], [5, TILE - 5], [TILE - 5, TILE - 5]]) {
    ctx.beginPath(); ctx.arc(x + dx, y + dy, 1.6, 0, Math.PI * 2); ctx.fill();
  }
  // Coordinate etch on the rim.
  if (row === ROWS - 1) text(ctx, String.fromCharCode(65 + col), x + TILE - 8, y + TILE - 8, 9, COLORS.faint, 'center', 700);
  if (col === 0) text(ctx, String(row + 1), x + 8, y + 9, 9, COLORS.faint, 'center', 700);

  const cx = x + TILE / 2, cy = y + TILE / 2;
  if (kind === 'c' || kind === 'C') {
    // Cargo crate: half cover is low, full cover is a tall block.
    const tall = kind === 'C';
    const w = tall ? 50 : 44, h = tall ? 50 : 34;
    const grad = ctx.createLinearGradient(x, y, x, y + TILE);
    grad.addColorStop(0, tall ? '#33507f' : '#2a4470');
    grad.addColorStop(1, '#16294d');
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    rr(ctx, cx - w / 2 + 3, cy - h / 2 + 5, w, h, 5); ctx.fill();
    ctx.fillStyle = grad;
    rr(ctx, cx - w / 2, cy - h / 2, w, h, 5); ctx.fill();
    ctx.strokeStyle = tall ? '#7fb2ff' : '#4d74b8'; ctx.lineWidth = 2;
    rr(ctx, cx - w / 2, cy - h / 2, w, h, 5); ctx.stroke();
    ctx.strokeStyle = 'rgba(160,200,255,0.5)'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - w / 2 + 4, cy - h / 2 + 4); ctx.lineTo(cx + w / 2 - 4, cy + h / 2 - 4);
    ctx.moveTo(cx + w / 2 - 4, cy - h / 2 + 4); ctx.lineTo(cx - w / 2 + 4, cy + h / 2 - 4);
    ctx.stroke();
    text(ctx, tall ? 'FULL COVER' : 'COVER', cx, cy + h / 2 + 1, 8, '#9dc2ff', 'center', 800, 1);
  } else if (kind === '#') {
    ctx.fillStyle = '#1b2c52';
    ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
    ctx.strokeStyle = '#3d5c96'; ctx.lineWidth = 2;
    ctx.strokeRect(x + 4, y + 4, TILE - 8, TILE - 8);
    ctx.fillStyle = 'rgba(255,176,46,0.75)';
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(x + 10 + i * 15, y + TILE / 2);
      ctx.rotate(-0.6);
      ctx.fillRect(-3, -12, 6, 24);
      ctx.restore();
    }
  } else if (kind === 'R') {
    const pulse = 0.65 + 0.35 * Math.sin(game.time * 4 + col + row);
    ctx.fillStyle = `rgba(255,80,30,${0.20 * pulse})`;
    ctx.fillRect(x + 3, y + 3, TILE - 6, TILE - 6);
    ctx.strokeStyle = `rgba(255,120,40,${0.9 * pulse})`; ctx.lineWidth = 2;
    rr(ctx, x + 8, y + 8, TILE - 16, TILE - 16, 6); ctx.stroke();
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = `rgba(255,176,46,${0.85 * pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + 16, y + 20 + i * 12);
      ctx.lineTo(x + TILE - 16, y + 20 + i * 12);
      ctx.stroke();
    }
    text(ctx, '⚠ REACTOR', cx, y + TILE - 9, 8.5, '#ffb02e', 'center', 800, 1);
  } else if (kind === 'E') {
    const pulse = 0.7 + 0.3 * Math.sin(game.time * 3 + col * 2);
    ctx.strokeStyle = `rgba(34,230,255,${0.8 * pulse})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, 19, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(61,255,142,${0.7 * pulse})`; ctx.stroke();
    text(ctx, '⚡', cx, cy + 1, 17, '#bffbff', 'center', 900);
    text(ctx, 'CONDUIT +HIT', cx, y + TILE - 9, 8, '#7fe9ff', 'center', 800, 0.5);
  }
}

function drawRanges(ctx, game) {
  const sel = selectedUnit(game);
  if (!sel || game.phase !== 'player') return;
  // Firing range first (magenta diamond), movement over it (cyan), so both
  // read at a glance in the cover screenshot.
  if (sel.ap > 0) {
    for (const t of fireRangeTiles(game, sel)) {
      const x = BOARD_X + t.col * TILE, y = BOARD_Y + t.row * TILE;
      ctx.fillStyle = COLORS.magentaSoft;
      ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(255,46,136,0.45)'; ctx.lineWidth = 1;
      ctx.strokeRect(x + 2.5, y + 2.5, TILE - 5, TILE - 5);
    }
    if (game.mode === 'move') {
      for (const node of moveRange(game, sel).values()) {
        const x = BOARD_X + node.col * TILE, y = BOARD_Y + node.row * TILE;
        ctx.fillStyle = COLORS.cyanSoft;
        ctx.fillRect(x + 4, y + 4, TILE - 8, TILE - 8);
        ctx.strokeStyle = 'rgba(34,230,255,0.85)'; ctx.lineWidth = 1.5;
        ctx.strokeRect(x + 4.5, y + 4.5, TILE - 9, TILE - 9);
        const c = tileCenter(node.col, node.row);
        ctx.fillStyle = 'rgba(220,255,255,0.9)';
        ctx.beginPath(); ctx.arc(c.x, c.y, 3, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (game.mode === 'ability' && sel.ability) {
      const range = sel.ability === 'hack' ? 4 : 3;
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        if (Math.abs(c - sel.col) + Math.abs(r - sel.row) > range) continue;
        const x = BOARD_X + c * TILE, y = BOARD_Y + r * TILE;
        ctx.strokeStyle = sel.ability === 'hack' ? COLORS.violet : COLORS.green;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.strokeRect(x + 6, y + 6, TILE - 12, TILE - 12);
        ctx.setLineDash([]);
      }
    }
  }
  // Hover outline + path dots.
  if (game.hover) {
    const { col, row } = game.hover;
    const x = BOARD_X + col * TILE, y = BOARD_Y + row * TILE;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
    rr(ctx, x + 3, y + 3, TILE - 6, TILE - 6, 6); ctx.stroke();
    if (game.mode === 'move' && sel.ap > 0) {
      const node = moveRange(game, sel).get(`${col},${row}`);
      if (node) {
        ctx.fillStyle = '#ffffff';
        let prev = tileCenter(sel.col, sel.row);
        for (const step of node.path) {
          const c = tileCenter(step.col, step.row);
          ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3;
          ctx.setLineDash([2, 7]);
          ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(c.x, c.y); ctx.stroke();
          ctx.setLineDash([]);
          prev = c;
        }
      }
    }
  }
}

// Top-down mech sprites, one silhouette per class.
function drawMech(ctx, game, u) {
  const cx = BOARD_X + u.x * TILE + TILE / 2;
  const cy = BOARD_Y + u.y * TILE + TILE / 2;
  const bob = Math.sin(game.time * 2.4 + u.id * 1.7) * 1.2;
  ctx.save();
  ctx.translate(cx, cy + bob);
  // Ground shadow + side ring.
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath(); ctx.ellipse(0, 20 - bob, 21, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = u.side === 'player' ? 'rgba(34,230,255,0.75)' : 'rgba(255,46,136,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, 19 - bob, 23, 8, 0, 0, Math.PI * 2); ctx.stroke();
  if (u.id === game.selectedId && game.phase === 'player') {
    const pulse = 26 + Math.sin(game.time * 5) * 2.5;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 6]); ctx.lineDashOffset = -game.time * 30;
    ctx.beginPath(); ctx.arc(0, 0, pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.rotate(u.facing);
  const body = u.flash > 0 ? '#ffffff' : u.color;
  const dark = '#0a1730';
  ctx.lineJoin = 'round';
  const poly = (pts, fill, stroke = dark, lw = 2) => {
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke();
  };
  if (u.classKey === 'striker') {
    poly([[-14, -13], [4, -9], [10, 0], [4, 9], [-14, 13], [-8, 0]], body); // swept torso
    poly([[8, -14], [26, -20], [12, -6]], u.accent); // arc blade
    poly([[-16, -16], [-22, -24], [-8, -14]], body); // shoulder fin
    poly([[-16, 16], [-22, 24], [-8, 14]], body);
  } else if (u.classKey === 'lancer') {
    poly([[-15, -10], [6, -8], [12, 0], [6, 8], [-15, 10]], body);
    ctx.fillStyle = dark; ctx.fillRect(8, -2.5, 30, 5); // railgun barrel
    ctx.fillStyle = u.accent;
    for (let i = 0; i < 3; i++) ctx.fillRect(14 + i * 8, -5, 3, 10);
    poly([[-15, -10], [-24, -18], [-18, -4]], body);
    poly([[-15, 10], [-24, 18], [-18, 4]], body);
  } else if (u.classKey === 'aegis') {
    poly([[-14, -16], [8, -14], [16, 0], [8, 14], [-14, 16], [-18, 0]], body);
    poly([[14, -18], [22, 0], [14, 18], [10, 0]], u.accent); // shield prow
    ctx.fillStyle = dark; ctx.fillRect(6, -12, 10, 5); ctx.fillRect(6, 7, 10, 5);
  } else if (u.classKey === 'wraith') {
    ctx.globalAlpha = 0.82 + 0.18 * Math.sin(game.time * 3 + u.id);
    poly([[-16, -6], [2, -12], [16, 0], [2, 12], [-16, 6], [-10, 0]], body);
    poly([[-12, -14], [-24, -22], [-6, -8]], u.accent);
    poly([[-12, 14], [-24, 22], [-6, 8]], u.accent);
    ctx.globalAlpha = 1;
  } else if (u.classKey === 'drone') {
    ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fillStyle = body; ctx.fill(); ctx.strokeStyle = dark; ctx.lineWidth = 2; ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + game.time * 6;
      ctx.strokeStyle = u.accent; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 12, Math.sin(a) * 12);
      ctx.lineTo(Math.cos(a) * 20, Math.sin(a) * 20);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(4, 0, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = COLORS.magenta; ctx.beginPath(); ctx.arc(5, 0, 2.4, 0, Math.PI * 2); ctx.fill();
  } else if (u.classKey === 'turret') {
    ctx.fillStyle = '#26355c';
    rr(ctx, -19, -19, 38, 38, 6); ctx.fill();
    ctx.strokeStyle = dark; ctx.lineWidth = 2; rr(ctx, -19, -19, 38, 38, 6); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fillStyle = body; ctx.fill(); ctx.stroke();
    ctx.fillStyle = dark; ctx.fillRect(8, -6, 26, 4.5); ctx.fillRect(8, 2, 26, 4.5);
    ctx.fillStyle = u.accent; ctx.fillRect(30, -6, 4, 4.5); ctx.fillRect(30, 2, 4, 4.5);
  } else if (u.classKey === 'heavy') {
    poly([[-18, -18], [10, -16], [20, 0], [10, 16], [-18, 18], [-22, 0]], body);
    poly([[-6, -22], [8, -26], [12, -14], [-2, -12]], u.accent); // pauldrons
    poly([[-6, 22], [8, 26], [12, 14], [-2, 12]], u.accent);
    ctx.fillStyle = dark; ctx.fillRect(14, -9, 22, 6); ctx.fillRect(14, 3, 22, 6);
    ctx.fillStyle = '#ffd3dc';
    for (let i = 0; i < 3; i++) { ctx.fillRect(18 + i * 7, -11, 3, 10); ctx.fillRect(18 + i * 7, 1, 3, 10); }
  }
  // Cockpit eye.
  if (u.classKey !== 'drone') {
    ctx.fillStyle = '#04101f';
    ctx.beginPath(); ctx.arc(2, 0, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = u.accent;
    ctx.beginPath(); ctx.arc(3.5, 0, 3.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // Shield bubble.
  if (u.shield > 0) {
    ctx.strokeStyle = `rgba(80,200,255,${0.35 + 0.2 * Math.sin(game.time * 3 + u.id)})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, 27, 0, Math.PI * 2); ctx.stroke();
  }
  // Name, HP/shield bars, AP pips.
  const label = u.side === 'player' ? `${u.callsign} · ${u.name}` : u.name;
  ctx.font = '800 10px "Segoe UI", system-ui, sans-serif';
  const tw = ctx.measureText(label).width + 10;
  ctx.fillStyle = 'rgba(4,10,24,0.82)';
  rr(ctx, cx - tw / 2, cy - 46, tw, 15, 4); ctx.fill();
  text(ctx, label, cx, cy - 38, 10, u.side === 'player' ? '#c9f6ff' : '#ffd3e7', 'center', 800);
  bar(ctx, cx - 22, cy - 29, 44, 6, u.hp / u.maxHp,
    u.hp / u.maxHp > 0.35 ? (u.side === 'player' ? COLORS.green : COLORS.magenta) : COLORS.red);
  if (u.maxShield > 0) bar(ctx, cx - 22, cy - 21, 44, 4, u.shield / u.maxShield, '#4dc9ff');
  text(ctx, `${u.hp}`, cx + 27, cy - 26, 10, COLORS.ink, 'left', 800);
  if (u.side === 'player') {
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.arc(cx - 8 + i * 16, cy + 30, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = i < u.ap ? COLORS.cyan : 'rgba(255,255,255,0.15)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(4,10,24,0.8)'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    text(ctx, 'AP', cx + 17, cy + 30, 8.5, COLORS.dim, 'left', 800);
  }
  if (u.overwatch) {
    ctx.fillStyle = 'rgba(255,176,46,0.92)';
    ctx.beginPath(); ctx.arc(cx + 24, cy - 40, 9, 0, Math.PI * 2); ctx.fill();
    text(ctx, '◉', cx + 24, cy - 39, 12, '#231300', 'center', 900);
  }
  if (u.disabled > 0) {
    text(ctx, '✕ DISABLED', cx, cy + 14, 11, COLORS.violet, 'center', 900, 1);
    ctx.strokeStyle = 'rgba(157,107,255,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 18, cy - 18); ctx.lineTo(cx + 18, cy + 18);
    ctx.moveTo(cx + 18, cy - 18); ctx.lineTo(cx - 18, cy + 18);
    ctx.stroke();
  }
}

function drawEffects(ctx, game) {
  for (const e of game.effects) {
    const k = Math.min(1, e.t / e.life);
    if (e.kind === 'tracer' || e.kind === 'beam') {
      const a = tileCenter(e.from.col, e.from.row);
      const b = tileCenter(e.to.col, e.to.row);
      const alpha = 1 - k;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const [w, style] of [[7, 'rgba(255,255,255,0.18)'], [3, e.color], [1.4, '#ffffff']]) {
        ctx.strokeStyle = style; ctx.lineWidth = w; ctx.globalAlpha = alpha;
        ctx.beginPath();
        if (e.kind === 'beam') {
          const steps = 7;
          ctx.moveTo(a.x, a.y);
          for (let i = 1; i < steps; i++) {
            const t = i / steps;
            const jitter = Math.sin(i * 12.9898 + e.from.col * 7) * 9 * (1 - Math.abs(t - 0.5) * 2);
            ctx.lineTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + jitter);
          }
          ctx.lineTo(b.x, b.y);
        } else {
          ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        }
        ctx.stroke();
      }
      ctx.fillStyle = '#ffffff'; ctx.globalAlpha = alpha;
      ctx.beginPath(); ctx.arc(b.x, b.y, 4 + k * 8, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (e.kind === 'blade') {
      const b = tileCenter(e.to.col, e.to.row);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = e.color; ctx.lineWidth = 5; ctx.globalAlpha = 1 - k;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 26, -1.2 + k * 2.4, 0.4 + k * 2.4);
      ctx.stroke();
      ctx.restore();
    } else if (e.kind === 'explosion') {
      const c = tileCenter(e.col, e.row);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 26; i++) {
        const ang = prand(i * 7 + e.col * 31 + e.row) * Math.PI * 2;
        const dist = k * (18 + prand(i * 13 + 5) * 38);
        ctx.fillStyle = i % 3 ? '#ffb02e' : '#ff5e3a';
        ctx.globalAlpha = 1 - k;
        ctx.beginPath();
        ctx.arc(c.x + Math.cos(ang) * dist, c.y + Math.sin(ang) * dist, 3.5 * (1 - k) + 1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (e.kind === 'ring') {
      const c = tileCenter(e.col, e.row);
      ctx.strokeStyle = e.color; ctx.lineWidth = 3; ctx.globalAlpha = 1 - k;
      ctx.beginPath(); ctx.arc(c.x, c.y, 12 + k * 26, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (e.kind === 'damage') {
      const c = tileCenter(e.col, e.row);
      const rise = k * 34;
      ctx.globalAlpha = 1 - k * k;
      ctx.font = '900 19px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(2,6,16,0.9)';
      ctx.strokeText(e.text, c.x, c.y - 34 - rise);
      ctx.fillStyle = e.color;
      ctx.fillText(e.text, c.x, c.y - 34 - rise);
      ctx.globalAlpha = 1;
    }
  }
}

function drawPanel(ctx, game) {
  ctx.fillStyle = 'rgba(8,17,40,0.92)';
  rr(ctx, PANEL_X - 8, 112, PANEL_W + 16, 520, 12); ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge; ctx.lineWidth = 1.5;
  rr(ctx, PANEL_X - 8, 112, PANEL_W + 16, 520, 12); ctx.stroke();

  const sel = selectedUnit(game);
  if (sel) {
    // Portrait disc + identity.
    ctx.beginPath(); ctx.arc(PANEL_X + 34, 152, 28, 0, Math.PI * 2);
    ctx.fillStyle = sel.color; ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, sel.glyph, PANEL_X + 34, 154, 30, '#04101f', 'center', 900);
    text(ctx, `${sel.callsign.toUpperCase()} — ${sel.name}`, PANEL_X + 74, 138, 21, COLORS.ink, 'left', 800, 0.5);
    text(ctx, sel.weapon, PANEL_X + 74, 160, 14, COLORS.cyan, 'left', 700);
    // AP pips, big.
    for (let i = 0; i < 2; i++) {
      ctx.beginPath(); ctx.arc(PANEL_X + 82 + i * 26, 186, 9, 0, Math.PI * 2);
      ctx.fillStyle = i < sel.ap ? COLORS.cyan : 'rgba(255,255,255,0.14)'; ctx.fill();
    }
    text(ctx, `ACTION POINTS ${sel.ap}/2`, PANEL_X + 140, 186, 12, COLORS.dim, 'left', 800, 1);
    // Hull + shield.
    text(ctx, `HULL ${sel.hp}/${sel.maxHp}`, PANEL_X, 216, 12, COLORS.dim, 'left', 800, 1);
    bar(ctx, PANEL_X + 110, 210, PANEL_W - 110, 11, sel.hp / sel.maxHp, COLORS.green);
    text(ctx, `SHIELD ${sel.shield}/${sel.maxShield}`, PANEL_X, 238, 12, COLORS.dim, 'left', 800, 1);
    bar(ctx, PANEL_X + 110, 232, PANEL_W - 110, 11, sel.maxShield ? sel.shield / sel.maxShield : 0, '#4dc9ff');
    // Stat chips.
    const chips = [
      `MOVE ${sel.move}`, `RANGE ${sel.range[0]}–${sel.range[1]}`,
      `DMG ${damagePreview(game, sel)}`, `HIT ${sel.baseHit}%`,
    ];
    chips.forEach((chip, i) => {
      const w = PANEL_W / 4 - 5;
      const x = PANEL_X + i * (PANEL_W / 4 + 1.5);
      ctx.fillStyle = 'rgba(34,230,255,0.10)';
      rr(ctx, x, 256, w, 30, 6); ctx.fill();
      ctx.strokeStyle = 'rgba(34,230,255,0.4)'; ctx.lineWidth = 1;
      rr(ctx, x, 256, w, 30, 6); ctx.stroke();
      text(ctx, chip, x + w / 2, 272, 13, COLORS.ink, 'center', 800);
    });
    text(ctx, game.mode === 'fire' ? 'Click a magenta-range hostile to fire.'
      : game.mode === 'ability' ? 'Click a highlighted target for the ability.'
        : 'Cyan tiles: move. Magenta tiles: firing range.',
      PANEL_X, 300, 13, COLORS.amber, 'left', 700);
  }

  // Buttons.
  for (const b of buttonRects(game)) {
    if (b.id === 'advance') continue; // drawn with the overlay
    const fill = !b.enabled ? 'rgba(30,44,80,0.55)'
      : b.primary ? 'rgba(255,46,136,0.85)'
        : b.active ? 'rgba(34,230,255,0.32)' : 'rgba(18,36,78,0.95)';
    ctx.fillStyle = fill;
    rr(ctx, b.x, b.y, b.w, b.h, 9); ctx.fill();
    ctx.strokeStyle = b.active ? COLORS.cyan : b.primary ? '#ff7ab5' : COLORS.panelEdge;
    ctx.lineWidth = b.active ? 2.5 : 1.5;
    rr(ctx, b.x, b.y, b.w, b.h, 9); ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + (b.hint ? b.h / 2 - 9 : b.h / 2),
      b.primary ? 19 : 15, b.enabled ? '#ffffff' : COLORS.faint, 'center', 800, 1);
    if (b.hint) text(ctx, b.hint, b.x + b.w / 2, b.y + b.h / 2 + 12, 11, b.enabled ? '#bfe9ff' : COLORS.faint, 'center', 600);
    if (b.key && b.h >= 40) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      rr(ctx, b.x + 6, b.y + 6, b.key.length > 2 ? 44 : 20, 18, 4); ctx.fill();
      text(ctx, b.key, b.x + 6 + (b.key.length > 2 ? 22 : 10), b.y + 16, 10, '#dceaff', 'center', 800);
    }
  }

  // Hit preview / hover intel / legend.
  const intelY = 538;
  const hoverUnit = game.hover ? unitAt(game, game.hover.col, game.hover.row) : null;
  ctx.fillStyle = 'rgba(5,11,26,0.85)';
  rr(ctx, PANEL_X, intelY, PANEL_W, 84, 9); ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge; ctx.lineWidth = 1;
  rr(ctx, PANEL_X, intelY, PANEL_W, 84, 9); ctx.stroke();
  if (sel && hoverUnit && hoverUnit.side === 'enemy' && canShoot(game, sel, hoverUnit) && sel.ap > 0) {
    const { total, parts } = hitChance(game, sel, hoverUnit);
    text(ctx, `🎯 ${total}% TO HIT`, PANEL_X + 14, intelY + 22, 21,
      total >= 65 ? COLORS.green : total >= 45 ? COLORS.amber : COLORS.red, 'left', 900);
    text(ctx, `${damagePreview(game, sel)} DMG → ${hoverUnit.name} (hull ${hoverUnit.hp}` +
      `${hoverUnit.shield ? ` + shield ${hoverUnit.shield}` : ''})`,
      PANEL_X + PANEL_W - 14, intelY + 22, 13, COLORS.ink, 'right', 700);
    text(ctx, parts.map((p) => `${p.label} ${p.value > 0 ? '+' : ''}${p.value}`).join('   ·   '),
      PANEL_X + 14, intelY + 50, 12.5, COLORS.dim, 'left', 600);
    text(ctx, 'Click the hostile to fire (1 AP).', PANEL_X + 14, intelY + 70, 12, COLORS.amber, 'left', 700);
  } else if (hoverUnit) {
    text(ctx, `${hoverUnit.callsign} — ${hoverUnit.name}`, PANEL_X + 14, intelY + 20, 15, COLORS.ink, 'left', 800);
    text(ctx, `Hull ${hoverUnit.hp}/${hoverUnit.maxHp} · Shield ${hoverUnit.shield}/${hoverUnit.maxShield} · ` +
      `${hoverUnit.weapon} range ${hoverUnit.range[0]}–${hoverUnit.range[1]}, dmg ${hoverUnit.damage}` +
      (hoverUnit.disabled ? ' · DISABLED' : '') + (hoverUnit.overwatch ? ' · OVERWATCH' : ''),
      PANEL_X + 14, intelY + 44, 12.5, COLORS.dim, 'left', 600);
    text(ctx, hoverUnit.side === 'player' ? 'Click to select this mech.' : 'Out of firing range or no line of sight.',
      PANEL_X + 14, intelY + 66, 12, COLORS.amber, 'left', 700);
  } else if (game.hover) {
    const terrain = terrainAt(game, game.hover.col, game.hover.row);
    text(ctx, `${String.fromCharCode(65 + game.hover.col)}${game.hover.row + 1} — ${terrain.name}`,
      PANEL_X + 14, intelY + 20, 15, COLORS.ink, 'left', 800);
    const detail = terrain.cover ? `Units beside it gain ${terrain.cover}% cover against fire from beyond it.`
      : terrain.hazard ? 'A unit ending its activation here takes 3 damage.'
        : terrain.conduit ? 'Standing here: +10% hit chance and +1 damage.'
          : terrain.blocksSight ? 'Blocks movement and line of sight.'
            : 'Open deck. No cover, no hazards.';
    text(ctx, detail, PANEL_X + 14, intelY + 44, 12.5, COLORS.dim, 'left', 600);
    text(ctx, 'Hover a hostile in magenta range for the hit preview.',
      PANEL_X + 14, intelY + 66, 12, COLORS.amber, 'left', 700);
  } else {
    text(ctx, 'TACTICAL LEGEND', PANEL_X + 14, intelY + 18, 12, COLORS.faint, 'left', 800, 2);
    const rows = [
      [COLORS.cyan, 'cyan tiles = movement range'],
      [COLORS.magenta, 'magenta tiles = firing range'],
      [COLORS.amber, '◉ = overwatch   ✕ = hacked / disabled'],
    ];
    rows.forEach(([color, label], i) => {
      ctx.fillStyle = color;
      ctx.fillRect(PANEL_X + 14, intelY + 32 + i * 17, 14, 10);
      text(ctx, label, PANEL_X + 36, intelY + 38 + i * 17, 12.5, COLORS.dim, 'left', 600);
    });
  }
}

function drawLogAndHints(ctx, game) {
  // Combat log under the board.
  const y = BOARD_Y + ROWS * TILE + 14;
  const lines = game.log.slice(-3);
  lines.forEach((line, i) => {
    const color = line.kind === 'good' ? COLORS.green : line.kind === 'bad' ? '#ff8a8a' : COLORS.dim;
    text(ctx, `▸ ${line.text}`, 24, y + i * 19, 13, color, 'left', 600);
  });
  // Hint bar.
  ctx.fillStyle = 'rgba(8,17,40,0.9)';
  ctx.fillRect(0, VIEW_H - 30, VIEW_W, 30);
  ctx.fillStyle = COLORS.panelEdge;
  ctx.fillRect(0, VIEW_H - 30, VIEW_W, 1);
  const hint = game.messageTimer > 0 && game.message
    ? game.message
    : 'Click mech to select · cyan = move · click hostile in magenta = fire · 1/2/3/4 actions · Tab next mech · Enter end turn · R restart · M mute';
  text(ctx, hint, VIEW_W / 2, VIEW_H - 15, 13, game.messageTimer > 0 ? COLORS.amber : COLORS.dim, 'center', 600);
}

function drawOverlay(ctx, game) {
  if (!['victory', 'campaign', 'defeat'].includes(game.phase)) return;
  ctx.fillStyle = 'rgba(3,7,18,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 640, h = 470, x = VIEW_W / 2 - w / 2, y = 96;
  ctx.fillStyle = 'rgba(9,19,44,0.97)';
  rr(ctx, x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = game.phase === 'defeat' ? COLORS.red : COLORS.cyan;
  ctx.lineWidth = 2.5;
  rr(ctx, x, y, w, h, 16); ctx.stroke();
  const title = game.phase === 'campaign' ? '★ STARLANE SECURED ★'
    : game.phase === 'victory' ? 'SECTOR CLEAR' : 'SQUAD LOST';
  text(ctx, title, VIEW_W / 2, y + 52, 40, game.phase === 'defeat' ? '#ff8a8a' : '#c9f6ff', 'center', 900, 2);
  text(ctx, game.message, VIEW_W / 2, y + 92, 16, COLORS.dim, 'center', 600);
  // Sector map: three nodes on the starlane.
  const mapY = y + 160;
  ctx.strokeStyle = COLORS.panelEdge; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x + 110, mapY); ctx.lineTo(x + w - 110, mapY); ctx.stroke();
  SECTORS.forEach((sector, i) => {
    const nx = x + 110 + i * ((w - 220) / 2);
    const cleared = i < game.sectorIndex || (i === game.sectorIndex && game.phase !== 'defeat');
    const current = i === game.sectorIndex;
    ctx.beginPath(); ctx.arc(nx, mapY, current ? 26 : 20, 0, Math.PI * 2);
    ctx.fillStyle = cleared ? COLORS.cyan : current ? COLORS.magenta : '#16294d';
    ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, cleared ? '✓' : String(i + 1), nx, mapY + 1, 19, '#04101f', 'center', 900);
    text(ctx, sector.name.split('—')[1].trim(), nx, mapY + 44, 11, COLORS.dim, 'center', 800, 1);
  });
  // Campaign stats.
  const s = game.stats;
  const accuracy = s.shots ? Math.round((s.hits / s.shots) * 100) : 0;
  const stats = [
    ['ROUNDS', String(game.round)], ['KILLS', String(s.kills)],
    ['ACCURACY', `${accuracy}%`], ['HACKS', String(s.hacks)],
    ['MECHS LOST', String(s.losses)],
  ];
  stats.forEach(([label, value], i) => {
    const sx = x + 70 + i * ((w - 140) / 4);
    text(ctx, value, sx, y + 268, 30, COLORS.ink, 'center', 900);
    text(ctx, label, sx, y + 296, 11, COLORS.faint, 'center', 800, 1);
  });
  text(ctx, game.phase === 'victory'
    ? 'Surviving mechs carry their damage forward (+4 hull repaired).'
    : game.phase === 'campaign'
      ? 'All three sectors cleared. The docking spine, reactor ring and command deck are ours.'
      : 'The rogue machines keep the deck… this time.',
    VIEW_W / 2, y + 344, 14, COLORS.dim, 'center', 600);
  for (const b of buttonRects(game)) {
    if (b.id !== 'advance') continue;
    ctx.fillStyle = 'rgba(255,46,136,0.9)';
    rr(ctx, b.x, b.y, b.w, b.h, 10); ctx.fill();
    ctx.strokeStyle = '#ff7ab5'; ctx.lineWidth = 2;
    rr(ctx, b.x, b.y, b.w, b.h, 10); ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2, 20, '#ffffff', 'center', 800, 1);
  }
}

export function render(ctx, game) {
  drawBackground(ctx, game);
  drawTopBar(ctx, game);
  drawInitiative(ctx, game);
  // Board frame.
  ctx.fillStyle = 'rgba(4,10,24,0.85)';
  rr(ctx, BOARD_X - 8, BOARD_Y - 8, COLS * TILE + 16, ROWS * TILE + 16, 12); ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge; ctx.lineWidth = 2;
  rr(ctx, BOARD_X - 8, BOARD_Y - 8, COLS * TILE + 16, ROWS * TILE + 16, 12); ctx.stroke();
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) drawTile(ctx, game, c, r);
  drawRanges(ctx, game);
  // Units back-to-front.
  const units = living(game).slice().sort((a, b) => a.y - b.y);
  for (const u of units) drawMech(ctx, game, u);
  drawEffects(ctx, game);
  drawPanel(ctx, game);
  drawLogAndHints(ctx, game);
  drawOverlay(ctx, game);
  // Distance readout for a hovered hostile (helps judge range at a glance).
  const sel = selectedUnit(game);
  if (sel && game.hover) {
    const target = unitAt(game, game.hover.col, game.hover.row);
    if (target && target.side === 'enemy') {
      const a = tileCenter(sel.col, sel.row);
      const b = tileCenter(target.col, target.row);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 6]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.setLineDash([]);
      text(ctx, `${manhattan(sel, target)} tiles`, (a.x + b.x) / 2, (a.y + b.y) / 2 - 12, 12, '#ffffff', 'center', 800);
    }
  }
}
