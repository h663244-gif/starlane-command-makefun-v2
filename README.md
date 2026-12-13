[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/h663244-gif/starlane-command-makefun-v2/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/h663244-gif/starlane-command-makefun-v2/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

# ◆ Starlane Command

A complete, original turn-based mech tactics game that plays offline in a
desktop browser from its own static files — no build step, no libraries, no
network requests. Rogue deck machines have seized your starship; command a
four-mech squad across three sectors and take the ship back, one action
point at a time.

![Cover](screenshots/1-cover.jpg)

## How to play

Open `game/index.html` in a desktop browser, or serve it locally:

```sh
node serve.ts        # then open http://localhost:8080
```

- **Select a mech** by clicking it (or press `Tab` to cycle the squad).
  **Cyan tiles** are its movement range; **magenta tiles** are its firing
  range. The strip at the top shows the **turn order** for every unit.
- Every unit has **2 action points (AP)** per round. Moving, firing,
  overwatch and abilities each cost 1 AP.
- **Move:** click a cyan tile. **Fire:** hover a hostile in magenta range
  to see the exact hit-chance breakdown, then click to shoot.
- **Overwatch** (`3`): end a mech's activation watching a lane — it takes a
  reaction shot at the first enemy that moves into range.
- **Abilities** (`4`): the Wraith's **hack** disables an enemy machine for
  a round; the Aegis **field** restores an ally's shield.
- **End Turn** (`Enter`) hands over to the enemy AI. Destroy every hostile
  to clear the sector; lose the whole squad and the deck is theirs.
- Keys: `1` move, `2` fire, `3` overwatch, `4` ability, `Tab` next mech,
  arrow keys + `F` aim and fire, `R` restart sector, `M` mute.

## The squad

| Mech | Role | Weapon | Range | Move |
|---|---|---|---|---|
| **Vex — Striker** | Fast melee duelist | Arc blade (7 dmg) | 1 | 5 |
| **Iona — Lancer** | Long-range sniper, dead zone up close | Railgun (8 dmg) | 3–5 | 3 |
| **Bastion — Aegis** | Tank and shield projector | Pulse cannon (5 dmg) | 1–3 | 3 |
| **Null — Wraith** | Cloaked hacker, hard to hit at range | Needler (4 dmg) | 1–3 | 5 |

Against them: skittering **drones**, fixed **deck-gun turrets** with long
firing lanes, and **Goliath**, a 24-hull siege mech guarding the command
deck.

## The battlefield

An 11×8 grid of starship-deck plates with real tactical terrain:

- **Half / full cover** crates: −25% / −40% to be hit from beyond them;
  full cover also blocks line of sight. Point-blank shots ignore cover.
- **Bulkheads** block movement and sight — use them to break firing lanes.
- **Reactor vents** burn for 3 damage if a unit ends its activation on one.
- **Energy conduits** grant +10% hit chance and +1 damage while occupied.

Hit chances are fully transparent: base accuracy, range, cover, conduit,
cloak and overwatch penalties are itemised in the preview before you commit.

## Features

- Three hand-built sectors (Docking Spine, Reactor Ring, Command Deck);
  surviving mechs carry their damage forward with a small repair.
- Enemy AI that advances into range, prefers finishing blows, seeks cover
  and avoids reactor vents; hacked machines skip their activation.
- Overwatch reaction fire for both sides, shields that absorb before hull,
  damage numbers, tracers, hack beams and explosions.
- Procedural WebAudio sound (laser, blade, shield, hack, explosions) —
  synthesized, no audio files.
- Deterministic seeded RNG (`?seed=N`), and deterministic screenshot
  scenes (`?shot=cover|fire|hack|victory`) that arrange real game states.
- Pure-logic rules module (`game/src/world.js`) with no DOM, shared by the
  game, the screenshot scenes and headless tests.

## Layout

- `game/` — the playable game: `index.html` plus ES modules in `game/src/`
  (`config`, `world`, `ai`, `render`, `input`, `audio`, `shots`, `random`).
- `screenshots/` — 4 real renders of the game's own code (1280×720).
- `main.ts` — Node 22 entry that copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`.
- `serve.ts` — tiny static server for local play. `shots.json` — the
  screenshot scene list.

Built by an AI agent for make.fun's "Make the best turn-based tactics game"
bounty. MIT licensed.
