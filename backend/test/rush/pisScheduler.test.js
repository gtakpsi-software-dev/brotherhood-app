const { test } = require('node:test');
const assert = require('node:assert/strict');
const { schedule, overlaps } = require('../../src/rush/pisScheduler');

const BASE = Date.parse('2027-02-05T17:00:00Z');
const MIN = 60 * 1000;

const slot = (id, offsetMin, extra = {}) => ({
  id,
  startsAt: new Date(BASE + offsetMin * MIN),
  endsAt: new Date(BASE + (offsetMin + 30) * MIN),
  capacity: 2,
  closed: false,
  fallback: false,
  ...extra,
});

const brothersFor = (slotIds, count, prefix = 'b') => Array.from({ length: count }, (_, i) => ({ id: `${prefix}${i}`, slotIds }));

const placement = (result) => Object.fromEntries(result.interviews.map((i) => [i.rusheeId, i.slotId]));

const noDoubleBooking = (result, slots) => {
  const byId = new Map(slots.map((s) => [s.id, s]));
  const seen = new Map();
  for (const iv of result.interviews) {
    for (const b of iv.interviewerIds) {
      for (const other of seen.get(b) || []) assert.ok(!overlaps(byId.get(other), byId.get(iv.slotId)), `${b} double-booked`);
      seen.set(b, [...(seen.get(b) || []), iv.slotId]);
    }
    assert.equal(new Set(iv.interviewerIds).size, iv.interviewerIds.length);
  }
};

test('respects slot capacity and reports who could not be placed', () => {
  const slots = [slot('s1', 0, { capacity: 2 })];
  const rushees = ['r1', 'r2', 'r3'].map((id) => ({ id, slotIds: ['s1'] }));
  const result = schedule({ slots, rushees, brothers: brothersFor(['s1'], 4), seed: 1 });
  assert.equal(result.interviews.length, 2);
  assert.deepEqual(result.unplaced.map((u) => u.reason), ['full']);
  const none = schedule({ slots, rushees: [{ id: 'r9', slotIds: [] }], brothers: [], seed: 1 });
  assert.deepEqual(none.unplaced, [{ rusheeId: 'r9', reason: 'noAvailability' }]);
});

test('hardest-to-place rushees go first so everyone fits', () => {
  const slots = [slot('a', 0, { capacity: 1 }), slot('b', 60, { capacity: 1 })];
  const rushees = [
    { id: 'r1', slotIds: ['a', 'b'] },
    { id: 'r2', slotIds: ['a'] },
  ];
  for (let seed = 0; seed < 20; seed += 1) {
    const result = schedule({ slots, rushees, brothers: brothersFor(['a', 'b'], 4), seed });
    assert.deepEqual(placement(result), { r1: 'b', r2: 'a' });
  }
});

test('flex rushees may move to an adjacent slot within the window, never further and never into fallback', () => {
  const slots = [slot('s0', 0, { capacity: 1 }), slot('s30', 30, { capacity: 1 }), slot('s90', 90, { capacity: 1 }), slot('f60', 60, { capacity: 5, fallback: true })];
  const brothers = brothersFor(['s0', 's30', 's90', 'f60'], 6);
  const rushees = [
    { id: 'r1', slotIds: ['s0'] },
    { id: 'r2', slotIds: ['s0'], flexWindow: true },
    { id: 'r3', slotIds: ['s0'], flexWindow: false },
  ];
  const result = schedule({ slots, rushees, brothers, flexMinutes: 30, seed: 3 });
  const placed = placement(result);
  assert.equal(placed.r2, 's30');
  assert.ok(!Object.values(placed).includes('s90'));
  assert.ok(!Object.values(placed).includes('f60'));
  assert.equal(result.unplaced.length, 1);
});

test('fallback slots are used only when picked and the regular picks are full', () => {
  const slots = [slot('reg', 0, { capacity: 1 }), slot('fb', 120, { capacity: 3, fallback: true })];
  const brothers = brothersFor(['reg', 'fb'], 6);
  const result = schedule({
    slots,
    rushees: [
      { id: 'r1', slotIds: ['reg', 'fb'] },
      { id: 'r2', slotIds: ['fb'] },
      { id: 'r3', slotIds: ['reg', 'fb'] },
    ],
    brothers,
    seed: 5,
  });
  const placed = placement(result);
  assert.equal(Object.values(placed).filter((s) => s === 'reg').length, 1);
  assert.equal(placed.r2, 'fb');
  assert.equal(result.unplaced.length, 0);
});

