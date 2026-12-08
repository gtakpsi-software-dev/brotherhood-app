export const MAIN_LINKS = [
  { href: "/brothers", label: "Brothers" },
  { href: "/alumni", label: "Alumni" },
  { href: "/pledges", label: "Pledges" },
];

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

const FOCUSED_ROUTES = [/^\/one-on-ones\/new/, /^\/one-on-ones\/[^/]+$/, /^\/alumni-update/, /^\/auth\//, /^\/rush\/(?!admin$|me$|checkin$|bidcom$|sorting$)[^/]+$/];

export const isFocusedRoute = (pathname) => FOCUSED_ROUTES.some((re) => re.test(pathname));

export const isCurrentPath = (pathname, href) =>
  href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
