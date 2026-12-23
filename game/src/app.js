// BotArena screens: Arena (live duel), Replay, Leaderboard, Version comparison, Developer.
// Every screen is driven by the real deterministic engine in duel-engine.js.
import { runDuel, explainOrder } from './duel-engine.js';
import { REFERENCE_BOTS, BOT_VERSIONS, botByName } from './reference-bots.js';
import { roundRobinLeaderboard, LEADERBOARD_SEEDS } from './leaderboard.js';
import { compareBotVersions, COMPARE_SEEDS } from './version-compare.js';
import { exportDuelLogJson, importDuelLogJson, downloadDuelLog } from './duel-log-io.js';
import { START_CAPACITY } from './bot-interface.js';

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);

const state = {
  screen: params.get('screen') || 'arena',
  arena: { a: params.get('a') || 'Marge', b: params.get('b') || 'Taktik',
           seed: params.get('seed') || 'arena-7', step: Number(params.get('step') || 15), playing: false },
  replay: { a: 'Marge', b: 'Taktik', seed: params.get('seed') || 'arena-7',
            step: Number(params.get('rstep') || 45), imported: null },
  compare: { x: 'Taktik v1', y: 'Taktik v2' },
};
let timer = null;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const bidText = (bid) => (bid === null ? 'PASS' : String(bid));

function botOptions(selected, bots = REFERENCE_BOTS) {
  return bots.map((b) => '<option value="' + esc(b.name) + '"' +
    (b.name === selected ? ' selected' : '') + '>' + esc(b.name) + '</option>').join('');
}

function setScreen(name) {
  state.screen = name;
  stopPlaying();
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.screen === name));
  ({ arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard,
     compare: renderCompare, developer: renderDeveloper })[name]();
}

document.querySelectorAll('.tab').forEach((t) =>
  t.addEventListener('click', () => setScreen(t.dataset.screen)));

function stopPlaying() {
  if (timer) { clearInterval(timer); timer = null; }
  state.arena.playing = false;
}

/* ---------- shared duel view ---------- */

function duelView(log, step) {
  const botA = botByName(log.botA), botB = botByName(log.botB);
  const row = log.rows[Math.max(0, Math.min(59, step - 1))];
  const started = step > 0;
  const score = started ? row.scoreAfter : [0, 0];
  const cap = started ? row.capacityAfter : [START_CAPACITY, START_CAPACITY];
  const card = (bot, i) => {
    const won = started && row.winner === (i === 0 ? 'A' : 'B');
    const bid = started ? row.bids[i] : null;
    const pips = Array.from({ length: START_CAPACITY }, (_, k) =>
      '<i class="' + (k < cap[i] ? 'on' : '') + '"></i>').join('');
    return '<section class="bot-card' + (won ? ' won' : '') + '" style="--bot:' + bot.color + '">' +
      '<div class="bot-name">' + esc(bot.name) + '</div><div class="bot-tag">' + esc(bot.tagline) + '</div>' +
      '<div class="big-score">' + score[i] + ' <small>points</small></div>' +
      '<div class="bid-line"><span class="bid-chip' + (won ? ' win' : bid === null ? ' pass' : '') + '">' +
        (started ? 'bid ' + bidText(bid) : 'ready') + '</span>' +
        (won ? '<span class="earned">+' + row.earned + ' earned</span>' : '') + '</div>' +
      '<div class="cap-row"><span>capacity left</span><span><b>' + cap[i] + '</b> / ' + START_CAPACITY + '</span></div>' +
      '<div class="cap-bar"><div class="cap-fill" style="width:' + (cap[i] / START_CAPACITY * 100) + '%"></div></div>' +
      '<div class="cap-pips">' + pips + '</div></section>';
  };
  const strip = log.rows.map((r, k) =>
    '<i class="' + (k < step ? (r.winner === 'A' ? 'a' : r.winner === 'B' ? 'b' : 'none') : '') +
    (k === step - 1 ? ' now' : '') + (k === 30 ? ' leg2' : '') + '" title="Leg ' + r.leg +
    ' order ' + (r.orderIndex + 1) + '"></i>').join('');
  const orderCard = started
    ? '<section class="order-card"><div class="order-k">LEG ' + row.leg + ' · ORDER ' + (row.orderIndex + 1) +
      ' OF 30' + (row.leg === 2 ? ' · SEATS SWAPPED' : '') + '</div>' +
      '<div class="crates">' + '▦'.repeat(row.size) + '</div>' +
      '<div class="order-size">' + row.size + ' <small>capacity</small></div>' +
      '<div class="order-meta"><span>ceiling<br><b>' + row.ceiling + '</b></span>' +
      '<span>cost<br><b>' + row.cost + '</b></span>' +
      '<span>max margin<br><b>' + (row.ceiling - row.cost) + '</b></span></div></section>'
    : '<section class="order-card"><div class="order-k">READY</div>' +
      '<div class="order-size">VS</div><p class="sub">Press play or step forward.</p></section>';
  return '<div class="versus">' + card(botA, 0) + orderCard + card(botB, 1) + '</div>' +
    '<div class="strip" style="--ca:' + botA.color + ';--cb:' + botB.color + '">' + strip + '</div>';
}

