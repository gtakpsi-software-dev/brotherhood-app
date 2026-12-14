const crypto = require('crypto');

const FIRST = [
  'Avery', 'Jordan', 'Maya', 'Noah', 'Priya', 'Mateo', 'Chloe', 'Ethan', 'Aisha', 'Lucas', 'Sofia', 'Daniel', 'Hana', 'Marcus', 'Elena',
  'Owen', 'Zara', 'Isaac', 'Leila', 'Caleb', 'Nina', 'Julian', 'Amara', 'Gabriel', 'Ivy', 'Rohit', 'Grace', 'Samuel', 'Yara', 'Tyler',
  'Mei', 'Andre', 'Lena', 'Kofi', 'Ruby', 'Diego', 'Tessa', 'Arjun', 'Naomi', 'Felix', 'Imani', 'Henry', 'Sana', 'Miles', 'Clara',
  'Kenji', 'Aaliyah', 'Victor', 'Jade', 'Omar', 'Bianca', 'Ravi', 'Lucy', 'Theo', 'Farah', 'Wesley', 'Anya', 'Dominic', 'Keira', 'Malik',
  'Iris', 'Rafael', 'Talia', 'Simon', 'Nadia', 'Ezra', 'Paige', 'Hugo', 'Esme', 'Bryce',
];

const LAST = [
  'Alvarez', 'Bennett', 'Chandra', 'Dawson', 'Eriksen', 'Fofana', 'Garcia', 'Hollis', 'Ibarra', 'Jansen', 'Kimura', 'Lindqvist', 'Moreau',
  'Nakamura', 'Okafor', 'Pereira', 'Quinlan', 'Ramirez', 'Sato', 'Thornton', 'Umar', 'Vasquez', 'Whitfield', 'Xu', 'Yilmaz', 'Zhang',
  'Abernathy', 'Bose', 'Castillo', 'Delacroix', 'Ellison', 'Fischer', 'Grant', 'Haddad', 'Iyer', 'Jovanovic', 'Kowalski', 'Lam', 'Mensah',
  'Novak', 'Osei', 'Park', 'Rossi', 'Shah', 'Takahashi', 'Underwood', 'Varga', 'Wu', 'Young', 'Zimmer', 'Barros', 'Coleman', 'Dubois',
  'Estrada', 'Fitzgerald', 'Gupta', 'Huang', 'Ingram', 'Kaur', 'Larsen', 'Mbeki', 'Nguyen', 'Olsen', 'Patel', 'Reyes', 'Silva', 'Tran',
  'Voss', 'Walsh', 'Ahmed',
];

const HOUSING = [
  'Glenn Hall', 'Towers', 'Smith Hall', 'North Avenue East', 'North Avenue West', 'Woodruff North', 'Woodruff South', 'Eighth Street',
  'Center Street', 'Fulmer Hall', 'Harrison Hall', 'Hefner Hall', 'Off campus, Midtown', 'Off campus, Home Park', 'Off campus, West Midtown',
];

const hashInt = (text) => crypto.createHash('sha256').update(String(text)).digest().readUInt32BE(0);

const hash01 = (text) => hashInt(text) / 0xffffffff;

const pick = (items) => items[Math.floor(Math.random() * items.length)];

const pickStable = (items, key) => items[hashInt(key) % items.length];

const chance = (p) => Math.random() < p;

const between = (min, max) => min + Math.random() * (max - min);

const intBetween = (min, max) => Math.floor(between(min, max + 1));

const gaussian = () => {
  let u = 0;
  let v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

const shuffle = (items) => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

const sample = (items, n) => shuffle(items).slice(0, Math.max(0, n));

const personName = (index, salt) => {
  const first = FIRST[(index * 7 + hashInt(salt)) % FIRST.length];
  const last = LAST[(index * 13 + hashInt(`${salt}:${index}`)) % LAST.length];
  return { firstName: first, lastName: last };
};

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '');

const simEmail = (first, last, tag) => `${slug(first)}.${slug(last)}.${tag}@sim.invalid`;

const phoneFor = (index) => `404555${String(1000 + (index % 9000)).padStart(4, '0')}`;

const quality = (email) => {
  const base = hash01(`quality:${email}`);
  return clamp(0.15 + base * 0.8, 0, 1);
};

const brotherBias = (id) => (hash01(`bias:${id}`) - 0.5) * 0.9;

const RUSH_POSITIVE = [
  'Really engaged in our 1:1 and asked thoughtful questions about the professional side.',
  'Clear answer on why AKPsi, tied it to wanting a community that pushes each other.',
  'Great listener in the group activity and made sure quieter people got to talk.',
  'Came prepared, knew about our consulting and finance tracks.',
  'Talked about leading a project team in their major and owned a mistake they made.',
  'Very natural conversation, followed up on something I mentioned earlier in the night.',
  'Introduced themselves to three brothers on their own and remembered names.',
  'Strong professionalism, dressed well and was on time to every station.',
];

const RUSH_MIXED = [
  'Pleasant to talk to but the why AKPsi answer was pretty generic.',
  'Good in the 1:1, a bit quiet during the group case.',
  'Seemed interested, though they mostly talked about another org they are in.',
  'Solid answers, nothing that stood out either way.',
  'Took a while to open up, warmer by the end of the night.',
  'Knows what they want career-wise, less clear on what they would give back.',
];

