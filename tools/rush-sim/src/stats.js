const { AsyncLocalStorage } = require('async_hooks');

const SAMPLE_MAX = 20000;

const percentile = (sorted, p) => {
  if (!sorted.length) return null;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
};

class Recorder {
  constructor(label = '') {
    this.label = label;
    this.startedAt = Date.now();
    this.rows = new Map();
  }

  record(key, ms, status) {
    let row = this.rows.get(key);
    if (!row) {
      row = { key, count: 0, samples: [], max: 0, e4xx: 0, e429: 0, e5xx: 0, network: 0 };
      this.rows.set(key, row);
    }
    row.count += 1;
    if (row.samples.length >= SAMPLE_MAX) row.samples[Math.floor(Math.random() * SAMPLE_MAX)] = ms;
    else row.samples.push(ms);
    row.max = Math.max(row.max, ms);
    if (status === 0) row.network += 1;
    else if (status === 429) row.e429 += 1;
    else if (status >= 500) row.e5xx += 1;
    else if (status >= 400) row.e4xx += 1;
  }

  snapshot() {
    const rows = [...this.rows.values()].map((row) => {
      const sorted = [...row.samples].sort((a, b) => a - b);
      return {
        key: row.key,
        count: row.count,
        p50: Math.round(percentile(sorted, 50)),
        p95: Math.round(percentile(sorted, 95)),
        max: Math.round(row.max),
        e4xx: row.e4xx,
        e429: row.e429,
        e5xx: row.e5xx,
        network: row.network,
      };
    });
    rows.sort((a, b) => b.count - a.count);
    const all = rows.reduce(
      (sum, r) => ({ count: sum.count + r.count, e5xx: sum.e5xx + r.e5xx, e429: sum.e429 + r.e429, network: sum.network + r.network }),
      { count: 0, e5xx: 0, e429: 0, network: 0 }
    );
    return { label: this.label, startedAt: this.startedAt, seconds: Math.round((Date.now() - this.startedAt) / 1000), rows, totals: all };
  }
}

const overall = new Recorder('All requests');
const current = new AsyncLocalStorage();

const record = (key, ms, status) => {
  overall.record(key, ms, status);
  current.getStore()?.record(key, ms, status);
};

const measure = async (label, fn) => {
  const scope = new Recorder(label);
  let result;
  let failure;
  try {
    result = await current.run(scope, fn);
  } catch (error) {
    failure = error;
  }
  return { result, failure, snapshot: scope.snapshot() };
};

const P95_LIMIT_MS = 1000;

const warningsFor = (snapshot) => {
  const warnings = [];
  snapshot.rows.forEach((r) => {
    if (r.p95 > P95_LIMIT_MS) warnings.push(`${r.key}: p95 ${r.p95} ms is over 1 s`);
    if (r.e5xx) warnings.push(`${r.key}: ${r.e5xx} server errors (5xx)`);
    if (r.network) warnings.push(`${r.key}: ${r.network} requests failed to connect or timed out`);
  });
  return warnings;
};

const resetOverall = () => {
  overall.rows.clear();
  overall.startedAt = Date.now();
};

module.exports = { Recorder, record, measure, overall, warningsFor, resetOverall, P95_LIMIT_MS };
