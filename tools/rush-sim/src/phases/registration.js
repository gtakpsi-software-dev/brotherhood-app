const crypto = require('crypto');
const { must } = require('../http');
const { log } = require('../log');
const { avatarJpeg } = require('../avatar');
const { personName, simEmail, phoneFor, pick, pickStable, chance, HOUSING, hashInt } = require('../fake');

const CLASS_WEIGHTS = [0.45, 0.33, 0.14, 0.06, 0.02];

const weighted = (items, weights, key) => {
  const roll = (hashInt(`class:${key}`) % 1000) / 1000;
  let acc = 0;
  for (let i = 0; i < items.length; i += 1) {
    acc += weights[i] ?? 0;
    if (roll < acc) return items[i];
  }
  return items[items.length - 1];
};

const profileFor = (index, form) => {
  const name = personName(index, 'rushee');
  const email = simEmail(name.firstName, name.lastName, `r${String(index).padStart(4, '0')}`);
  return {
    email,
    profile: {
      ...name,
      pronouns: chance(0.85) ? pickStable(form.pronouns, email) : '',
      phone: phoneFor(index),
      housing: pickStable(HOUSING, email),
      major: pickStable(form.majors, `major:${email}`),
      classYear: weighted(form.classYears, CLASS_WEIGHTS, email),
      exposure: pick(form.exposure),
    },
  };
};

const registerOne = async (world, { email, profile }) => {
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  await world.writeCode(email, code);
  const verified = must(await world.publicRush(email).post('/auth/verify', { email, code }), `Verifying ${email}`);
  await world.rememberRusheeToken(email, verified.token);
  const me = world.rushAs(email, verified.token);
  if (!verified.registered) {
    const created = await me.post('/me', profile);
    if (!created.ok && created.status !== 409) throw new Error(`Registering ${email} failed: ${created.status} ${created.message}`);
  }
  const form = new FormData();
  form.append('photo', new Blob([await avatarJpeg(profile.firstName, profile.lastName)], { type: 'image/jpeg' }), 'photo.jpg');
  must(await me.put('/me/photo', undefined, { form }), `Uploading ${email}'s photo`);
};

const nextIndex = async (world) => {
  const seasonId = await world.seasonId();
  const rows = await world.db.intake.collection('registrations').find({ seasonId, email: /\.r\d{4}@sim\.invalid$/ }).project({ email: 1 }).toArray();
  return rows.reduce((max, r) => Math.max(max, Number(r.email.match(/\.r(\d{4})@/)[1])), 0) + 1;
};

const wave = async (world, ctx, { count, windowSec }) => {
  const season = must(await world.publicRush('wave').get('/season'), 'Loading the public season');
  if (!season.season) throw new Error('rush-public has no open season yet. Run Setup, then wait up to 30 s for its cache.');
  const form = season.season.form;
  const start = await nextIndex(world);
  const people = Array.from({ length: count }, (_, i) => profileFor(start + i, form));
  const offsets = people.map(() => Math.random() * windowSec * 1000).sort((a, b) => a - b);
  const began = Date.now();
  let done = 0;
  let failed = 0;
  await Promise.all(
    people.map(async (person, i) => {
      await ctx.sleep(offsets[i]);
      try {
        await registerOne(world, person);
        done += 1;
      } catch (error) {
        failed += 1;
        if (failed <= 10) log.warn(error.message);
      }
      ctx.progress(`${done} registered, ${failed} failed of ${count}`);
    })
  );
  const seconds = Math.round((Date.now() - began) / 1000);
  return `${done} of ${count} rushees registered in ${seconds} s${failed ? `, ${failed} failed` : ''}`;
};

module.exports = { wave, profileFor };
