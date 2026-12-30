const PEOPLE = {
  gentleman: 'person', lady: 'person', guy: 'person', girl: 'person', gal: 'person', dude: 'person', man: 'person', woman: 'person', boy: 'person',
  gentlemen: 'people', ladies: 'people', guys: 'people', girls: 'people', gals: 'people', dudes: 'people', men: 'people', women: 'people', boys: 'people',
};

const VERBS = { was: 'were', is: 'are', has: 'have', does: 'do', "wasn't": "weren't", "isn't": "aren't", "hasn't": "haven't", "doesn't": "don't" };

const HAS_AFTER = new Set(['been', 'got', 'had', 'done', 'gone', 'made', 'taken', 'seen', 'worked', 'started', 'already']);

const AFTER_THEM = new Set(
  'a about after again all also an and around as asking at away back because before being both but by could during even ever first for from he here how i if in into is it just later like more much not of off on once or out over she should since so than that the then there they this though through to today together tonight too twice up very was we well what when where which while who why will with would yesterday yet you'.split(' ')
);

const EVERYDAY = new Set(
  'amber an angel art autumn baker banks best bill black brown case chase christian cook dawn day days dean de do drew faith field fields frank gene good grace grant gray green harmony he hill hope hunter iris ivy jade jay jewel joy king la li lily long love mark max may melody miles my page park pat patience penny price ray reed rich rivers rose ruby she sky so star stone sue summer sunny the they van violet wells white will wood woods you young'.split(' ')
);

const plain = (word) => word.toLowerCase().replace(/’/g, "'");

const matchCase = (from, to) => {
  if (from.length > 1 && from === from.toUpperCase() && /[A-Z]/.test(from)) return to.toUpperCase();
  return /^[A-Z]/.test(from) ? to[0].toUpperCase() + to.slice(1) : to;
};

const nextWord = (text, at) => plain(/^\s+([A-Za-z'’]+)/.exec(text.slice(at))?.[1] || '');

const VERB = "wasn['’]t|isn['’]t|hasn['’]t|doesn['’]t|was|is|has|does";

const neutralWords = (text) =>
  text
    .replace(/\b(?:s\/he|s?he\/s?he)\b/gi, (m) => matchCase(m, 'they'))
    .replace(/\b(?:she\/hers?|he\/him|he\/his)\b/gi, (m) => matchCase(m[0], 'they/them'))
    .replace(/\b(?:him\/her|her\/him)\b/gi, (m) => matchCase(m[0], 'them'))
    .replace(/\b(?:his\/hers?|hers?\/his)\b/gi, (m) => matchCase(m[0], 'their'))
    .replace(/\b(s?he)(['’])(s|ll|d)\b/gi, (m, who, mark, end, at, all) => {
      if (end.toLowerCase() !== 's') return `${matchCase(who, 'they')}${mark}${end}`;
      return `${matchCase(who, 'they')}${mark}${HAS_AFTER.has(nextWord(all, at + m.length)) ? 've' : 're'}`;
    })
    .replace(new RegExp(`\\b(s?he)(\\s+)(${VERB})(?![A-Za-z'’])`, 'gi'), (m, who, gap, verb) => `${matchCase(who, 'they')}${gap}${matchCase(verb, VERBS[plain(verb)])}`)
    .replace(new RegExp(`\\b(${VERB})(\\s+)(s?he)\\b`, 'gi'), (m, verb, gap, who) => `${matchCase(verb, VERBS[plain(verb)])}${gap}${matchCase(who, 'they')}`)
    .replace(/\bs?he\b/gi, (m) => matchCase(m, 'they'))
    .replace(/\b(?:him|her)self\b/gi, (m) => matchCase(m, 'themself'))
    .replace(/\bhers\b/gi, (m) => matchCase(m, 'theirs'))
    .replace(/\bhim\b/gi, (m) => matchCase(m, 'them'))
    .replace(/\bhis\b/gi, (m, at, all) => matchCase(m, nextWord(all, at + m.length) ? 'their' : 'theirs'))
    .replace(/\bher\b/gi, (m, at, all) => {
      const next = nextWord(all, at + m.length);
      return matchCase(m, next && !AFTER_THEM.has(next) ? 'their' : 'them');
    })
    .replace(/\b(you\s+)?(gentlem[ae]n|lady|ladies|guys?|girls?|gals?|dudes?|m[ae]n|wom[ae]n|boys?)\b/gi, (m, you, word) => (you ? m : matchCase(word, PEOPLE[plain(word)])));

const escaped = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const nameParts = (rushee) =>
  [...new Set([rushee.firstName, rushee.lastName].flatMap((name) => String(name || '').split(/[\s-]+/)).filter((part) => part.length > 1))].sort((a, b) => b.length - a.length);

const isName = (found, part) => found === part || found === part.toUpperCase() || !EVERYDAY.has(part.toLowerCase());

const hideNames = (text, rushee) => {
  const parts = nameParts(rushee);
  if (!parts.length) return text;
  const any = parts.map(escaped).join('|');
  const named = (word) => isName(word, parts.find((p) => p.toLowerCase() === word.toLowerCase()) || word);
  return text.replace(new RegExp(`(?<![\\p{L}\\p{N}])(?:${any})(?:[\\s-]+(?:${any}))*(?![\\p{L}\\p{N}])`, 'giu'), (m) => {
    let hidden = false;
    return m
      .split(/([\s-]+)/)
      .reduce((out, piece, index, all) => {
        if (index % 2) return hidden && named(all[index + 1]) ? out : out + piece;
        const next = named(piece);
        const kept = next && hidden ? out : out + (next ? rushee.code : piece);
        hidden = next;
        return kept;
      }, '');
  });
};

const cleanerFor = (hidden, rushee) => (text) => {
  if (!text) return text;
  const named = hidden.has('name') ? hideNames(String(text), rushee) : String(text);
  return hidden.has('pronouns') ? neutralWords(named) : named;
};

module.exports = { cleanerFor, neutralWords, hideNames };
