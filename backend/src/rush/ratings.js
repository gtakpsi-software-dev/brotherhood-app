const round1 = (n) => Math.round(n * 10) / 10;

const mean = (values) => (values.length ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null);

const scored = (comment, key) => {
  const value = comment.ratings?.[key];
  return typeof value === 'number' ? value : null;
};

const averages = (rubric, comments) =>
  Object.fromEntries(rubric.categories.map(({ key }) => [key, mean(comments.map((c) => scored(c, key)).filter((v) => v !== null))]));

const scoreSummary = (rubric, comments) => {
  const byCategory = averages(rubric, comments);
  const values = comments.flatMap((c) => rubric.categories.map(({ key }) => scored(c, key)).filter((v) => v !== null));
  const raters = new Set(comments.filter((c) => rubric.categories.some(({ key }) => scored(c, key) !== null)).map((c) => String(c.authorId)));
  return {
    min: rubric.min,
    max: rubric.max,
    categories: rubric.categories.map(({ key, label }) => ({ key, label, average: byCategory[key] })),
    overall: mean(values),
    comments: comments.length,
    raters: raters.size,
  };
};

module.exports = { averages, scoreSummary };