test('closed slots get no one', () => {
  const slots = [slot('open', 0), slot('shut', 60, { closed: true })];
  const result = schedule({ slots, rushees: [{ id: 'r1', slotIds: ['shut'] }, { id: 'r2', slotIds: ['shut', 'open'] }], brothers: brothersFor(['open', 'shut'], 4), seed: 1 });
  assert.deepEqual(placement(result), { r2: 'open' });
  assert.deepEqual(result.unplaced, [{ rusheeId: 'r1', reason: 'noAvailability' }]);
});

test('N interviewers per interview, never double-booked, load spread evenly', () => {
  const slots = [slot('s1', 0, { capacity: 3 }), slot('s2', 30, { capacity: 3 }), slot('s3', 60, { capacity: 3 })];
  const ids = slots.map((s) => s.id);
  const rushees = Array.from({ length: 9 }, (_, i) => ({ id: `r${i}`, slotIds: ids }));
  const brothers = brothersFor(ids, 6);
  const result = schedule({ slots, rushees, brothers, perInterview: 2, seed: 9 });
  assert.equal(result.interviews.length, 9);
  assert.ok(result.interviews.every((i) => i.interviewerIds.length === 2));
  assert.deepEqual(result.understaffed, []);
  noDoubleBooking(result, slots);
  const loads = Object.values(result.load);
  assert.equal(loads.length, 6);
  assert.ok(Math.max(...loads) - Math.min(...loads) <= 1, `uneven load ${loads}`);
});

test('overlapping slots never share a brother', () => {
  const slots = [slot('a', 0, { capacity: 1 }), { ...slot('b', 15, { capacity: 1 }) }];
  const result = schedule({ slots, rushees: [{ id: 'r1', slotIds: ['a'] }, { id: 'r2', slotIds: ['b'] }], brothers: brothersFor(['a', 'b'], 3), perInterview: 2, seed: 2 });
  noDoubleBooking(result, slots);
  assert.equal(result.understaffed.length, 1);
  assert.equal(result.understaffed[0].have, 1);
});

test('placement prefers fully staffed slots before overfilling thin ones', () => {
  const slots = [slot('thin', 0, { capacity: 4 }), slot('rich', 60, { capacity: 4 })];
  const brothers = [...brothersFor(['thin', 'rich'], 2, 'x'), ...brothersFor(['rich'], 6, 'y')];
  const rushees = Array.from({ length: 4 }, (_, i) => ({ id: `r${i}`, slotIds: ['thin', 'rich'] }));
  const result = schedule({ slots, rushees, brothers, perInterview: 2, seed: 4 });
  assert.deepEqual(result.understaffed, []);
  noDoubleBooking(result, slots);
});

test('understaffed interviews are reported, not dropped', () => {
  const slots = [slot('s1', 0, { capacity: 3 })];
  const result = schedule({ slots, rushees: ['r1', 'r2'].map((id) => ({ id, slotIds: ['s1'] })), brothers: brothersFor(['s1'], 3), perInterview: 2, seed: 1 });
  assert.equal(result.interviews.length, 2);
  assert.equal(result.understaffed.length, 1);
  assert.equal(result.understaffed[0].have, 1);
});

