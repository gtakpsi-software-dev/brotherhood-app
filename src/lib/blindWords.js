const GENDERED = /\b(?:s?he|him|hers?|his|(?:him|her)self|gentlem[ae]n|lady|ladies|guys?|girls?|gals?|dudes?|m[ae]n|wom[ae]n|boys?)\b/gi;

const LIMIT = 3;

const namesIn = (text, names) =>
  names
    .flatMap((name) => String(name || "").split(/[\s-]+/))
    .filter((part) => part.length > 1 && new RegExp(`(?<![\\p{L}\\p{N}])${part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(text));

export const blindWords = (text, { names = [], pronouns = true } = {}) => {
  const found = [...namesIn(text, names), ...(pronouns ? (text.replace(/\byou guys\b/gi, "").match(GENDERED) || []).map((w) => w.toLowerCase()) : [])];
  return [...new Set(found)].slice(0, LIMIT);
};

export const quoted = (words) => words.map((w) => `“${w}”`).join(words.length === 2 ? " and " : ", ");