function transport(step, total, idPrefix) {
  return '<div class="transport">' +
    '<button class="btn ghost" id="' + idPrefix + '-back">◀ Step back</button>' +
    '<button class="btn" id="' + idPrefix + '-play">' + (state.arena.playing ? '❚❚ Pause' : '▶ Play') + '</button>' +
    '<button class="btn ghost" id="' + idPrefix + '-fwd">Step forward ▶</button>' +
    '<input type="range" id="' + idPrefix + '-range" min="0" max="' + total + '" value="' + step + '">' +
    '<span class="pos">order ' + step + ' / ' + total + '</span></div>';
}

function recentRows(log, step, count = 5) {
  const from = Math.max(0, step - count);
  const rows = log.rows.slice(from, step).map((r, k) =>
    '<tr class="' + (from + k === step - 1 ? 'now' : '') + '"><td>Leg ' + r.leg + ' · #' + (r.orderIndex + 1) +
    '</td><td class="num">' + r.size + ' cap</td><td class="num">≤ ' + r.ceiling + '</td>' +
    '<td class="num">' + bidText(r.bids[0]) + '</td><td class="num">' + bidText(r.bids[1]) + '</td>' +
    '<td>' + (r.winner === 'none' ? 'unfilled' : esc(r.winner === 'A' ? log.botA : log.botB) + ' +' + r.earned) +
    '</td><td class="num">' + r.scoreAfter[0] + ' : ' + r.scoreAfter[1] + '</td></tr>').join('');
  return '<table><thead><tr><th>Order</th><th class="num">Size</th><th class="num">Ceiling</th>' +
    '<th class="num">' + esc(log.botA) + ' bid</th><th class="num">' + esc(log.botB) + ' bid</th>' +
    '<th>Winner</th><th class="num">Score</th></tr></thead><tbody>' + rows + '</tbody></table>';
}

function seedBadge(log) {
  return '<div class="seed-badge"><div class="k">SEED · DUEL-LOG HASH</div>' +
    '<div class="v">' + esc(log.seed) + '</div><div class="h">#' + log.hash + '</div></div>';
}

/* ---------- 1 · Arena / live duel ---------- */

