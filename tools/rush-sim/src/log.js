const { EventEmitter } = require('events');

const MAX_LINES = 800;
const bus = new EventEmitter();
bus.setMaxListeners(100);

const lines = [];

const write = (level, text) => {
  const entry = { at: Date.now(), level, text: String(text) };
  lines.push(entry);
  if (lines.length > MAX_LINES) lines.shift();
  bus.emit('log', entry);
  const stamp = new Date(entry.at).toISOString().slice(11, 19);
  const out = level === 'error' ? console.error : console.log;
  out(`${stamp} ${level.padEnd(5)} ${entry.text}`);
};

const log = {
  info: (text) => write('info', text),
  ok: (text) => write('ok', text),
  warn: (text) => write('warn', text),
  error: (text) => write('error', text),
};

module.exports = { log, bus, recentLines: () => [...lines] };
