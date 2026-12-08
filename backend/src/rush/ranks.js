const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
const BASE = DIGITS.length;

const digit = (value, index) => (index < value.length ? DIGITS.indexOf(value[index]) : 0);

const rankBetween = (before, after) => {
  const low = before || '';
  let high = after && after > low ? after : null;
  let out = '';
  for (let i = 0; ; i += 1) {
    const a = digit(low, i);
    const b = high === null ? BASE : digit(high, i);
    if (a === b) {
      out += DIGITS[a];
      continue;
    }
    const middle = Math.floor((a + b) / 2);
    if (middle > a) return out + DIGITS[middle];
    out += DIGITS[a];
    high = null;
  }
};

const compareRank = (a, b) => (a.rank === b.rank ? 0 : a.rank < b.rank ? -1 : 1);

module.exports = { rankBetween, compareRank };