function renderArena() {
  const s = state.arena;
  const log = runDuel(botByName(s.a), botByName(s.b), s.seed);
  s.step = Math.max(0, Math.min(60, s.step));
  const done = s.step >= 60;
  app.innerHTML =
    '<div class="controls">' +
      '<div class="field"><label>Bot A</label><select id="arena-a">' + botOptions(s.a) + '</select></div>' +
      '<div class="field"><label>Bot B</label><select id="arena-b">' + botOptions(s.b) + '</select></div>' +
      '<div class="field"><label>Seed</label><input type="text" id="arena-seed" value="' + esc(s.seed) + '" size="14"></div>' +
      '<button class="btn" id="arena-new">New duel</button>' +
      '<button class="btn ghost" id="arena-random">Random seed</button>' + seedBadge(log) +
    '</div>' +
    duelView(log, s.step) +
    transport(s.step, 60, 'arena') +
    (done ? '<div class="winner-banner">' + (log.winner === 'draw'
        ? 'Draw — ' + log.finalScore[0] + ' : ' + log.finalScore[1]
        : esc(log.winner === 'A' ? log.botA : log.botB) + ' wins the duel ' +
          log.finalScore[0] + ' : ' + log.finalScore[1]) + '</div>' : '') +
    (s.step > 0 ? '<div class="explain">' + esc(explainOrder(log.rows[s.step - 1], log.botA, log.botB)) + '</div>' : '') +
    '<div class="panel" style="margin-top:12px">' + recentRows(log, s.step) + '</div>';
  const restart = () => {
    s.a = document.getElementById('arena-a').value;
    s.b = document.getElementById('arena-b').value;
    s.seed = document.getElementById('arena-seed').value.trim() || 'arena-7';
    s.step = 0; stopPlaying(); renderArena();
  };
  document.getElementById('arena-new').addEventListener('click', restart);
  document.getElementById('arena-a').addEventListener('change', restart);
  document.getElementById('arena-b').addEventListener('change', restart);
  document.getElementById('arena-random').addEventListener('click', () => {
    s.seed = 'seed-' + Math.floor(Math.random() * 100000);
    s.step = 0; stopPlaying(); renderArena();
  });
  wireTransport('arena', () => s.step, (v) => { s.step = v; renderArena(); }, true);
}

function wireTransport(prefix, get, set, playable) {
  document.getElementById(prefix + '-back').addEventListener('click', () => { stopPlaying(); set(Math.max(0, get() - 1)); });
  document.getElementById(prefix + '-fwd').addEventListener('click', () => { stopPlaying(); set(Math.min(60, get() + 1)); });
  document.getElementById(prefix + '-range').addEventListener('input', (e) => { stopPlaying(); set(Number(e.target.value)); });
  document.getElementById(prefix + '-play').addEventListener('click', () => {
    if (!playable) return;
    if (state.arena.playing) { stopPlaying(); renderArena(); return; }
    if (get() >= 60) set(0);
    state.arena.playing = true;
    timer = setInterval(() => {
      if (state.arena.step >= 60) { stopPlaying(); renderArena(); return; }
      state.arena.step++;
      renderArena();
      if (state.arena.step >= 60) stopPlaying();
    }, 650);
    renderArena();
  });
}

/* ---------- 2 · Replay ---------- */

function renderReplay() {
  const s = state.replay;
  const log = s.imported || runDuel(botByName(s.a), botByName(s.b), s.seed);
  s.step = Math.max(1, Math.min(60, s.step));
  const row = log.rows[s.step - 1];
  app.innerHTML =
    '<div class="replay-hero"><div class="k">REPLAY · SEED</div>' +
      '<div class="seed">' + esc(log.seed) + '</div>' +
      '<div class="hash">duel-log hash #' + log.hash + '</div>' +
      '<div class="sub" style="margin:4px 0 0">' + esc(log.botA) + ' vs ' + esc(log.botB) +
      ' · final ' + log.finalScore[0] + ' : ' + log.finalScore[1] +
      ' · same seed + same bots always rebuilds this exact log</div></div>' +
    '<div class="controls">' +
      '<div class="field"><label>Bot A</label><select id="replay-a">' + botOptions(s.a) + '</select></div>' +
      '<div class="field"><label>Bot B</label><select id="replay-b">' + botOptions(s.b) + '</select></div>' +
      '<div class="field"><label>Seed of finished duel</label><input type="text" id="replay-seed" value="' + esc(s.seed) + '" size="16"></div>' +
      '<button class="btn" id="replay-open">Open replay</button>' +
      '<button class="btn ghost" id="replay-export">Export log JSON</button>' +
    '</div>' +
    duelView(log, s.step) +
    transport(s.step, 60, 'replay') +
    '<div class="explain"><b>Why this order went the way it did:</b> ' +
      esc(explainOrder(row, log.botA, log.botB)) + '</div>' +
    '<div class="panel" style="margin-top:12px">' + recentRows(log, s.step, 6) + '</div>';
  const open = () => {
    s.a = document.getElementById('replay-a').value;
    s.b = document.getElementById('replay-b').value;
    s.seed = document.getElementById('replay-seed').value.trim() || 'arena-7';
    s.imported = null; s.step = 1; renderReplay();
  };
  document.getElementById('replay-open').addEventListener('click', open);
  document.getElementById('replay-export').addEventListener('click', () => downloadDuelLog(log));
  wireTransport('replay', () => s.step, (v) => { s.step = Math.max(1, v); renderReplay(); }, false);
  document.getElementById('replay-play').textContent = '▶ Step through';
  document.getElementById('replay-play').addEventListener('click', () => {
    s.step = s.step >= 60 ? 1 : s.step + 1; renderReplay();
  });
}

