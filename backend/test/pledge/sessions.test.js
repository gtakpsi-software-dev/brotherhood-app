const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { setClient } = require('../../src/utils/feedbackSummary');
const h = require('./helpers');

let app;

before(async () => {
  app = await h.start();
});
after(h.stop);
beforeEach(h.reset);
afterEach(() => setClient(undefined));

const cast = async (sessionBody = {}) => {
  await h.openFeatures();
  await h.term();
  const people = {
    pledgeEd: await h.makeUser('brother', { pledgeEd: true }),
    one: await h.makeUser('brother'),
    two: await h.makeUser('brother'),
    a: await h.makeUser('pledge'),
    b: await h.makeUser('pledge'),
  };
  const res = await h.as(app, people.pledgeEd).post('/pledge-program/sessions', {
    title: 'Midterm: resumes',
    kind: 'resume',
    scribeIds: [people.one.id, people.two.id],
    status: 'live',
    ...sessionBody,
  });
  assert.equal(res.status, 201, res.body.message);
  people.session = res.body.data;
  return people;
};

const sheet = (people, pledge, rest = '') => `/pledge-program/sessions/${people.session.id}/sheets/${pledge.id}${rest}`;

const write = async (people, who, pledge, key, value) => {
  const c = h.as(app, who);
  const taken = await c.post(sheet(people, pledge, `/lease/${key}`));
  assert.equal(taken.status, 200, taken.body.message);
  const section = taken.body.data.sections.find((s) => s.key === key);
  const saved = await c.put(sheet(people, pledge, `/sections/${key}`), { value, rev: section.rev });
  assert.equal(saved.status, 200, saved.body.message);
  await c.delete(sheet(people, pledge, `/lease/${key}`));
  return saved.body.data;
};

test('sessions default to every pledge and the two standard sections', async () => {
  const people = await cast();
  assert.deepEqual(people.session.sections, [
    { key: 'doneWell', label: 'Done well' },
    { key: 'toImprove', label: 'To improve' },
  ]);
  assert.equal(people.session.pledges.length, 2);
  const edited = await h.as(app, people.pledgeEd).put(`/pledge-program/sessions/${people.session.id}`, {
    sections: [{ key: 'doneWell', label: 'Things done well' }, { label: 'Not done well' }, { label: 'Not done well' }],
  });
  assert.deepEqual(edited.body.data.sections.map((s) => s.key), ['doneWell', 'notDoneWell', 'notDoneWell2']);
});

test('one scribe types in a section at a time', async () => {
  const people = await cast();
  const one = h.as(app, people.one);
  const two = h.as(app, people.two);
  const taken = await one.post(sheet(people, people.a, '/lease/doneWell'));
  assert.equal(taken.status, 200);
  assert.equal(taken.body.data.sections[0].holder.mine, true);

  const blocked = await two.post(sheet(people, people.a, '/lease/doneWell'));
  assert.equal(blocked.status, 409);
  assert.match(blocked.body.message, new RegExp(`${people.one.name} is typing`));
  assert.equal(blocked.body.data.sections[0].holder.name, people.one.name);
  assert.equal((await two.post(sheet(people, people.a, '/lease/toImprove'))).status, 200);
  assert.equal((await two.post(sheet(people, people.b, '/lease/doneWell'))).status, 200);
  assert.equal((await two.put(sheet(people, people.a, '/sections/doneWell'), { value: 'Sneaky', rev: 0 })).status, 409);

  const saved = await one.put(sheet(people, people.a, '/sections/doneWell'), { value: 'Strong bullets', rev: 0 });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.data.sections[0].value, 'Strong bullets');
  assert.equal(saved.body.data.sections[0].rev, 1);
  assert.equal((await one.put(sheet(people, people.a, '/sections/doneWell'), { value: 'Stale', rev: 0 })).status, 409);

  await one.delete(sheet(people, people.a, '/lease/doneWell'));
  const next = await two.post(sheet(people, people.a, '/lease/doneWell'));
  assert.equal(next.status, 200);
  const seen = (await one.get(sheet(people, people.a))).body.data;
  assert.equal(seen.sections[0].holder.name, people.two.name);
  assert.equal(seen.sections[0].updatedBy.name, people.one.name);
  assert.equal(seen.summary, null);

  const unchanged = await one.get(sheet(people, people.a, `?since=${seen.rev}`));
  assert.equal(unchanged.body.data.unchanged, true);
  assert.equal((await one.post(sheet(people, people.a, '/lease/nope'))).status, 404);
  assert.equal((await one.get(`/pledge-program/sessions/${people.session.id}/sheets/${people.pledgeEd.id}`)).status, 404);
});

test('the pledge ed points everyone at the pledge being discussed', async () => {
  const people = await cast();
  const pledgeEd = h.as(app, people.pledgeEd);
  assert.equal((await pledgeEd.put(`/pledge-program/sessions/${people.session.id}/current`, { pledgeId: people.pledgeEd.id })).status, 404);
  await pledgeEd.put(`/pledge-program/sessions/${people.session.id}/current`, { pledgeId: people.b.id });
  const poll = (await h.as(app, people.one).get(sheet(people, people.a, '?since=0'))).body.data;
  assert.equal(poll.currentPledgeId, people.b.id);
  assert.equal((await h.as(app, people.one).put(`/pledge-program/sessions/${people.session.id}/current`, { pledgeId: people.a.id })).status, 403);
});