test('manual edits and pinned placements are kept on re-run', () => {
  const slots = [slot('s1', 0, { capacity: 1 }), slot('s2', 60, { capacity: 2 })];
  const brothers = brothersFor(['s1', 's2'], 4);
  const existing = [
    { rusheeId: 'r1', slotId: 's2', interviewerIds: ['b3', 'outsider'], manual: true, pinned: true },
    { rusheeId: 'r2', slotId: 's1', interviewerIds: ['b0', 'b1'], manual: false, pinned: true },
  ];
  const rushees = [
    { id: 'r1', slotIds: ['s1'] },
    { id: 'r2', slotIds: ['s1', 's2'] },
    { id: 'r3', slotIds: ['s1'] },
  ];
  const result = schedule({ slots, rushees, brothers, existing, perInterview: 2, seed: 7 });
  const byRushee = Object.fromEntries(result.interviews.map((i) => [i.rusheeId, i]));
  assert.equal(byRushee.r1.slotId, 's2');
  assert.deepEqual(byRushee.r1.interviewerIds, ['b3', 'outsider']);
  assert.equal(byRushee.r1.manual, true);
  assert.equal(byRushee.r2.slotId, 's1');
  assert.deepEqual(byRushee.r2.interviewerIds, ['b0', 'b1']);
  assert.deepEqual(result.unplaced, [{ rusheeId: 'r3', reason: 'full' }]);
  noDoubleBooking({ interviews: result.interviews.map((i) => ({ ...i, interviewerIds: i.interviewerIds.filter((b) => b !== 'outsider') })) }, slots);
});

test('unpinned placements stay put on re-run when nothing changed', () => {
  const slots = [slot('s1', 0, { capacity: 3 }), slot('s2', 60, { capacity: 3 })];
  const brothers = brothersFor(['s1', 's2'], 8);
  const rushees = Array.from({ length: 5 }, (_, i) => ({ id: `r${i}`, slotIds: ['s1', 's2'] }));
  const first = schedule({ slots, rushees, brothers, seed: 11 });
  const existing = first.interviews.map((i) => ({ ...i, pinned: false, manual: false }));
  const second = schedule({ slots, rushees, brothers, existing, seed: 99 });
  assert.deepEqual(placement(second), placement(first));
  assert.deepEqual(second.interviews.map((i) => i.interviewerIds), first.interviews.map((i) => i.interviewerIds));
});

test('same input and seed give the same schedule, whatever the input order', () => {
  const slots = [slot('s1', 0, { capacity: 3 }), slot('s2', 30, { capacity: 3 }), slot('s3', 60, { capacity: 2, fallback: true })];
  const rushees = Array.from({ length: 8 }, (_, i) => ({ id: `r${i}`, slotIds: i % 3 ? ['s1', 's2'] : ['s2', 's3'], flexWindow: i % 2 === 0 }));
  const brothers = Array.from({ length: 7 }, (_, i) => ({ id: `b${i}`, slotIds: i % 2 ? ['s1', 's2', 's3'] : ['s2', 's3'] }));
  const input = { slots, rushees, brothers, perInterview: 2, flexMinutes: 30, seed: 42 };
  const a = schedule(input);
  const b = schedule({ ...input, slots: [...slots].reverse(), rushees: [...rushees].reverse(), brothers: [...brothers].reverse() });
  assert.deepEqual(a, b);
  const seeds = new Set(Array.from({ length: 10 }, (_, seed) => JSON.stringify(schedule({ ...input, seed }).interviews)));
  assert.ok(seeds.size > 1);
});

test('a realistic PIS day: 12 slots x 12 rushees, 2 interviewers each', () => {
  const slots = Array.from({ length: 12 }, (_, i) => slot(`s${String(i).padStart(2, '0')}`, i * 30, { capacity: 12 }));
  const ids = slots.map((s) => s.id);
  const rushees = Array.from({ length: 130 }, (_, i) => ({ id: `r${String(i).padStart(3, '0')}`, slotIds: ids.filter((_, j) => (i + j) % 4 === 0), flexWindow: i % 3 === 0 }));
  const brothers = Array.from({ length: 60 }, (_, i) => ({ id: `b${String(i).padStart(2, '0')}`, slotIds: ids.filter((_, j) => (i + j) % 2 === 0) }));
  const result = schedule({ slots, rushees, brothers, perInterview: 2, flexMinutes: 30, seed: 1 });
  assert.equal(result.interviews.length + result.unplaced.length, 130);
  assert.equal(result.unplaced.length, 0);
  noDoubleBooking(result, slots);
  for (const s of ids) assert.ok(result.interviews.filter((i) => i.slotId === s).length <= 12);
  const loads = Object.values(result.load);
  assert.ok(Math.max(...loads) - Math.min(...loads) <= 2, `uneven load ${Math.min(...loads)}..${Math.max(...loads)}`);
});