/* ---------- 3 · Leaderboard ---------- */

function renderLeaderboard() {
  const { rows, duels } = roundRobinLeaderboard(REFERENCE_BOTS);
  const body = rows.map((r, i) =>
    '<tr><td class="rank">' + (i + 1) + '</td>' +
    '<td><span class="dot" style="background:' + r.bot.color + '"></span><b>' + esc(r.bot.name) + '</b>' +
    '<br><small style="color:var(--muted)">' + esc(r.bot.tagline) + '</small></td>' +
    '<td class="num">' + r.played + '</td><td class="num">' + r.wins + '</td><td class="num">' + r.draws +
    '</td><td class="num">' + r.losses + '</td><td class="num"><b>' + r.points + '</b></td>' +
    '<td class="num">' + r.averageScore.toFixed(1) + '</td>' +
    '<td class="num">' + (r.diff > 0 ? '+' : '') + r.diff + '</td></tr>').join('');
  const champ = rows[0];
  app.innerHTML =
    '<h1>Leaderboard — round-robin of all ' + REFERENCE_BOTS.length + ' bots</h1>' +
    '<p class="sub">Every pair meets on seeds ' + LEADERBOARD_SEEDS.join(', ') +
    '; each duel plays the 30 orders twice with seats swapped. League points: 3 win · 1 draw · 0 loss. ' +
    duels.length + ' duels, ' + (duels.length * 60) + ' orders, fully deterministic.</p>' +
    '<div class="grid3" style="margin-bottom:14px">' +
      '<div class="panel stat"><div class="k">League leader</div><div class="v" style="color:' + champ.bot.color + '">' +
        esc(champ.bot.name) + '</div><div class="k">' + champ.points + ' pts · ' + champ.wins + 'W ' +
        champ.draws + 'D ' + champ.losses + 'L</div></div>' +
      '<div class="panel stat"><div class="k">Duels played</div><div class="v">' + duels.length + '</div>' +
        '<div class="k">both seat orders each</div></div>' +
      '<div class="panel stat"><div class="k">Best average score</div><div class="v">' +
        Math.max(...rows.map((r) => r.averageScore)).toFixed(1) + '</div><div class="k">points per duel</div></div>' +
    '</div>' +
    '<div class="panel"><table><thead><tr><th>#</th><th>Bot</th><th class="num">Played</th>' +
    '<th class="num">W</th><th class="num">D</th><th class="num">L</th><th class="num">League pts</th>' +
    '<th class="num">Avg score</th><th class="num">Diff</th></tr></thead><tbody>' + body + '</tbody></table></div>';
}

/* ---------- 4 · Version comparison ---------- */

