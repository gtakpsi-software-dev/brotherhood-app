const { RUSH_PERMISSIONS } = require('../rush/permissions');
const { POINTS_PERMISSIONS } = require('../points/permissions');
const { PLEDGE_PERMISSIONS } = require('../pledge/permissions');

const AREAS = [
  { key: 'rush', label: 'Rush' },
  { key: 'pledgeEd', label: 'Pledge education' },
  { key: 'alumni', label: 'Alumni' },
  { key: 'points', label: 'Points and events' },
];

const FLAGS = {
  pledgeEd: 'Pledge ed switch on People',
  alumniEditor: 'Alumni editor switch on People',
};

const CHAPTER = [
  {
    key: 'pledgeEd.dashboards',
    area: 'pledgeEd',
    label: 'Set 1:1 weeks and quotas, approve virtual 1:1s, and see pledge dashboards and summaries.',
    flag: 'pledgeEd',
    neverPledge: true,
  },
  ...PLEDGE_PERMISSIONS,
  {
    key: 'alumni.edit',
    area: 'alumni',
    label: 'Edit the alumni directory, review alumni updates and see alumni contact details.',
    flag: 'alumniEditor',
  },
  ...POINTS_PERMISSIONS,
];

const fromRush = (p) => ({
  key: p.key,
  area: 'rush',
  label: p.label,
  neverPledge: true,
  roles: p.default ? [p.default] : [],
  grantable: !p.default && !p.season,
  ...(p.default && { note: 'Every brother has this.' }),
  ...(p.season && { note: "Comes from the season's bid committee." }),
});

const PERMISSIONS = [
  ...RUSH_PERMISSIONS.map(fromRush),
  ...CHAPTER.map((p) => ({ roles: [], grantable: true, neverPledge: false, ...p })),
];

const BY_KEY = new Map(PERMISSIONS.map((p) => [p.key, p]));

const isGrantable = (key) => Boolean(BY_KEY.get(key)?.grantable);

const SUGGESTED_GROUPS = [
  {
    name: 'Rush directorship',
    description: 'Runs rush: season setup, PIS and rushee contact details.',
    permissions: ['rush.manage', 'rush.pis.manage', 'rush.pii'],
  },
  {
    name: 'VPO',
    description: 'Opens and closes bid votes.',
    permissions: ['rush.vote.run'],
  },
];

module.exports = { AREAS, FLAGS, PERMISSIONS, BY_KEY, isGrantable, SUGGESTED_GROUPS };
