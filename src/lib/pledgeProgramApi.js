import api from "./api";

const P = "/pledge-program";
const multipart = { headers: { "Content-Type": "multipart/form-data" } };

const form = (fields, file) => {
  const data = new FormData();
  Object.entries(fields).forEach(([k, v]) => v && data.append(k, v));
  if (file) data.append("file", file);
  return data;
};

const sheet = (id, pledgeId) => `${P}/sessions/${id}/sheets/${pledgeId}`;

export const pledgeProgramAPI = {
  access: () => api.get(`${P}/access`),
  me: () => api.get(`${P}/me`),
  brother: () => api.get(`${P}/brother`),
  overview: () => api.get(`${P}/overview`),
  people: () => api.get(`${P}/people`),

  tasks: (archived) => api.get(`${P}/tasks`, { params: archived ? { archived: 1 } : {} }),
  grid: () => api.get(`${P}/tasks/grid`),
  task: (id) => api.get(`${P}/tasks/${id}`),
  createTask: (body) => api.post(`${P}/tasks`, body),
  updateTask: (id, body) => api.put(`${P}/tasks/${id}`, body),
  archiveTask: (id, archived) => api.post(`${P}/tasks/${id}/archive`, { archived }),
  duplicateTask: (id) => api.post(`${P}/tasks/${id}/duplicate`),
  uploadAttachment: (id, file) => api.put(`${P}/tasks/${id}/attachment`, form({}, file), multipart),
  removeAttachment: (id) => api.delete(`${P}/tasks/${id}/attachment`),
  submit: (id, { link, text, file }) =>
    file ? api.put(`${P}/tasks/${id}/submission`, form({ link, text }, file), multipart) : api.put(`${P}/tasks/${id}/submission`, { ...(link && { link }), ...(text && { text }) }),
  review: (id, decision, comment) => api.post(`${P}/submissions/${id}/review`, { decision, comment }),

  sessions: () => api.get(`${P}/sessions`),
  session: (id) => api.get(`${P}/sessions/${id}`),
  createSession: (body) => api.post(`${P}/sessions`, body),
  updateSession: (id, body) => api.put(`${P}/sessions/${id}`, body),
  deleteSession: (id) => api.delete(`${P}/sessions/${id}`),
  setCurrent: (id, pledgeId) => api.put(`${P}/sessions/${id}/current`, { pledgeId }),
  releaseAll: (id) => api.post(`${P}/sessions/${id}/release`),
  sheet: (id, pledgeId, since) => api.get(sheet(id, pledgeId), { params: since === undefined ? {} : { since } }),
  takeSection: (id, pledgeId, key) => api.post(`${sheet(id, pledgeId)}/lease/${key}`),
  dropSection: (id, pledgeId, key) => api.delete(`${sheet(id, pledgeId)}/lease/${key}`),
  saveSection: (id, pledgeId, key, body) => api.put(`${sheet(id, pledgeId)}/sections/${key}`, body),
  saveSummary: (id, pledgeId, text) => api.put(`${sheet(id, pledgeId)}/summary`, { text }),
  draftSummary: (id, pledgeId) => api.post(`${sheet(id, pledgeId)}/draft`),
  release: (id, pledgeId, released) => api.post(`${sheet(id, pledgeId)}/release`, { released }),

  rounds: () => api.get(`${P}/mock/rounds`),
  round: (id) => api.get(`${P}/mock/rounds/${id}`),
  createRound: (body) => api.post(`${P}/mock/rounds`, body),
  updateRound: (id, body) => api.put(`${P}/mock/rounds/${id}`, body),
  deleteRound: (id) => api.delete(`${P}/mock/rounds/${id}`),
  addPair: (id, body) => api.post(`${P}/mock/rounds/${id}/pairs`, body),
  matchPairs: (id, text) => api.post(`${P}/mock/rounds/${id}/match`, { text }),
  addPairs: (id, pairs) => api.post(`${P}/mock/rounds/${id}/pairs/bulk`, { pairs }),
  releaseRound: (id) => api.post(`${P}/mock/rounds/${id}/release`),
  pair: (id) => api.get(`${P}/mock/pairs/${id}`),
  updatePair: (id, body) => api.put(`${P}/mock/pairs/${id}`, body),
  deletePair: (id) => api.delete(`${P}/mock/pairs/${id}`),
  pairStatus: (id, status) => api.put(`${P}/mock/pairs/${id}/status`, { status }),
  sendFeedback: (id, answers) => api.put(`${P}/mock/pairs/${id}/feedback`, { answers }),
  releasePair: (id, released) => api.post(`${P}/mock/pairs/${id}/release`, { released }),
};
