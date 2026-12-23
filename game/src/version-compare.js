// Version comparison: version X and version Y face the same three opponents
// on the same seeds. Every order whose result changed is listed.
import { runDuel } from './duel-engine.js';

export const COMPARE_SEEDS = ['cmp-101', 'cmp-202', 'cmp-303'];

export function compareBotVersions(versionX, versionY, opponents, seeds = COMPARE_SEEDS) {
  const matches = [];
  const changedOrders = [];
  let totalX = 0, totalY = 0, winsX = 0, winsY = 0, drawsX = 0, drawsY = 0;
  for (const opponent of opponents) {
    for (const seed of seeds) {
      const logX = runDuel(versionX, opponent, seed);
      const logY = runDuel(versionY, opponent, seed);
      totalX += logX.finalScore[0];
      totalY += logY.finalScore[0];
      if (logX.winner === 'A') winsX++; else if (logX.winner === 'draw') drawsX++;
      if (logY.winner === 'A') winsY++; else if (logY.winner === 'draw') drawsY++;
      matches.push({ opponent: opponent.name, seed, logX, logY });
      for (let k = 0; k < logX.rows.length; k++) {
        const rx = logX.rows[k], ry = logY.rows[k];
        const mineX = rx.winner === 'A' ? rx.earned : 0;
        const mineY = ry.winner === 'A' ? ry.earned : 0;
        if (rx.winner !== ry.winner || mineX !== mineY) {
          changedOrders.push({
            opponent: opponent.name, seed, leg: rx.leg, orderIndex: rx.orderIndex,
            size: rx.size, ceiling: rx.ceiling,
            bidX: rx.bids[0], bidY: ry.bids[0], oppBid: rx.bids[1],
            winnerX: rx.winner, winnerY: ry.winner, earnedX: mineX, earnedY: mineY,
          });
        }
      }
    }
  }
  return {
    versionX, versionY, opponents, seeds, matches, changedOrders,
    totalX, totalY, delta: totalY - totalX, winsX, winsY, drawsX, drawsY,
    duels: matches.length,
  };
}
