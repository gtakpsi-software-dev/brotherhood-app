import { votesLabel } from "./voteText";

export const fullName = (rushee) => `${rushee.firstName} ${rushee.lastName}`;

export const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export const pledgeClassTitle = (name) => `${name} pledge class`;

export const progressText = (reveal) => `${reveal.step + 1} of ${reveal.total}`;

export const inCloudSettled = (inCloud) => inCloud.status === "closed" || (inCloud.status === "none" && !inCloud.rushees.length);

export const inCloudState = (status, ballot, headcount) => {
  if (status === "discussion") return "Discussion";
  if (status === "open") {
    const votesIn = ballot?.votesIn ?? 0;
    return `Voting open · ${votesIn} ${votesLabel(votesIn, headcount)}`;
  }
  if (status === "closed") return "Vote closed";
  return "Waiting for the motion";
};

export const inCloudResult = (passed) => (passed ? "Placed in the pledge class" : "Not placed");

export const bidResult = (passed) => (passed ? "Bid extended" : "No bid");