const RUSH_NEGATIVE = [
  'Was on their phone during the group activity.',
  'Interrupted other rushees a few times in the case.',
  'Could not really say why AKPsi beyond resume value.',
  'Left early and did not talk to many brothers.',
  'Answers felt rehearsed and they did not ask anything back.',
];

const VAGUE = ['Seemed nice.', 'Good vibes.', 'Cool person I think.', 'Talked briefly, fine.', 'Nice.', 'Solid.'];

const CLOSERS = ['Would like to see more of them.', 'Want to talk again on night 2.', 'Curious how PIS goes.', '', '', ''];

const POSITIVE_WORDS = /\b(great|strong|really engaged|clear|natural|prepared|thoughtful)\b/i;
const NEGATIVE_WORDS = /\b(phone|interrupted|could not|left early|rehearsed)\b/i;

const ratingsFor = (q, bias, categories, notSeenRate = 0.08) =>
  Object.fromEntries(
    categories.map((key) => [key, chance(notSeenRate) ? null : clamp(Math.round(1 + 4 * q + bias + gaussian() * 0.65), 1, 5)])
  );

const average = (values) => {
  const nums = values.filter((v) => typeof v === 'number');
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
};

const commentFor = ({ q, bias, firstName, major, categories }) => {
  const ratings = ratingsFor(q, bias, categories);
  if (chance(0.08)) return { text: pick(VAGUE), ratings, kind: 'vague' };
  const avg = average(Object.values(ratings)) ?? 3;
  const inconsistent = chance(0.05);
  const tone = inconsistent ? (avg >= 3 ? 'neg' : 'pos') : avg >= 3.6 ? 'pos' : avg >= 2.6 ? 'mix' : 'neg';
  const pool = tone === 'pos' ? RUSH_POSITIVE : tone === 'mix' ? RUSH_MIXED : RUSH_NEGATIVE;
  const parts = sample(pool, chance(0.5) ? 2 : 1);
  if (chance(0.35)) parts.unshift(`${firstName} (${major}).`);
  const closer = pick(CLOSERS);
  if (closer) parts.push(closer);
  return { text: parts.join(' '), ratings, kind: inconsistent ? 'inconsistent' : 'normal' };
};

const looksVague = (text) => String(text || '').trim().length < 45;

const looksInconsistent = (text, ratings) => {
  const avg = average(Object.values(ratings || {}));
  if (avg === null) return false;
  return (POSITIVE_WORDS.test(text) && avg <= 2.2) || (NEGATIVE_WORDS.test(text) && avg >= 3.8);
};

const revisionFor = (firstName, q) =>
  q >= 0.55
    ? `Revised: talked with ${firstName} for about ten minutes about their internship search. Specific, curious questions about our professional events and a clear reason for wanting a close-knit chapter.`
    : `Revised: short conversation with ${firstName}. Friendly, but the answers stayed general and they did not connect their goals to AKPsi. Would want to see more on the next night.`;

const PIS_ANSWERS = {
  pos: [
    'Gave a structured answer with a real example from a team project and what they learned.',
    'Very genuine. Talked about mentoring younger students and wanting that kind of community.',
    'Strong, specific answer. Followed up our question with one of their own.',
  ],
  mix: [
    'Answer was fine but stayed high level. Needed a follow-up to get an example.',
    'Started strong, lost the thread halfway through.',
    'Reasonable answer, a little rehearsed.',
  ],
  neg: [
    'Struggled to give an example. Answer did not really address the question.',
    'Very short answer and did not elaborate when asked.',
    'Seemed unprepared for this one.',
  ],
};

const toneOf = (q) => (q >= 0.62 ? 'pos' : q >= 0.42 ? 'mix' : 'neg');

const pisAnswer = (q) => pick(PIS_ANSWERS[toneOf(q + gaussian() * 0.08)]);

const SCRIBE_LINES = {
  doneWell: [
    'Clear structure, opened with the main point.',
    'Good eye contact and pacing.',
    'Handled the follow-up question calmly.',
    'Slides were clean and easy to read.',
    'Strong example from their internship.',
  ],
  toImprove: [
    'Rushed the ending, could slow down.',
    'Filler words in the first minute.',
    'Could tie the answer back to the question more directly.',
    'Too much text on the second slide.',
    'Speak up a bit more in the room.',
  ],
};

const scribeLine = (key) => pick(SCRIBE_LINES[key] || [...SCRIBE_LINES.doneWell, ...SCRIBE_LINES.toImprove]);

module.exports = {
  FIRST,
  LAST,
  HOUSING,
  hashInt,
  hash01,
  pick,
  pickStable,
  chance,
  between,
  intBetween,
  gaussian,
  clamp,
  shuffle,
  sample,
  personName,
  simEmail,
  phoneFor,
  quality,
  brotherBias,
  commentFor,
  looksVague,
  looksInconsistent,
  revisionFor,
  pisAnswer,
  toneOf,
  scribeLine,
  average,
};
