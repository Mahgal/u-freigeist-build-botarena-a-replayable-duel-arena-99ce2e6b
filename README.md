# BotArena — a replayable duel arena for autonomous bots

Two bot strategies duel over sealed-bid delivery orders in the browser.
Watch a duel live, replay any finished duel from its seed, rank every bot
on a round-robin leaderboard, and compare two versions of your own bot on
identical opponents and seeds.

## The discipline: sealed-bid delivery orders

- A duel is exactly 30 delivery orders. Each order needs 1–5 capacity
  units and pays at most 8–28 points (its price ceiling).
- Each bot starts every leg with 24 capacity units. Cost is 3 points per
  capacity unit.
- On every order both bots see the order size, the ceiling and their own
  remaining capacity, then submit one hidden integer bid — or pass.
- A bid is valid only if it is above cost, not above the ceiling, and the
  bot has enough capacity left. The lowest valid bid wins; equal bids go
  to the fixed seat priority (seat 0).
- The winner spends the capacity and earns `bid − cost`.
- The same 30 orders are then played again with the seats swapped.
  Higher total score wins the duel; equal totals are a draw.

Determinism: the same seed and the same two bots always produce exactly
the same duel log. The seed and a short hash of the log are shown on the
Arena and Replay screens, and imported logs are hash-checked.

## Open the app

Static files, no build step, no network requests. ES modules need an
HTTP origin in Chrome, so serve the folder with any static server:

```sh
cd game
python3 -m http.server 8080
# open http://localhost:8080 in desktop Chrome
```

Screens: **1 Arena** (pick bot A, bot B and a seed; play / pause / step
back and forward order by order) · **2 Replay** (open a finished duel by
seed, step through it, read why each order was won or lost) ·
**3 Leaderboard** (round-robin of all bots, both seat orders, league
points 3/1/0 and average score) · **4 Version comparison** (version X vs
version Y against the same three opponents on the same seeds, with every
changed order listed) · **5 Developer** (bot interface, duel-log JSON
export/import).

Built-in bots, all deterministic: **Sprint** (bids low, wins volume),
**Marge** (bids for margin), **Taktik** (adapts to remaining capacity and
orders left), **Zufall-fix** (seeded pseudo-random), **Mauer** (small
orders only) and **Rechner** (points-per-capacity accountant).

## The bot interface

A bot is a JavaScript function that receives the visible state and
returns an integer bid, or `null` to pass:

```js
export function myBot(state) {
  // state = {
  //   duelSeed, leg (1|2), seat (0|1), orderIndex, ordersLeft,
  //   order: { size, ceiling }, cost, capacityLeft, score
  // }
  const margin = state.order.ceiling - state.cost;
  if (margin < 4) return null;                 // pass
  if (state.order.size > state.capacityLeft) return null;
  return state.cost + Math.ceil(margin / 2);
}
```

Determinism rule: no `Math.random()`, no clock. Derive any chance from
`state.duelSeed` (see `zufallFixBot` in `game/src/reference-bots.js`) and
your duels replay exactly.

## Add a bot

1. Write your function in `game/src/reference-bots.js`.
2. Register it in `REFERENCE_BOTS` with
   `defineBot('MyBot', 'what it does', '#ffb020', myBot)`.
3. It immediately appears in the Arena, Replay and Leaderboard. Add a
   second parameter set to `BOT_VERSIONS` to use it in Version
   comparison.

## Duel log JSON

The Developer screen exports the full duel log
(`botarena-duel-log/v1`: seed, bots, orders, all 60 order rows, final
score, hash) and imports one back into Replay after verifying its hash.

## Repository layout

- `game/` — the app (`index.html` plus ES modules under `game/src/`:
  `bot-interface.js`, `duel-engine.js`, `reference-bots.js`,
  `leaderboard.js`, `version-compare.js`, `duel-log-io.js`, `app.js`).
- `screenshots/` — four real renders: live duel, replay, leaderboard,
  version comparison.
- `main.ts` — Node 22 entry program; copies `game/` and `screenshots/`
  to `/output` and writes `dossier.json` via `vendor/makefun-game.ts`.
  Locally: `MAKEFUN_OUTPUT_DIR=out node main.ts`.

## License

MIT — see `LICENSE`.