function renderCompare() {
  const s = state.compare;
  const versionX = botByName(s.x), versionY = botByName(s.y);
  const opponents = REFERENCE_BOTS.filter((b) => !s.x.startsWith(b.name) && !s.y.startsWith(b.name)).slice(0, 3);
  const cmp = compareBotVersions(versionX, versionY, opponents);
  const matchRows = cmp.matches.map((m) =>
    '<tr><td>' + esc(m.opponent) + '</td><td>' + esc(m.seed) + '</td>' +
    '<td class="num">' + m.logX.finalScore[0] + ' : ' + m.logX.finalScore[1] + '</td>' +
    '<td class="num">' + m.logY.finalScore[0] + ' : ' + m.logY.finalScore[1] + '</td>' +
    '<td class="num ' + (m.logY.finalScore[0] - m.logX.finalScore[0] >= 0 ? 'delta-pos' : 'delta-neg') + '">' +
    (m.logY.finalScore[0] - m.logX.finalScore[0] >= 0 ? '+' : '') +
    (m.logY.finalScore[0] - m.logX.finalScore[0]) + '</td></tr>').join('');
  const changed = cmp.changedOrders.slice(0, 14).map((c) =>
    '<tr><td>' + esc(c.opponent) + ' · ' + esc(c.seed) + '</td><td>Leg ' + c.leg + ' #' + (c.orderIndex + 1) +
    '</td><td class="num">' + c.size + ' cap ≤' + c.ceiling + '</td>' +
    '<td class="num">' + bidText(c.bidX) + ' → ' + bidText(c.bidY) + '</td>' +
    '<td class="num">opp ' + bidText(c.oppBid) + '</td>' +
    '<td>' + (c.winnerX === 'A' ? 'won' : c.winnerX === 'B' ? 'lost' : 'unfilled') + ' → ' +
    (c.winnerY === 'A' ? 'won' : c.winnerY === 'B' ? 'lost' : 'unfilled') + '</td>' +
    '<td class="num">' + c.earnedX + ' → ' + c.earnedY + '</td></tr>').join('');
  app.innerHTML =
    '<h1>Version comparison — same opponents, same seeds</h1>' +
    '<p class="sub">Version X and version Y each face ' + opponents.map((o) => esc(o.name)).join(', ') +
    ' on seeds ' + COMPARE_SEEDS.join(', ') + ' (' + cmp.duels + ' duels each, both seat orders). ' +
    'Only the bot version changes, so every difference below is caused by the change.</p>' +
    '<div class="controls">' +
      '<div class="field"><label>Version X</label><select id="cmp-x">' + botOptions(s.x, BOT_VERSIONS) + '</select></div>' +
      '<div class="field"><label>Version Y</label><select id="cmp-y">' + botOptions(s.y, BOT_VERSIONS) + '</select></div>' +
      '<button class="btn" id="cmp-run">Run comparison</button>' +
    '</div>' +
    '<div class="grid3" style="margin-bottom:14px">' +
      '<div class="panel stat"><div class="k">' + esc(s.x) + ' total</div><div class="v">' + cmp.totalX +
        '</div><div class="k">' + cmp.winsX + ' wins · ' + cmp.drawsX + ' draws</div></div>' +
      '<div class="panel stat"><div class="k">' + esc(s.y) + ' total</div><div class="v">' + cmp.totalY +
        '</div><div class="k">' + cmp.winsY + ' wins · ' + cmp.drawsY + ' draws</div></div>' +
      '<div class="panel stat"><div class="k">Difference Y − X</div><div class="v ' +
        (cmp.delta >= 0 ? 'delta-pos' : 'delta-neg') + '">' + (cmp.delta >= 0 ? '+' : '') + cmp.delta +
        '</div><div class="k">' + cmp.changedOrders.length + ' orders changed</div></div>' +
    '</div>' +
    '<div class="grid2">' +
      '<div class="panel"><h2>Duels, side by side</h2><table><thead><tr><th>Opponent</th><th>Seed</th>' +
      '<th class="num">X score</th><th class="num">Y score</th><th class="num">Δ mine</th></tr></thead>' +
      '<tbody>' + matchRows + '</tbody></table></div>' +
      '<div class="panel"><h2>Orders where the result changed (' + cmp.changedOrders.length + ')</h2>' +
      '<div class="scroll"><table><thead><tr><th>Match</th><th>Order</th><th class="num">Terms</th>' +
      '<th class="num">My bid X → Y</th><th class="num">Opp</th><th>Result</th><th class="num">Earned</th></tr></thead>' +
      '<tbody>' + changed + '</tbody></table></div></div>' +
    '</div>';
  document.getElementById('cmp-run').addEventListener('click', () => {
    s.x = document.getElementById('cmp-x').value;
    s.y = document.getElementById('cmp-y').value;
    renderCompare();
  });
}

