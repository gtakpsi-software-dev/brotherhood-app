export const QUICK_KINDS = [
  { key: "move", label: "Move", hint: "In / Mid / Out" },
  { key: "pisInvite", label: "PIS invite", hint: "Yes / no" },
  { key: "closedInvite", label: "Closed night invite", hint: "Yes / no" },
];

export const kindsFor = (room) => QUICK_KINDS.filter((k) => room?.kinds?.includes(k.key)).map((k) => (k.key === "move" && room.stage === "closed" ? { ...k, hint: "Final cloud" } : k));

const STYLES = {
  yes: "bg-navy text-paper",
  no: "border-2 border-navy bg-paper text-navy",
  IN_CLOUD: "bg-navy text-paper",
  MID_CLOUD: "bg-gold text-navy-deep",
  OUT_CLOUD: "border-2 border-navy bg-paper text-navy",
};

export const quickChoiceStyle = (key) => STYLES[key] || "border border-line bg-mist text-ink";

export const voteHeading = (vote) => (vote.kind === "move" ? "Move to In, Mid or Out?" : `${vote.question}?`);

export const prefillText = (prefilled) => {
  if (!prefilled) return "";
  const stage = prefilled.stage === "pis" ? "PIS invite" : "Closed night invite";
  return `${stage} marked ${prefilled.invited ? "invited" : "not invited"}. Not published.`;
};
