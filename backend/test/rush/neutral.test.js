const { test } = require('node:test');
const assert = require('node:assert/strict');
const { neutralWords, hideNames, cleanerFor } = require('../../src/rush/neutral');

const cases = (fn, rows) => rows.forEach(([from, to]) => assert.equal(fn(from), to, from));

test('pronouns become they, with the common verbs fixed', () => {
  cases(neutralWords, [
    ['She was great. He is quiet.', 'They were great. They are quiet.'],
    ["She's really kind and he's been to two events.", "They're really kind and they've been to two events."],
    ["He’ll fit in, she’d lead.", 'They’ll fit in, they’d lead.'],
    ["She doesn't talk much, but does he listen?", "They don't talk much, but do they listen?"],
    ['I asked her about her major and told her to come back.', 'I asked them about their major and told them to come back.'],
    ['Loved talking to her. His pitch was good, and the idea was his.', 'Loved talking to them. Their pitch was good, and the idea was theirs.'],
    ['He introduced himself; the seat was hers.', 'They introduced themself; the seat was theirs.'],
    ['HE WAS LOUD', 'THEY WERE LOUD'],
    ['he/she said s/he uses she/her, ask him/her for his/her resume', 'they said they uses they/them, ask them for their resume'],
  ]);
});

test('gendered words go too, and ordinary words are left alone', () => {
  cases(neutralWords, [
    ['Great guy, polite girl, a true gentleman.', 'Great person, polite person, a true person.'],
    ['The women in the group and the guys', 'The people in the group and the people'],
    ['You guys should meet them. A freshman, then a theme, the shepherd, this history.', 'You guys should meet them. A freshman, then a theme, the shepherd, this history.'],
    ['They were great and their energy was theirs.', 'They were great and their energy was theirs.'],
    ['', ''],
  ]);
});

test('names become the code, but a word that only looks like a name stays', () => {
  const avery = { firstName: 'Avery', lastName: 'Chen', code: 'R-07' };
  cases((t) => hideNames(t, avery), [
    ["Avery Chen was fun. avery's idea, AVERY!", "R-07 was fun. R-07's idea, R-07!"],
    ['Averyton and Chennai are places', 'Averyton and Chennai are places'],
  ]);
  const will = { firstName: 'Will', lastName: 'Park', code: 'R-12' };
  cases((t) => hideNames(t, will), [['Will will do well by the park. Talk to Will Park.', 'R-12 will do well by the park. Talk to R-12.']]);
  const maria = { firstName: 'María José', lastName: 'Núñez-Ortiz', code: 'R-03' };
  cases((t) => hideNames(t, maria), [['María José Núñez-Ortiz, or just María', 'R-03, or just R-03']]);
  assert.equal(hideNames('a.b', { firstName: 'a.', lastName: '(x', code: 'R-1' }), 'a.b');
  assert.equal(hideNames('Hi', { firstName: '', lastName: '', code: 'R-1' }), 'Hi');
});

test('each part only runs when that field is hidden', () => {
  const rushee = { firstName: 'Avery', lastName: 'Chen', code: 'R-07' };
  const text = 'Avery said she codes.';
  const run = (...hidden) => cleanerFor(new Set(hidden), rushee)(text);
  assert.deepEqual([run(), run('name'), run('pronouns'), run('name', 'pronouns')], [text, 'R-07 said she codes.', 'Avery said they codes.', 'R-07 said they codes.']);
});

test('long text stays fast', () => {
  const started = Date.now();
  neutralWords(`${'she '.repeat(1250)}${"'".repeat(2000)}`);
  hideNames('a '.repeat(2500), { firstName: 'a a a a', lastName: 'aa-aa', code: 'R-1' });
  assert.ok(Date.now() - started < 500);
});
