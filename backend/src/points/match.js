const LINE_MAX = 400;

const normalize = (value) => {
  const raw = String(value ?? '').trim().toLowerCase();
  if (/^\S+@\S+\.\S+$/.test(raw)) return raw;
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
};

const stripBullet = (line) => line.replace(/^\s*(?:\d+[.)]|[-*•·])\s+/, '').trim();

const aliasesOf = (user) =>
  String(user.altName || '')
    .split(',')
    .map(normalize)
    .filter(Boolean);

const indexMembers = (users) => {
  const tiers = [new Map(), new Map(), new Map()];
  const put = (tier, key, user) => {
    if (!key) return;
    const set = tiers[tier].get(key) || new Set();
    set.add(String(user._id));
    tiers[tier].set(key, set);
  };
  users.forEach((user) => {
    const first = normalize(user.firstName);
    const last = normalize(user.lastName);
    put(0, `${first} ${last}`, user);
    put(0, `${last} ${first}`, user);
    put(0, normalize(user.email), user);
    if (user.directory?.gtEmail) put(0, normalize(user.directory.gtEmail), user);
    aliasesOf(user).forEach((alias) => {
      put(1, `${alias} ${last}`, user);
      put(1, `${last} ${alias}`, user);
    });
    const firstWord = first.split(' ')[0];
    const lastWord = last.split(' ').pop();
    put(2, `${firstWord} ${lastWord}`, user);
  });
  return tiers;
};

const shorten = (key) => {
  const words = key.split(' ');
  return words.length > 2 ? `${words[0]} ${words[words.length - 1]}` : key;
};

const lookup = (tiers, cell) => {
  const key = normalize(cell);
  if (!key) return null;
  for (const [tier, map] of tiers.entries()) {
    const found = map.get(tier === 2 ? shorten(key) : key);
    if (found) return { ids: [...found], via: ['name', 'alternate name', 'first and last name'][tier] };
  }
  return null;
};

const matchLines = (text, users) => {
  const tiers = indexMembers(users);
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => stripBullet(l.slice(0, LINE_MAX)))
    .filter(Boolean);
  const seen = new Set();
  const result = { matched: [], unmatched: [], ambiguous: [], duplicates: [] };
  lines.forEach((line) => {
    const cells = line.split(/[\t;]/).map((c) => c.trim()).filter(Boolean);
    const hit = [line, ...cells].map((cell) => lookup(tiers, cell)).find(Boolean);
    if (!hit) return result.unmatched.push(line);
    if (hit.ids.length > 1) {
      return result.ambiguous.push({ line, candidates: hit.ids.map((id) => ({ id, name: `${byId.get(id).firstName} ${byId.get(id).lastName}` })) });
    }
    const [id] = hit.ids;
    if (seen.has(id)) return result.duplicates.push(line);
    seen.add(id);
    const user = byId.get(id);
    result.matched.push({ line, userId: id, name: `${user.firstName} ${user.lastName}`, via: hit.via });
  });
  return result;
};

module.exports = { matchLines, normalize };