test('pledges see nothing until release, and raw notes only when the session shows them', async () => {
  const people = await cast();
  const pledgeEd = h.as(app, people.pledgeEd);
  await write(people, people.one, people.a, 'doneWell', 'Clean formatting and strong verbs.');
  await write(people, people.two, people.a, 'toImprove', 'Quantify the internship bullets.');
  await write(people, people.one, people.b, 'doneWell', 'Good layout.');
  const mine = async (who) => (await h.as(app, who).get('/pledge-program/me')).body.data.feedback;

  assert.deepEqual(await mine(people.a), []);
  assert.equal((await pledgeEd.post(sheet(people, people.a, '/release'))).status, 400);
  await pledgeEd.put(sheet(people, people.a, '/summary'), { text: 'Strong formatting. Add numbers to your bullets.' });
  assert.deepEqual(await mine(people.a), []);

  const released = await pledgeEd.post(sheet(people, people.a, '/release'));
  assert.ok(released.body.data.releasedAt);
  const seen = await mine(people.a);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].summary, 'Strong formatting. Add numbers to your bullets.');
  assert.equal(seen[0].notes, null);
  assert.deepEqual(await mine(people.b), []);
  assert.doesNotMatch(JSON.stringify(seen), /Member/);

  await pledgeEd.put(`/pledge-program/sessions/${people.session.id}`, { showNotes: true });
  const withNotes = (await mine(people.a))[0];
  assert.deepEqual(withNotes.notes, [
    { label: 'Done well', value: 'Clean formatting and strong verbs.' },
    { label: 'To improve', value: 'Quantify the internship bullets.' },
  ]);
  assert.doesNotMatch(JSON.stringify(withNotes), new RegExp(`${people.one.name}|${people.two.name}`));

  const all = await pledgeEd.post(`/pledge-program/sessions/${people.session.id}/release`);
  assert.deepEqual(all.body.data, { released: 2, skipped: 0 });
  assert.equal((await mine(people.b))[0].summary, '');

  await pledgeEd.post(sheet(people, people.a, '/release'), { released: false });
  assert.deepEqual(await mine(people.a), []);
  const detail = (await pledgeEd.get(`/pledge-program/sessions/${people.session.id}`)).body.data;
  assert.deepEqual(detail.counts, { pledges: 2, notes: 2, summaries: 1, released: 1 });
});

test('release all skips pledges without a summary when notes are hidden', async () => {
  const people = await cast();
  const pledgeEd = h.as(app, people.pledgeEd);
  await write(people, people.one, people.a, 'doneWell', 'Confident delivery.');
  await pledgeEd.put(sheet(people, people.b, '/summary'), { text: 'Keep practicing your opener.' });
  const all = await pledgeEd.post(`/pledge-program/sessions/${people.session.id}/release`);
  assert.deepEqual(all.body.data, { released: 1, skipped: 1 });
});

test('AI drafts never send member names and refuse summaries that name a member', async () => {
  const people = await cast();
  const pledgeEd = h.as(app, people.pledgeEd);
  await write(people, people.one, people.a, 'doneWell', `${people.two.name} said the resume reads cleanly. ${people.two.name.split(' ')[1]} agrees the layout is tidy.`);
  await write(people, people.two, people.a, 'toImprove', `Per ${people.one.name}: quantify impact in each bullet.`);
  const calls = [];
  let reply = { strengths: ['Clear, tidy layout'], improve: ['Add numbers to show impact'], overall: 'A solid resume with room to show results.' };
  setClient({
    messages: {
      parse: async (args) => {
        calls.push(args);
        return { stop_reason: 'end_turn', model: 'test-model', parsed_output: reply };
      },
    },
  });

  const drafted = await pledgeEd.post(sheet(people, people.a, '/draft'));
  assert.equal(drafted.status, 200, drafted.body.message);
  assert.equal(calls.length, 1);
  const sent = `${calls[0].system}\n${JSON.stringify(calls[0].messages)}`;
  for (const person of [people.one, people.two, people.pledgeEd, people.a]) {
    assert.ok(!sent.includes(person.name), `prompt includes ${person.name}`);
    assert.ok(!sent.includes(person.name.split(' ')[1]), `prompt includes ${person.name.split(' ')[1]}`);
  }
  assert.match(sent, /reads cleanly/);
  assert.match(sent, /resume/);
  assert.equal(drafted.body.data.summary.source, 'ai');
  assert.match(drafted.body.data.summary.text, /Done well\n- Clear, tidy layout/);
  assert.match(drafted.body.data.summary.text, /To work on\n- Add numbers to show impact/);

  reply = { strengths: [`Great work per ${people.one.name}`], improve: [], overall: 'Fine.' };
  const leaked = await pledgeEd.post(sheet(people, people.a, '/draft'));
  assert.equal(leaked.status, 502);
  assert.match(leaked.body.message, /by name/);
  const kept = (await pledgeEd.get(sheet(people, people.a))).body.data.summary.text;
  assert.match(kept, /Clear, tidy layout/);

  assert.equal((await pledgeEd.post(sheet(people, people.b, '/draft'))).status, 400);
  assert.equal((await h.as(app, people.one).post(sheet(people, people.a, '/draft'))).status, 403);
});

test('AI drafts follow the aiSummaries switch', async () => {
  await h.openFeatures(['pledgeProgram']);
  await h.Feature.create({ key: 'aiSummaries', audience: 'off' });
  await h.term();
  const pledgeEd = await h.makeUser('brother', { pledgeEd: true });
  const pledge = await h.makeUser('pledge');
  const session = (await h.as(app, pledgeEd).post('/pledge-program/sessions', { title: 'Cold calls', status: 'live' })).body.data;
  const res = await h.as(app, pledgeEd).post(`/pledge-program/sessions/${session.id}/sheets/${pledge.id}/draft`);
  assert.equal(res.status, 404);
  assert.equal((await h.as(app, pledgeEd).get('/pledge-program/access')).body.data.aiSummaries, false);
});
