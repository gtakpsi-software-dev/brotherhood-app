export const thresholdText = ({ num, den, strict }) => {
  if (strict && num * 2 === den) return "more than half of votes cast";
  return `${strict ? "more than " : ""}${num}/${den} of votes cast`;
};

export const clock = (ms) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

export const timerLeft = (timer, now) =>
  timer.runningSince ? Math.max(0, timer.remainingMs - (now - new Date(timer.runningSince).getTime())) : timer.remainingMs;

export const hasHeadcount = (headcount) => Number.isInteger(headcount) && headcount > 0;

export const votesLabel = (votesIn, headcount) => (hasHeadcount(headcount) ? `of ${headcount} voted` : `${votesIn === 1 ? "vote" : "votes"} in`);

export const everyoneVoted = (votesIn, headcount) => hasHeadcount(headcount) && votesIn >= headcount;

export const choiceLabel = (ballot, key) => ballot?.choices.find((c) => c.key === key)?.label || "";

export const COLUMN_LABEL = { IN_CLOUD: "In cloud", MID_CLOUD: "Mid cloud", OUT_CLOUD: "Out cloud", VOTED_ON: "Voted on" };

export const factsLine = (rushee) => [rushee.major, rushee.classYear && `${rushee.classYear} year`].filter(Boolean).join(" · ");
