const { EventEmitter } = require('events');
const { log } = require('./log');

const events = new EventEmitter();
const running = new Map();

class Stopped extends Error {
  constructor() {
    super('stopped');
    this.stopped = true;
  }
}

const contextFor = (task) => {
  const stopped = () => task.stop;
  const check = () => {
    if (task.stop) throw new Stopped();
  };
  const sleep = (ms) =>
    new Promise((resolve, reject) => {
      if (task.stop) return reject(new Stopped());
      const timer = setTimeout(() => {
        task.wakers.delete(wake);
        resolve();
      }, Math.max(0, ms));
      const wake = () => {
        clearTimeout(timer);
        reject(new Stopped());
      };
      task.wakers.add(wake);
    });
  const progress = (text) => {
    task.progress = text;
    events.emit('change');
  };
  return { stopped, check, sleep, progress };
};

const start = (name, label, fn, { service = false } = {}) => {
  if (running.has(name)) throw new Error(`${label} is already running.`);
  const task = { name, label, service, startedAt: Date.now(), stop: false, progress: '', wakers: new Set() };
  running.set(name, task);
  events.emit('change');
  log.info(`▶ ${label}`);
  task.promise = (async () => {
    try {
      const result = await fn(contextFor(task));
      if (task.stop) log.warn(`■ ${label} stopped`);
      else log.ok(`✓ ${label}${typeof result === 'string' && result ? `: ${result}` : ''}`);
      return result;
    } catch (error) {
      if (error.stopped) log.warn(`■ ${label} stopped`);
      else log.error(`✗ ${label}: ${error.message}`);
      return null;
    } finally {
      running.delete(name);
      events.emit('change');
    }
  })();
  return task;
};

const stop = (name) => {
  const task = running.get(name);
  if (!task) return false;
  task.stop = true;
  task.wakers.forEach((wake) => wake());
  task.wakers.clear();
  return true;
};

const stopAll = () => [...running.keys()].forEach(stop);

const list = () =>
  [...running.values()].map((t) => ({ name: t.name, label: t.label, service: t.service, startedAt: t.startedAt, progress: t.progress }));

const isRunning = (name) => running.has(name);

const pool = async (items, limit, worker, ctx) => {
  const queue = [...items];
  const results = [];
  const runners = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) {
      if (ctx?.stopped()) return;
      const item = queue.shift();
      results.push(await worker(item));
    }
  });
  await Promise.all(runners);
  return results;
};

module.exports = { start, stop, stopAll, list, isRunning, events, pool, Stopped };
