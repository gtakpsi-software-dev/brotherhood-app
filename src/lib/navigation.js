export const MAIN_LINKS = [
  { href: "/brothers", label: "Brothers" },
  { href: "/alumni", label: "Alumni" },
  { href: "/pledges", label: "Pledges" },
];

export const RUSH_LINK = { href: "/rush", label: "Rush" };

export const mainLinks = (rushLive) => (rushLive ? [RUSH_LINK, ...MAIN_LINKS] : MAIN_LINKS);

const RUSH_ADMIN = ["rush.pis.manage", "rush.pii", "rush.release", "rush.bidcom.manage"];

export const rushSections = (live) =>
  [
    { href: "/rush", label: "Rushees" },
    { href: "/rush/me", label: "My comments" },
    { href: "/rush/pis", label: "PIS" },
    live.can("rush.checkin") && { href: "/rush/checkin", label: "Check-in" },
    live.can("rush.bidcom") && { href: "/rush/bidcom", label: "Bid committee" },
    live.can("rush.sorting.view") && { href: "/rush/sorting", label: "Sorting" },
    { href: "/rush/vote", label: "Vote" },
    live.can("rush.vote.run") && { href: "/rush/vote/run", label: "Run vote" },
    (live.canManage || RUSH_ADMIN.some(live.can)) && { href: "/rush/admin", label: "Admin" },
  ].filter(Boolean);

export const currentSection = (sections, pathname) =>
  sections.filter((s) => isCurrentPath(pathname, s.href)).sort((a, b) => b.href.length - a.href.length)[0] || null;

const CHROMELESS_RUSH = [/^\/rush\/vote\/present/];

export const isChromelessRush = (pathname) => CHROMELESS_RUSH.some((re) => re.test(pathname));

const oneOnOneLinks = ({ isBrother, isPledge }) => {
  if (isBrother) {
    return [
      { href: "/one-on-ones/new", label: "Log a 1:1" },
      { href: "/one-on-ones", label: "My 1:1s" },
    ];
  }
  return isPledge ? [{ href: "/my-one-on-ones", label: "My 1:1s" }] : null;
};

export const accountGroups = ({ isAdmin, isOwner, isBrother, isPledge, canEditAlumni, canPledgeEd, canPledgeProgram, familyTree, rush, points, events, pledgeProgram }) =>
  [
    [{ href: "/profile", label: "Profile" }],
    oneOnOneLinks({ isBrother, isPledge }),
    pledgeProgram && (isPledge || isBrother) && [{ href: isPledge ? "/pledge" : "/pledge-program", label: "Pledge program" }],
    (canPledgeEd || (pledgeProgram && canPledgeProgram)) && [{ href: "/pledge-ed", label: "Pledge ed" }],
    rush && isBrother && [{ href: "/rush", label: "Rush" }],
    (points || events) && [points && { href: "/points", label: "Points" }, events && { href: "/events", label: "Events" }].filter(Boolean),
    isAdmin && [
      { href: "/admin/people", label: "People" },
      ...(familyTree ? [{ href: "/admin/bigs", label: "Bigs" }] : []),
      ...(isOwner ? [{ href: "/admin/features", label: "Features" }, { href: "/admin/permissions", label: "Permissions" }] : []),
    ],
    canEditAlumni && [
      { href: "/alumni/updates", label: "Alumni updates" },
      { href: "/alumni/verify", label: "LinkedIn check" },
    ],
  ].filter(Boolean);

const FOCUSED_ROUTES = [/^\/one-on-ones\/new/, /^\/one-on-ones\/[^/]+$/, /^\/alumni-update/, /^\/auth\//, /^\/rush\/(?!admin$|me$|pis$|checkin$|bidcom$|sorting$)[^/]+$/];

export const appPath = (pathname) => (!pathname || pathname === "/index" ? "/" : pathname);

export const isFocusedRoute = (pathname) => FOCUSED_ROUTES.some((re) => re.test(pathname));

export const isCurrentPath = (pathname, href) =>
  href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
