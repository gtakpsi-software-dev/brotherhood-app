export const INVITE_STAGES = [
  { key: "pis", label: "PIS invite", short: "PIS", question: "Why invite or not invite to PIS?" },
  { key: "closedNight", label: "Closed night invite", short: "Closed", question: "Why invite or not invite to closed night?" },
];

export const stageOf = (key) => INVITE_STAGES.find((s) => s.key === key) || INVITE_STAGES[0];

export const inviteStatus = (mark) => {
  if (mark.invited && mark.published && !mark.pending) return { label: "Invited", className: "border-success/30 bg-success/10 text-success" };
  if (mark.invited && mark.published) return { label: "Invited · update not published", className: "border-gold/50 bg-gold-soft text-gold-deep" };
  if (mark.invited) return { label: "Invited · not published", className: "border-gold/50 bg-gold-soft text-gold-deep" };
  if (mark.published) return { label: "Removed · not published", className: "border-danger/30 bg-danger/10 text-danger" };
  if (mark.marked === false) return { label: "Undecided", className: "border-line bg-paper text-muted" };
  return { label: "Not invited", className: "border-line bg-mist text-muted" };
};
