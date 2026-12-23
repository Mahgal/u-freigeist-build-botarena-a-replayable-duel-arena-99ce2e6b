// Deterministic duel engine: same seed + same two bots = same duel log, byte for byte.
// runDuel(botA, botB, seed) plays 30 orders, then the same 30 with seats swapped.
import { PASS, START_CAPACITY, ORDERS_PER_LEG, costOf, isValidBid, invalidBidReason } from './bot-interface.js';

export function seedToInt(seed) {
  const text = String(seed);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seedInt) {
  let a = seedInt >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrders(seed) {
  const rand = mulberry32(seedToInt('orders:' + seed));
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    orders.push({
      index: i,
      size: 1 + Math.floor(rand() * 5),        // 1..5 capacity units
      ceiling: 8 + Math.floor(rand() * 21),    // 8..28 points
    });
  }
  return orders;
}

function visibleState(seed, leg, seat, order, capacityLeft, score) {
  return Object.freeze({
    duelSeed: String(seed),
    leg,
    seat,
    orderIndex: order.index,
    ordersLeft: ORDERS_PER_LEG - order.index,
    order: Object.freeze({ size: order.size, ceiling: order.ceiling }),
    cost: costOf(order),
    capacityLeft,
    score,
  });
}

function playLeg(seed, leg, seatBots, orders, totals) {
  const capacity = [START_CAPACITY, START_CAPACITY];
  const legScore = [0, 0];
  const rows = [];
  for (const order of orders) {
    const bids = seatBots.map((bot, seat) => {
      const raw = bot.bid(visibleState(seed, leg, seat, order, capacity[seat], totals[seat] + legScore[seat]));
      return raw === undefined ? PASS : raw;
    });
    const valid = bids.map((bid, seat) => isValidBid(bid, order, capacity[seat]));
    let winnerSeat = -1;
    if (valid[0] && valid[1]) winnerSeat = bids[0] <= bids[1] ? 0 : 1; // tie: seat 0 priority
    else if (valid[0]) winnerSeat = 0;
    else if (valid[1]) winnerSeat = 1;
    let earned = 0;
    if (winnerSeat >= 0) {
      earned = bids[winnerSeat] - costOf(order);
      capacity[winnerSeat] -= order.size;
      legScore[winnerSeat] += earned;
    }
    rows.push({
      leg, orderIndex: order.index, size: order.size, ceiling: order.ceiling, cost: costOf(order),
      bids, valid, winnerSeat, earned,
      capacityAfter: [...capacity],
      legScoreAfter: [...legScore],
    });
  }
  return { rows, legScore, capacityLeft: capacity };
}

export function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const leg1 = playLeg(seed, 1, [botA, botB], orders, [0, 0]);
  const leg2 = playLeg(seed, 2, [botB, botA], orders, [leg1.legScore[1], leg1.legScore[0]]);
  // Re-express every row in bot A / bot B terms so screens never think about seats.
  const rows = [];
  for (const row of leg1.rows) rows.push(toBotTerms(row, 0));
  for (const row of leg2.rows) rows.push(toBotTerms(row, 1));
  let scoreA = 0, scoreB = 0, capA = START_CAPACITY, capB = START_CAPACITY;
  for (const row of rows) {
    if (row.orderIndex === 0) { capA = START_CAPACITY; capB = START_CAPACITY; }
    if (row.winner === 'A') { scoreA += row.earned; capA -= row.size; }
    if (row.winner === 'B') { scoreB += row.earned; capB -= row.size; }
    row.scoreAfter = [scoreA, scoreB];
    row.capacityAfter = [capA, capB];
  }
  const log = {
    format: 'botarena-duel-log/v1',
    seed: String(seed),
    botA: botA.name,
    botB: botB.name,
    orders,
    rows,
    finalScore: [scoreA, scoreB],
    winner: scoreA > scoreB ? 'A' : scoreB > scoreA ? 'B' : 'draw',
  };
  log.hash = hashDuelLog(log);
  return log;
}

function toBotTerms(row, swapped) {
  const flip = (pair) => (swapped ? [pair[1], pair[0]] : [pair[0], pair[1]]);
  const winner = row.winnerSeat < 0 ? 'none' : (row.winnerSeat === swapped ? 'A' : 'B');
  return {
    leg: row.leg,
    orderIndex: row.orderIndex,
    size: row.size,
    ceiling: row.ceiling,
    cost: row.cost,
    bids: flip(row.bids),
    valid: flip(row.valid),
    seatPriority: swapped ? 'B' : 'A',
    winner,
    earned: row.earned,
    scoreAfter: [0, 0],
    capacityAfter: [0, 0],
  };
}

export function canonicalLogText(log) {
  const rows = log.rows.map((r) => [
    r.leg, r.orderIndex, r.size, r.ceiling,
    r.bids[0] === null ? 'pass' : r.bids[0],
    r.bids[1] === null ? 'pass' : r.bids[1],
    r.winner, r.earned, r.scoreAfter[0], r.scoreAfter[1],
  ].join(','));
  return [log.format, log.seed, log.botA, log.botB, ...rows, log.finalScore.join(':')].join('\n');
}

export function hashDuelLog(log) {
  const text = canonicalLogText(log);
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ (c + i), 31) ^ (h2 >>> 13);
  }
  const hex = (n) => (n >>> 0).toString(16).padStart(8, '0');
  return (hex(h1) + hex(h2)).slice(0, 12);
}

export function explainOrder(row, nameA, nameB) {
  const names = [nameA, nameB];
  const parts = [0, 1].map((i) => {
    const bid = row.bids[i];
    if (bid === null) return names[i] + ' passed';
    const capBefore = row.capacityAfter[i] + (row.winner === (i === 0 ? 'A' : 'B') ? row.size : 0);
    const why = invalidBidReason(bid, row, capBefore);
    return names[i] + ' bid ' + bid + (why === 'valid' ? '' : ' (invalid: ' + why + ')');
  });
  let verdict;
  if (row.winner === 'none') {
    verdict = 'No valid bid, so the order goes unfilled and nobody spends capacity.';
  } else {
    const w = row.winner === 'A' ? 0 : 1;
    const tie = row.valid[0] && row.valid[1] && row.bids[0] === row.bids[1];
    const only = row.valid[0] !== row.valid[1];
    verdict = names[w] + ' wins' + (tie
      ? ' on the tie-break: equal bids, seat priority sits with ' + (row.seatPriority === 'A' ? nameA : nameB) + ' this leg'
      : only ? ' as the only valid bid' : ' with the lowest valid bid')
      + ', spends ' + row.size + ' capacity and earns ' + row.bids[w] + ' - ' + row.cost + ' = ' + row.earned + ' points.';
  }
  return parts.join('; ') + '. ' + verdict;
}
