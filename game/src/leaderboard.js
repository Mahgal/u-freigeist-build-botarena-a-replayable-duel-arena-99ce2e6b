// Round-robin leaderboard: every pair of bots, both seat orders, fixed seed set.
// League points: 3 per duel win, 1 per draw, 0 per loss.
import { runDuel } from './duel-engine.js';

export const LEADERBOARD_SEEDS = ['arena-11', 'arena-22', 'arena-33', 'arena-44'];

export function roundRobinLeaderboard(bots, seeds = LEADERBOARD_SEEDS) {
  const table = new Map(bots.map((b) => [b.name, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        // One duel already plays both seat orders (leg 2 swaps seats).
        const log = runDuel(bots[i], bots[j], seed);
        duels.push(log);
        record(table.get(bots[i].name), log.finalScore[0], log.finalScore[1]);
        record(table.get(bots[j].name), log.finalScore[1], log.finalScore[0]);
      }
    }
  }
  const rows = [...table.values()].map((r) => ({
    ...r,
    averageScore: r.played ? r.scoreFor / r.played : 0,
    diff: r.scoreFor - r.scoreAgainst,
  })).sort((a, b) => b.points - a.points || b.diff - a.diff || b.averageScore - a.averageScore);
  return { rows, duels, seeds };
}

function record(row, mine, theirs) {
  row.played++;
  row.scoreFor += mine;
  row.scoreAgainst += theirs;
  if (mine > theirs) { row.wins++; row.points += 3; }
  else if (mine === theirs) { row.draws++; row.points += 1; }
  else row.losses++;
}
