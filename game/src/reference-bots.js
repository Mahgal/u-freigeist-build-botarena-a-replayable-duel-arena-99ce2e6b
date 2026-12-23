// Six deterministic reference bots. Same visible state in, same bid out — always.
// Sprint wins volume, Marge guards margin, Taktik adapts, Zufall-fix is seeded chance.
import { PASS, defineBot, legalBid } from './bot-interface.js';
import { seedToInt, mulberry32 } from './duel-engine.js';

export function sprintBot(state) {
  // Cheapest legal bid on almost everything: win the order, keep 1 point.
  if (state.order.size >= 5 && state.capacityLeft < 10) return PASS;
  return legalBid(state.cost + 1, state.order, state.capacityLeft);
}

export function margeBot(state) {
  // Only orders with real margin, priced just under the ceiling.
  const margin = state.order.ceiling - state.cost;
  if (margin < 7) return PASS;
  return legalBid(state.order.ceiling - 2, state.order, state.capacityLeft);
}

export function taktikBot(state) {
  return taktikWith({ reserve: 0.55, greed: 0.45 })(state);
}

export function taktikV2Bot(state) {
  // Version Y of Taktik: spends capacity earlier and prices firmer,
  // after version comparison showed held capacity expiring unused.
  return taktikWith({ reserve: 0.3, greed: 0.45 })(state);
}

function taktikWith(params) {
  return function taktik(state) {
    const { order, cost, capacityLeft, ordersLeft } = state;
    if (order.size > capacityLeft) return PASS;
    const margin = order.ceiling - cost;
    if (margin <= 0) return PASS;
    // Scarcity: how much capacity we hold per order still to come.
    const perOrder = capacityLeft / Math.max(1, ordersLeft);
    const scarce = perOrder < params.reserve * 2;
    if (scarce && margin < 5) return PASS;              // save room for better orders
    const shade = scarce ? params.greed : params.greed + 0.25;
    const wish = cost + Math.max(1, Math.round(margin * shade));
    return legalBid(wish, order, capacityLeft);
  };
}

export function zufallFixBot(state) {
  // Seeded pseudo-random: the stream is keyed by duel seed + leg + order,
  // so a replay reproduces every "random" bid exactly.
  const rand = mulberry32(seedToInt(
    'zufall:' + state.duelSeed + ':' + state.leg + ':' + state.orderIndex + ':' + state.seat));
  const roll = rand();
  if (roll < 0.18) return PASS;
  const span = state.order.ceiling - state.cost;
  if (span <= 0) return PASS;
  return legalBid(state.cost + 1 + Math.floor(rand() * span), state.order, state.capacityLeft);
}

export function mauerBot(state) {
  // The wall: small orders only, never overpays, almost never runs dry.
  if (state.order.size > 3) return PASS;
  const margin = state.order.ceiling - state.cost;
  if (margin < 4) return PASS;
  return legalBid(state.cost + Math.ceil(margin / 2), state.order, state.capacityLeft);
}

export function rechnerBot(state) {
  // Expected-value accountant: points per capacity unit must clear a bar
  // that rises as the leg runs out of orders.
  const margin = state.order.ceiling - state.cost;
  if (margin <= 0) return PASS;
  const bar = state.ordersLeft > 12 ? 1.6 : 1.1;
  const wish = state.cost + Math.max(1, Math.round(state.order.size * bar));
  if (wish > state.order.ceiling) return PASS;
  return legalBid(wish, state.order, state.capacityLeft);
}

export const REFERENCE_BOTS = [
  defineBot('Sprint', 'Bids cost + 1 and wins on volume', '#ffb020', sprintBot),
  defineBot('Marge', 'Only fat margins, priced near the ceiling', '#38e1c6', margeBot),
  defineBot('Taktik', 'Adapts to capacity left and orders left', '#7aa2ff', taktikBot),
  defineBot('Zufall-fix', 'Seeded pseudo-random, fully replayable', '#ff6b9d', zufallFixBot),
  defineBot('Mauer', 'Small orders only, never runs dry', '#b8e356', mauerBot),
  defineBot('Rechner', 'Points-per-capacity accountant', '#c792ff', rechnerBot),
];

export const BOT_VERSIONS = [
  defineBot('Taktik v1', 'Taktik, first shipped parameters', '#7aa2ff', taktikBot),
  defineBot('Taktik v2', 'Taktik, spends earlier, prices firmer', '#4d7cff', taktikV2Bot),
  defineBot('Sprint v1', 'Sprint, cost + 1 everywhere', '#ffb020', sprintBot),
  defineBot('Marge v1', 'Marge, margin guard at 7', '#38e1c6', margeBot),
];

export function botByName(name) {
  return REFERENCE_BOTS.find((b) => b.name === name)
    || BOT_VERSIONS.find((b) => b.name === name)
    || REFERENCE_BOTS[0];
}
