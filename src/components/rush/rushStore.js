import { rushAPI } from "@/lib/api";

let roster = null;

export const cachedRoster = (seasonId) => (roster?.seasonId === seasonId ? roster.rows : null);

export const loadRoster = async (seasonId) => {
  const { data } = await rushAPI.rushees();
  roster = { seasonId, rows: data.data };
  return roster.rows;
};

export const markCommented = (seasonId, rusheeId, nightId, commented) => {
  if (roster?.seasonId !== seasonId) return;
  roster = {
    seasonId,
    rows: roster.rows.map((row) => {
      if (row.id !== rusheeId) return row;
      const others = row.myCommentNights.filter((id) => id !== nightId);
      return { ...row, myCommentNights: commented ? [...others, nightId] : others };
    }),
  };
};