/* ---------- 5 · Developer ---------- */

function renderDeveloper() {
  const log = runDuel(botByName(state.arena.a), botByName(state.arena.b), state.arena.seed);
  app.innerHTML =
    '<h1>Developer — write a bot, ship a log</h1>' +
    '<p class="sub">A bot is one JavaScript function. It sees only the visible state below and returns ' +
    'an integer bid or <code>null</code> to pass. Lowest valid bid wins; a bid is valid when ' +
    '<code>cost &lt; bid ≤ ceiling</code> and you still hold enough capacity.</p>' +
    '<div class="grid2">' +
      '<div class="panel"><h2>The bot interface</h2><pre>// state = {\n' +
      '//   duelSeed, leg (1|2), seat (0|1),\n' +
      '//   orderIndex, ordersLeft,\n' +
      '//   order: { size, ceiling },  // 1-5, 8-28\n' +
      '//   cost,          // 3 * size\n' +
      '//   capacityLeft,  // starts at 24\n' +
      '//   score\n' +
      '// }\n' +
      '// return an integer bid, or null to pass\n\n' +
      'export function myBot(state) {\n' +
      '  const margin = state.order.ceiling - state.cost;\n' +
      '  if (margin < 4) return null;        // pass\n' +
      '  if (state.order.size > state.capacityLeft)\n' +
      '    return null;\n' +
      '  return state.cost + Math.ceil(margin / 2);\n' +
      '}\n\n' +
      '// Register it in src/reference-bots.js:\n' +
      '// defineBot("MyBot", "what it does",\n' +
      '//           "#ffb020", myBot)</pre>' +
      '<p class="sub" style="margin-top:12px">Determinism rule: no <code>Math.random()</code>, no clock. ' +
      'Derive any chance from <code>state.duelSeed</code> like Zufall-fix does, and your duels replay exactly.</p></div>' +
      '<div class="panel"><h2>Duel log JSON — export / import</h2>' +
      '<p class="sub">Current arena duel: <b>' + esc(log.botA) + ' vs ' + esc(log.botB) + '</b>, seed <b>' +
      esc(log.seed) + '</b>, hash <b>#' + log.hash + '</b></p>' +
      '<textarea id="dev-json" spellcheck="false">' + esc(exportDuelLogJson(log)) + '</textarea>' +
      '<div class="transport"><button class="btn" id="dev-download">Download log JSON</button>' +
      '<button class="btn ghost" id="dev-import">Import into Replay</button></div>' +
      '<div class="msg" id="dev-msg"></div></div>' +
    '</div>';
  document.getElementById('dev-download').addEventListener('click', () => downloadDuelLog(log));
  document.getElementById('dev-import').addEventListener('click', () => {
    const msg = document.getElementById('dev-msg');
    try {
      const imported = importDuelLogJson(document.getElementById('dev-json').value);
      state.replay.imported = imported;
      state.replay.step = 1;
      msg.className = 'msg ok';
      msg.textContent = 'Imported and hash-verified (#' + imported.hash + '). Opening Replay…';
      setTimeout(() => setScreen('replay'), 450);
    } catch (err) {
      msg.className = 'msg err';
      msg.textContent = 'Import refused: ' + err.message;
    }
  });
}

setScreen(state.screen);
