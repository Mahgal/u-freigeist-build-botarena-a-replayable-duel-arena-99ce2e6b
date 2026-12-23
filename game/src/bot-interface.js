// BotArena bot interface: a bot is a plain JavaScript function.
// It receives only the visible state and returns an integer bid, or PASS.
//   function myBot(state) { return state.order.ceiling > state.cost ? state.cost + 2 : PASS; }
// state = { duelSeed, leg, seat, orderIndex, ordersLeft,
//           order: { size, ceiling }, cost, capacityLeft, score }
// A bid counts only when cost < bid <= ceiling and size <= capacityLeft.

export const PASS = null;
export const COST_PER_UNIT = 3;
export const START_CAPACITY = 24;
export const ORDERS_PER_LEG = 30;

export function defineBot(name, tagline, color, bidFn) {
  return Object.freeze({ name, tagline, color, bid: bidFn });
}

export function costOf(order) {
  return COST_PER_UNIT * order.size;
}

export function isValidBid(bid, order, capacityLeft) {
  return Number.isInteger(bid)
    && bid > costOf(order)
    && bid <= order.ceiling
    && order.size <= capacityLeft;
}

export function invalidBidReason(bid, order, capacityLeft) {
  if (bid === PASS || bid === undefined) return 'passed';
  if (!Number.isInteger(bid)) return 'not an integer bid';
  if (order.size > capacityLeft) return 'not enough capacity left';
  if (bid <= costOf(order)) return 'bid not above cost ' + costOf(order);
  if (bid > order.ceiling) return 'bid above ceiling ' + order.ceiling;
  return 'valid';
}

// Clamp a bot's wish into the legal window, or PASS when no legal bid exists.
export function legalBid(wish, order, capacityLeft) {
  if (order.size > capacityLeft) return PASS;
  const low = costOf(order) + 1;
  if (low > order.ceiling) return PASS;
  return Math.max(low, Math.min(order.ceiling, Math.round(wish)));
}
