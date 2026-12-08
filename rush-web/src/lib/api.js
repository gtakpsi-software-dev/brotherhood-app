const BASE = (process.env.NEXT_PUBLIC_RUSH_API_URL || "").replace(/\/+$/, "");
const TOKEN_KEY = "rush.token";
const TIMEOUT_MS = 20000;

export const OFFLINE_MESSAGE = "We couldn't reach the rush server. Check your connection and try again.";

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.status = status;
    this.offline = status === 0;
  }
}

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {}
}

export function clearToken() {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

const fallbackMessage = (status) => {
  if (status === 401) return "Your session ended. Please sign in again.";
  if (status === 403) return "That isn't allowed right now.";
  if (status === 404) return "We couldn't find that.";
  if (status === 409) return "That changed while you were looking. Please try again.";
  if (status === 413) return "That file is too large.";
  if (status === 429) return "Too many tries. Please wait a few minutes and try again.";
  return "Something went wrong on our end. Please try again.";
};

async function request(path, { method = "GET", body, auth = false, as = "json" } = {}) {
  if (!BASE) throw new ApiError(OFFLINE_MESSAGE);

  const headers = {};
  if (auth) {
    const token = getToken();
    if (!token) {
      redirectToLogin();
      throw new ApiError(fallbackMessage(401), 401);
    }
    headers.Authorization = `Bearer ${token}`;
  }
  if (body && !(body instanceof FormData)) headers["Content-Type"] = "application/json";

  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body instanceof FormData ? body : body && JSON.stringify(body),
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(OFFLINE_MESSAGE);
  }

  if (res.status === 401 && auth) {
    clearToken();
    redirectToLogin();
  }

  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(typeof data?.message === "string" && data.message ? data.message : fallbackMessage(res.status), res.status);
  }

  if (as === "blob") return res.blob();
  const data = await res.json().catch(() => null);
  if (data === null) throw new ApiError(fallbackMessage(500), res.status);
  return data;
}

function redirectToLogin() {
  if (typeof window !== "undefined" && window.location.pathname !== "/login") window.location.replace("/login");
}

export const api = {
  season: () => request("/v1/season"),
  sendCode: (email) => request("/v1/auth/code", { method: "POST", body: { email } }),
  verifyCode: (email, code) => request("/v1/auth/verify", { method: "POST", body: { email, code } }),
  me: () => request("/v1/me", { auth: true }),
  register: (fields) => request("/v1/me", { method: "POST", body: fields, auth: true }),
  update: (fields) => request("/v1/me", { method: "PATCH", body: fields, auth: true }),
  uploadPhoto: (blob) => {
    const form = new FormData();
    form.append("photo", blob, "photo.jpg");
    return request("/v1/me/photo", { method: "PUT", body: form, auth: true });
  },
  photo: () => request("/v1/me/photo", { auth: true, as: "blob" }),
  slots: () => request("/v1/pis/slots", { auth: true }),
  saveAvailability: (slotIds, flexWindow) => request("/v1/me/pis/availability", { method: "PUT", body: { slotIds, flexWindow }, auth: true }),
  withdraw: () => request("/v1/me", { method: "DELETE", auth: true }),
};
