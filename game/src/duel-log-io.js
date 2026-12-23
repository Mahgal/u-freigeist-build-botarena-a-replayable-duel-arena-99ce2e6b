// Duel log export / import: the full JSON log, hash-checked on the way back in.
import { hashDuelLog } from './duel-engine.js';

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    throw new Error('Not valid JSON.');
  }
  if (!log || log.format !== 'botarena-duel-log/v1') {
    throw new Error('Expected format "botarena-duel-log/v1".');
  }
  if (!Array.isArray(log.rows) || log.rows.length !== 60) {
    throw new Error('A duel log holds exactly 60 order rows (30 orders, both seat orders).');
  }
  if (typeof log.seed !== 'string' || !log.botA || !log.botB) {
    throw new Error('Log is missing seed or bot names.');
  }
  const recomputed = hashDuelLog(log);
  if (log.hash && log.hash !== recomputed) {
    throw new Error('Hash mismatch: log says ' + log.hash + ', rows hash to ' + recomputed + '.');
  }
  log.hash = recomputed;
  return log;
}

export function downloadDuelLog(log) {
  const blob = new Blob([exportDuelLogJson(log)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'botarena-' + log.botA + '-vs-' + log.botB + '-seed-' + log.seed + '.json';
  a.click();
  URL.revokeObjectURL(url);
}
