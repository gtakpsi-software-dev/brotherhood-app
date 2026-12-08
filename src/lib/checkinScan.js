const TOKEN = /^[A-Za-z0-9_-]{22}$/;
const CHECKIN_PATH = /^\/rush\/checkin\/([^/]+)\/?$/;

export const tokenFromScan = (text) => {
  if (typeof text !== "string") return null;
  let url;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const match = CHECKIN_PATH.exec(url.pathname);
  return match && TOKEN.test(match[1]) ? match[1] : null;
};

export const recentFilter = (windowMs) => {
  const seen = new Map();
  return {
    fresh(key, now = Date.now()) {
      for (const [k, at] of seen) if (now - at >= windowMs) seen.delete(k);
      const isNew = !seen.has(key);
      seen.set(key, now);
      return isNew;
    },
    forget(key) {
      seen.delete(key);
    },
  };
};
