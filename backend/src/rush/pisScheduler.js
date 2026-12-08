const MINUTE_MS = 60 * 1000;

const hash = (seed, id) => {
  let h = 2166136261;
  for (const ch of `${seed}:${id}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const time = (value) => new Date(value).getTime();

const overlaps = (a, b) => time(a.startsAt) < time(b.endsAt) && time(b.startsAt) < time(a.endsAt);

const candidatesFor = (rushee, slots, flexMs) => {
  const picked = rushee.slotIds.map((id) => slots.get(id)).filter((s) => s && !s.closed);
  const rank = new Map();
  picked.forEach((s) => rank.set(s.id, s.fallback ? 1 : 0));
  if (rushee.flexWindow && flexMs > 0) {
    for (const s of slots.values()) {
      if (s.closed || s.fallback || rank.has(s.id)) continue;
      if (picked.some((p) => Math.abs(time(p.startsAt) - time(s.startsAt)) <= flexMs)) rank.set(s.id, 2);
    }
  }
  return rank;
};

const schedule = ({ slots: slotList, rushees: rusheeList, brothers: brotherList, existing = [], perInterview = 2, flexMinutes = 0, seed = 0 }) => {
  const need = Math.max(1, perInterview);
  const tie = (id) => hash(seed, id);
  const slots = new Map([...slotList].sort((a, b) => time(a.startsAt) - time(b.startsAt) || String(a.id).localeCompare(String(b.id))).map((s) => [String(s.id), { ...s, id: String(s.id) }]));
  const rushees = [...rusheeList].map((r) => ({ ...r, id: String(r.id), slotIds: [...new Set((r.slotIds || []).map(String))] })).sort((a, b) => a.id.localeCompare(b.id));
  const brothers = [...brotherList].map((b) => ({ id: String(b.id), slotIds: new Set((b.slotIds || []).map(String)) })).sort((a, b) => a.id.localeCompare(b.id));
  const previous = new Map(existing.map((e) => [String(e.rusheeId), { ...e, slotId: String(e.slotId), interviewerIds: (e.interviewerIds || []).map(String) }]));
  const known = new Set(rushees.map((r) => r.id));

  const supply = new Map([...slots.keys()].map((id) => [id, brothers.filter((b) => b.slotIds.has(id)).length]));
  const placed = new Map();
  const occupants = new Map([...slots.keys()].map((id) => [id, new Set()]));
  const pinned = new Set();

  for (const [rusheeId, e] of previous) {
    if (!e.pinned || !known.has(rusheeId) || !slots.has(e.slotId)) continue;
    placed.set(rusheeId, e.slotId);
    occupants.get(e.slotId).add(rusheeId);
    pinned.add(rusheeId);
  }

  const options = new Map(rushees.map((r) => [r.id, candidatesFor(r, slots, flexMinutes * MINUTE_MS)]));
  const capacity = (slotId, staffed) => {
    const slot = slots.get(slotId);
    const seats = slot.closed ? 0 : slot.capacity;
    return staffed ? Math.min(seats, Math.floor(supply.get(slotId) / need)) : seats;
  };

  const order = (rusheeId, staffed) =>
    [...options.get(rusheeId).entries()]
      .map(([slotId, rank]) => ({ slotId, rank, slack: capacity(slotId, staffed) - occupants.get(slotId).size, keep: previous.get(rusheeId)?.slotId === slotId ? 0 : 1 }))
      .sort((a, b) => a.rank - b.rank || a.keep - b.keep || b.slack - a.slack || tie(a.slotId) - tie(b.slotId))
      .map((o) => o.slotId);

  const tryPlace = (rusheeId, staffed, seen) => {
    for (const slotId of order(rusheeId, staffed)) {
      if (seen.has(slotId)) continue;
      seen.add(slotId);
      const here = occupants.get(slotId);
      let freed = here.size < capacity(slotId, staffed);
      if (!freed) {
        const movable = [...here].filter((id) => !pinned.has(id)).sort((a, b) => tie(a) - tie(b));
        for (const other of movable) {
          if (tryPlace(other, staffed, seen)) {
            freed = true;
            break;
          }
        }
      }
      if (freed) {
        const from = placed.get(rusheeId);
        if (from) occupants.get(from).delete(rusheeId);
        placed.set(rusheeId, slotId);
        here.add(rusheeId);
        return true;
      }
    }
    return false;
  };

  const waiting = rushees
    .filter((r) => !pinned.has(r.id))
    .sort((a, b) => options.get(a.id).size - options.get(b.id).size || tie(a.id) - tie(b.id));
  for (const staffed of [true, false]) {
    for (const r of waiting) if (!placed.has(r.id)) tryPlace(r.id, staffed, new Set());
  }

  const load = new Map(brothers.map((b) => [b.id, 0]));
  const busy = new Map(brothers.map((b) => [b.id, []]));
  const free = (brotherId, slot) => !(busy.get(brotherId) || []).some((s) => overlaps(s, slot));
  const book = (brotherId, slot) => {
    if (!busy.has(brotherId)) busy.set(brotherId, []);
    busy.get(brotherId).push(slot);
    load.set(brotherId, (load.get(brotherId) || 0) + 1);
  };

  const interviews = [...placed.entries()].map(([rusheeId, slotId]) => ({ rusheeId, slotId, interviewerIds: [], manual: Boolean(previous.get(rusheeId)?.manual), pinned: pinned.has(rusheeId) }));
  const available = (brotherId, slotId) => brothers.find((b) => b.id === brotherId)?.slotIds.has(slotId);

  for (const iv of interviews.filter((i) => i.manual)) {
    for (const id of previous.get(iv.rusheeId).interviewerIds) {
      if (iv.interviewerIds.includes(id)) continue;
      iv.interviewerIds.push(id);
      book(id, slots.get(iv.slotId));
    }
  }
  for (const iv of interviews.filter((i) => !i.manual)) {
    const before = previous.get(iv.rusheeId);
    if (!before || before.slotId !== iv.slotId) continue;
    const slot = slots.get(iv.slotId);
    for (const id of before.interviewerIds) {
      if (iv.interviewerIds.length >= need || iv.interviewerIds.includes(id) || !available(id, iv.slotId) || !free(id, slot)) continue;
      iv.interviewerIds.push(id);
      book(id, slot);
    }
  }

  const seatsNeeded = (slotId) => interviews.filter((i) => i.slotId === slotId).reduce((sum, i) => sum + Math.max(0, need - i.interviewerIds.length), 0);
  const slotOrder = [...new Set(interviews.map((i) => i.slotId))].sort(
    (a, b) => supply.get(a) - seatsNeeded(a) - (supply.get(b) - seatsNeeded(b)) || time(slots.get(a).startsAt) - time(slots.get(b).startsAt)
  );
  for (const slotId of slotOrder) {
    const slot = slots.get(slotId);
    const group = interviews.filter((i) => i.slotId === slotId).sort((a, b) => tie(a.rusheeId) - tie(b.rusheeId));
    for (let seat = 0; seat < need; seat += 1) {
      for (const iv of group) {
        if (iv.interviewerIds.length > seat) continue;
        const pick = brothers
          .filter((b) => b.slotIds.has(slotId) && !iv.interviewerIds.includes(b.id) && free(b.id, slot))
          .sort((a, b) => load.get(a.id) - load.get(b.id) || tie(`${a.id}:${slotId}`) - tie(`${b.id}:${slotId}`))[0];
        if (!pick) continue;
        iv.interviewerIds.push(pick.id);
        book(pick.id, slot);
      }
    }
  }

  const unplaced = rushees
    .filter((r) => !placed.has(r.id))
    .map((r) => ({ rusheeId: r.id, reason: options.get(r.id).size ? 'full' : 'noAvailability' }));
  const understaffed = interviews
    .filter((i) => i.interviewerIds.length < need)
    .map((i) => ({ rusheeId: i.rusheeId, slotId: i.slotId, have: i.interviewerIds.length, need }));

  return {
    interviews: interviews.sort((a, b) => time(slots.get(a.slotId).startsAt) - time(slots.get(b.slotId).startsAt) || a.rusheeId.localeCompare(b.rusheeId)),
    unplaced,
    understaffed,
    load: Object.fromEntries([...load.entries()].filter(([, n]) => n > 0)),
  };
};

module.exports = { schedule, overlaps, hash };
