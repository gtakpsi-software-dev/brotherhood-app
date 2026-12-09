const VERIFY_PER_15_MIN = 20;
const SEASON_PER_MIN = 120;
const PASS_PER_MIN = 600;
const SEASON_CAP_DEFAULT = 1000;

const limitRows = (world, { registered = 0 } = {}) => {
  const { config, params } = world;
  const spoof = config.spoofIps;
  const perIp = (count, limit) => (spoof ? 'ok' : count > limit ? 'trips' : 'ok');
  const ipNote = spoof
    ? 'Each sim actor sends its own X-Forwarded-For, which the service trusts with TRUST_PROXY=1 and nothing in front (local).'
    : 'All sim traffic comes from one IP. On staging, set TRUST_PROXY=2 on this service (staging only, never production) so the per-IP limit keys on the sim\'s X-Forwarded-For, or keep runs under the limit.';
  return [
    {
      service: 'rush-public',
      route: 'POST /v1/auth/verify',
      limit: `${VERIFY_PER_15_MIN} per 15 min per IP`,
      status: perIp(params.rushees, VERIFY_PER_15_MIN),
      override: 'No env for the number. TRUST_PROXY decides what counts as the IP.',
      note: `${params.rushees} rushees per wave. ${ipNote}`,
    },
    {
      service: 'rush-public',
      route: 'GET /v1/season',
      limit: `${SEASON_PER_MIN} per min per IP`,
      status: perIp(registered, SEASON_PER_MIN),
      override: 'No env for the number. TRUST_PROXY.',
      note: `The "rush home" burst sends one per rushee (${registered} now).`,
    },
    {
      service: 'rush-public',
      route: 'POST /v1/auth/code',
      limit: '10 per 15 min per IP; 5 per hour per email; daily cap RUSH_MAIL_DAILY_CAP',
      status: 'n/a',
      override: 'RUSH_MAIL_DAILY_CAP',
      note: 'The sim never calls it, so no email is sent. It writes emailcodes directly and calls /auth/verify. RUSH_EMAIL_DOMAINS is only checked here, so @sim.invalid works on a gatech.edu-only staging.',
    },
    {
      service: 'rush-public',
      route: 'POST /v1/me (season cap)',
      limit: 'RUSH_SEASON_CAP registrations per season (default 1000)',
      status: registered + params.rushees > SEASON_CAP_DEFAULT ? 'trips' : 'ok',
      override: 'RUSH_SEASON_CAP',
      note: `${registered} registered now, ${params.rushees} more per wave.`,
    },
    {
      service: 'rush-public',
      route: 'per-rushee limits (me 120/min, create 10/h, photo 10/h, availability 30/h)',
      limit: 'per rushee email',
      status: 'ok',
      override: 'None',
      note: 'Each sim rushee does each step once per run.',
    },
    {
      service: 'brother API',
      route: 'rush writes (check-in, comments, sorting, invite marks)',
      limit: '60 per min per user (editLimiter)',
      status: 'ok',
      override: 'None',
      note: 'The sim spreads writes: 3 to 12 door brothers sized to the check-in window (at most 45 check-ins a minute each), sorting and invite marks across bid committee members.',
    },
    {
      service: 'brother API',
      route: 'rush reads',
      limit: '120 per min per user (lookupLimiter); live polls 600 per min per user',
      status: 'ok',
      override: 'None',
      note: 'Vote polling is 30 per min per brother and room polling 40 per min per member (about 170 with the fast bid committee toggle, plus 200 for a sim lead waiting on its vote).',
    },
    {
      service: 'brother API',
      route: 'POST /api/events/checkin/pass',
      limit: `${PASS_PER_MIN} per min per IP`,
      status: perIp(config.counts.brothers + 40, PASS_PER_MIN),
      override: 'No env for the number. TRUST_PROXY.',
      note: 'One per attendee at a chapter event.',
    },
    {
      service: 'brother API',
      route: 'POST /api/auth/login',
      limit: '20 per 15 min per IP; 10 per 15 min per account',
      status: 'n/a',
      override: 'TRUST_PROXY',
      note: 'The sim mints JWTs and never logs in. Only your own tabs use it.',
    },
  ];
};

module.exports = { limitRows };
