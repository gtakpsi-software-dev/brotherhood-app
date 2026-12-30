import axios from 'axios';
import { setAdminSession } from './adminSession';

const rawBaseUrl = process.env.NEXT_PUBLIC_BACKEND_URL || '';
const normalizedBaseUrl = (() => {
  if (!rawBaseUrl) return '';
  const trimmed = rawBaseUrl.replace(/\/+$/, '');
  if (trimmed.endsWith('/api')) return trimmed;
  return `${trimmed}/api`;
})();

export const apiUrl = (path) => (path ? `${normalizedBaseUrl || '/api'}${path}` : null);

const api = axios.create({
  baseURL: normalizedBaseUrl,
  headers: {
    'Content-Type': 'application/json',
  },
});

const isBackendRequest = (config) => {
  const base = new URL(config.baseURL || '/', window.location.origin);
  return new URL(config.url, base).origin === base.origin;
};

api.interceptors.request.use(
  (config) => {
    if (typeof window !== 'undefined' && isBackendRequest(config)) {
      const token = localStorage.getItem('token');
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      if (!error.config.url?.startsWith('/auth/')) {
        if (typeof window !== 'undefined') {
          localStorage.removeItem('token');
          setAdminSession(false);
          window.location.href = '/auth/login';
        }
      }
    }
    return Promise.reject(error);
  }
);

export const authAPI = {
  getCurrentUser: () => api.get('/auth/me'),
  login: (email, password) => api.post('/auth/login', { email, password }),
  logout: (token) => api.post('/auth/logout', {}, { headers: { Authorization: `Bearer ${token}` } }),
  startSignup: (email) => api.post('/auth/register/start', { email }),
  finishSignup: (details) => api.post('/auth/register/finish', details),
  startReset: (email) => api.post('/auth/password/start', { email }),
  finishReset: (details) => api.post('/auth/password/finish', details),
};

const pdfForm = (file) => {
  const formData = new FormData();
  formData.append('file', file);
  return formData;
};

const multipart = { headers: { 'Content-Type': 'multipart/form-data' } };

export const usersAPI = {
  list: () => api.get('/users'),
  add: (person) => api.post('/users', person),
  importRoster: (text, role, dryRun) => api.post('/users/import', { text, role, dryRun }),
  update: (ids, changes) => api.patch('/users', { ids, ...changes }),
  uploadResume: (id, file) => api.post(`/users/${id}/resume`, pdfForm(file), multipart),
  deleteResume: (id) => api.delete(`/users/${id}/resume`),
  removePhoto: (id) => api.delete(`/users/${id}/photo`),
  crossoverPreview: () => api.get('/users/crossover'),
  crossOver: (ids) => api.post('/users/crossover', { ids }),
  graduatePreview: () => api.get('/users/graduate'),
  graduate: (ids, emailLinks, advanceStanding) => api.post('/users/graduate', { ids, emailLinks, advanceStanding }),
  importDirectory: (text, dryRun, restore = []) => api.post('/users/directory/import', { text, dryRun, restore }),
  directory: (id) => api.get(`/users/${id}/directory`),
  updateDirectory: (id, values, unlock) => api.patch(`/users/${id}/directory`, { values, unlock }),
  semesterCheck: () => api.get('/users/semester-check'),
  corrections: (view) => api.get('/users/corrections', { params: { view } }),
  approveCorrection: (id, value, clear = false) => api.post(`/users/corrections/${id}/approve`, { value, clear }),
  rejectCorrection: (id, reason) => api.post(`/users/corrections/${id}/reject`, { reason }),
  markCorrectionCopied: (id) => api.post(`/users/corrections/${id}/copied`),
};

export const membersAPI = {
  get: (id) => api.get(`/members/${id}`),
};

export const resumeAPI = {
  search: (params, config) => api.get('/resumes/search', { params, ...config }),
  getById: (id) => api.get(`/resumes/${id}`),
  update: (id, resumeData) => api.put(`/resumes/${id}`, resumeData),
  delete: (id) => api.delete(`/resumes/${id}`),
  setOwner: (id, userId) => api.put(`/resumes/${id}/owner`, { userId }),
};

export const profileAPI = {
  get: () => api.get('/profile'),
  update: (details) => api.put('/profile', details),
  uploadResume: (file) => api.post('/profile/resume', pdfForm(file), multipart),
  deleteResume: () => api.delete('/profile/resume'),
  uploadPhoto: (blob) => {
    const formData = new FormData();
    formData.append('photo', blob, 'photo.jpg');
    return api.put('/profile/photo', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  removePhoto: () => api.delete('/profile/photo'),
  setOneOnOnes: (open) => api.put('/profile/one-on-ones', { open }),
  corrections: () => api.get('/profile/corrections'),
  reportCorrection: (correction) => api.post('/profile/corrections', correction),
};

export const alumniAPI = {
  list: (params, config) => api.get('/alumni', { params, ...config }),
  get: (id) => api.get(`/alumni/${id}`),
  create: (alum) => api.post('/alumni', alum),
  update: (id, alum) => api.put(`/alumni/${id}`, alum),
  archive: (id) => api.post(`/alumni/${id}/archive`),
  restore: (id) => api.post(`/alumni/${id}/restore`),
  history: (id) => api.get(`/alumni/${id}/history`),
  exportCsv: () => api.get('/alumni/export', { responseType: 'blob' }),
  links: () => api.get('/alumni/links'),
  createLink: (label, days) => api.post('/alumni/links', { label, days }),
  revokeLink: (id) => api.post(`/alumni/links/${id}/revoke`),
  rejectLinkPending: (id) => api.post(`/alumni/links/${id}/reject-pending`),
  rounds: () => api.get('/alumni/rounds'),
  createRound: (label, days) => api.post('/alumni/rounds', { label, days }),
  closeRound: (id) => api.post(`/alumni/rounds/${id}/close`),
  submissions: (status) => api.get('/alumni/submissions', { params: { status } }),
  approve: (id, alumId, fields) => api.post(`/alumni/submissions/${id}/approve`, { alumId, fields }),
  reject: (id) => api.post(`/alumni/submissions/${id}/reject`),
  verifyQueue: (scope) => api.get('/alumni/verify', { params: { scope } }),
  claimToVerify: (count) => api.post('/alumni/verify/claim', { count }),
  releaseVerify: (ids) => api.post('/alumni/verify/release', ids ? { ids } : {}),
  verify: (id, updatedAt, changes) => api.post(`/alumni/${id}/verify`, { updatedAt, changes }),
};

export const publicAPI = {
  stats: () => api.get('/public/stats'),
  checkLink: (token) => api.post('/public/alumni-update/check', { token }),
  submitUpdate: (token, update) => api.post('/public/alumni-update', { ...update, token }),
};

export const bigsAPI = {
  candidates: (q) => api.get('/bigs/candidates', { params: { q } }),
  mine: () => api.get('/bigs/me'),
  setMine: (body) => api.put('/bigs/me', body),
  confirm: (id) => api.post(`/bigs/requests/${id}/confirm`),
  decline: (id) => api.post(`/bigs/requests/${id}/decline`),
  queue: () => api.get('/bigs/queue'),
  approveLineage: (id, displayMode) => api.post(`/bigs/queue/lineage/${id}/approve`, { displayMode }),
  rejectLineage: (id) => api.post(`/bigs/queue/lineage/${id}/reject`),
  confirmUser: (id) => api.post(`/bigs/queue/users/${id}/confirm`),
  rejectUser: (id) => api.post(`/bigs/queue/users/${id}/reject`),
  setForUser: (id, body) => api.put(`/bigs/users/${id}`, body),
  setForAlum: (id, body) => api.put(`/bigs/alumni/${id}`, body),
  addLineage: (body) => api.post('/bigs/lineage', body),
  updateLineage: (id, body) => api.patch(`/bigs/lineage/${id}`, body),
  setLocked: (locked) => api.put('/bigs/settings', { locked }),
  pledges: () => api.get('/bigs/pledges'),
  assignPledges: (assignments) => api.put('/bigs/pledges', { assignments }),
};

export const lineageAPI = {
  tree: () => api.get('/lineage/tree'),
  person: (kind, id) => api.get(`/lineage/person/${kind}/${id}`),
  alum: (id) => api.get(`/lineage/alumni/${id}`),
};

export const featuresAPI = {
  get: () => api.get('/features'),
  set: (key, audience) => api.patch(`/features/${key}`, { audience }),
};

export const permissionsAPI = {
  me: () => api.get('/permissions/me'),
  registry: () => api.get('/permissions/registry'),
  groups: () => api.get('/permissions/groups'),
  createGroup: (group) => api.post('/permissions/groups', group),
  createSuggested: () => api.post('/permissions/groups/suggested'),
  updateGroup: (id, group) => api.put(`/permissions/groups/${id}`, group),
  deleteGroup: (id) => api.delete(`/permissions/groups/${id}`),
  setRole: (id, role) => api.put(`/permissions/users/${id}/role`, { role }),
  preview: (userId) => api.get(`/permissions/preview/${userId}`),
  audit: (before) => api.get('/permissions/audit', { params: before ? { before } : {} }),
};

export const dashboardAPI = {
  home: () => api.get('/dashboard'),
};

export const starAPI = {
  list: (kind) => api.get('/stars', { params: { kind } }),
  add: (kind, id) => api.put(`/stars/${kind}/${id}`),
  remove: (kind, id) => api.delete(`/stars/${kind}/${id}`),
};

export const feedbackAPI = {
  pledges: () => api.get('/feedback/pledges'),
  currentWeek: () => api.get('/feedback/week'),
  create: (oneOnOne) => api.post('/feedback', oneOnOne),
  mine: () => api.get('/feedback/mine'),
  update: (id, oneOnOne) => api.put(`/feedback/${id}`, oneOnOne),
  remove: (id) => api.delete(`/feedback/${id}`),
  me: () => api.get('/feedback/me'),
  met: () => api.get('/feedback/met'),
  terms: () => api.get('/feedback/terms'),
  createTerm: (term) => api.post('/feedback/terms', term),
  updateTerm: (id, term) => api.put(`/feedback/terms/${id}`, term),
  activateTerm: (id) => api.post(`/feedback/terms/${id}/activate`),
  weeks: () => api.get('/feedback/weeks'),
  createWeek: (body) => api.post('/feedback/weeks', body),
  updateWeek: (id, week) => api.put(`/feedback/weeks/${id}`, week),
  removeWeek: (id) => api.delete(`/feedback/weeks/${id}`),
  adjust: (weekId, pledgeId, quota, note) => api.put('/feedback/adjustments', { weekId, pledgeId, quota, note }),
  dashboard: () => api.get('/feedback/dashboard'),
  pledge: (id) => api.get(`/feedback/pledges/${id}`),
  virtual: () => api.get('/feedback/virtual'),
  decideVirtual: (id, approve) => api.post(`/feedback/virtual/${id}`, { approve }),
  alumni: () => api.get('/feedback/alumni'),
  logAlumni: (entry) => api.post('/feedback/alumni', entry),
  removeAlumni: (id) => api.delete(`/feedback/alumni/${id}`),
  runSummaries: (weekId) => api.post('/feedback/summaries/run', weekId ? { weekId } : {}),
};

export const rushAPI = {
  access: () => api.get('/rush/me'),
  seasons: () => api.get('/rush/seasons'),
  createSeason: (body) => api.post('/rush/seasons', body),
  season: (id) => api.get(`/rush/seasons/${id}`),
  updateSeason: (id, body) => api.put(`/rush/seasons/${id}`, body),
  removeSeason: (id) => api.delete(`/rush/seasons/${id}`),
  publish: (id) => api.post(`/rush/seasons/${id}/publish`),
  unpublish: (id) => api.post(`/rush/seasons/${id}/unpublish`),
  closePreview: (id) => api.get(`/rush/seasons/${id}/close`),
  convertBids: (id, body) => api.post(`/rush/seasons/${id}/close/convert`, body),
  matchBidEmails: (id, text) => api.post(`/rush/seasons/${id}/close/match`, { text }),
  purgeSeason: (id, body) => api.post(`/rush/seasons/${id}/close/purge`, body),
  slots: (id) => api.get(`/rush/seasons/${id}/slots`),
  generateSlots: (id, body) => api.post(`/rush/seasons/${id}/slots/generate`, body),
  updateSlot: (slotId, changes) => api.patch(`/rush/slots/${slotId}`, changes),
  removeSlot: (slotId) => api.delete(`/rush/slots/${slotId}`),
  pisAvailability: () => api.get('/rush/pis/availability'),
  savePisAvailability: (slotIds) => api.put('/rush/pis/availability', { slotIds }),
  pisMine: () => api.get('/rush/pis/mine'),
  pisInterview: (id, since) => api.get(`/rush/pis/interviews/${id}`, { params: since === undefined ? {} : { since } }),
  pisTakeLease: (id, key) => api.post(`/rush/pis/interviews/${id}/lease/${key}`),
  pisDropLease: (id, key) => api.delete(`/rush/pis/interviews/${id}/lease/${key}`),
  pisSaveAnswer: (id, key, body) => api.put(`/rush/pis/interviews/${id}/answers/${key}`, body),
  pisSaveVerdict: (id, answers) => api.put(`/rush/pis/interviews/${id}/verdict`, { answers }),
  pisStatus: (id, status) => api.put(`/rush/pis/interviews/${id}/status`, { status }),
  pisSettings: (seasonId) => api.get(`/rush/pis/seasons/${seasonId}/settings`),
  savePisSettings: (seasonId, body) => api.put(`/rush/pis/seasons/${seasonId}/settings`, body),
  pisBoard: () => api.get('/rush/pis/board'),
  buildPisSchedule: () => api.post('/rush/pis/schedule/build'),
  publishPisSchedule: () => api.post('/rush/pis/schedule/publish'),
  placePisRushee: (rusheeId, slotId) => api.post('/rush/pis/interviews', { rusheeId, slotId }),
  updatePisInterview: (id, body) => api.patch(`/rush/pis/interviews/${id}`, body),
  removePisInterview: (id) => api.delete(`/rush/pis/interviews/${id}`),
  reopenPisRushee: (rusheeId) => api.post(`/rush/pis/rushees/${rusheeId}/reopen`),
  pisEligibility: () => api.get('/rush/pis/eligibility'),
  registrations: (id) => api.get(`/rush/seasons/${id}/registrations`),
  photo: (registrationId) => api.get(`/rush/registrations/${registrationId}/photo`, { responseType: 'blob' }),
  live: () => api.get('/rush/live'),
  rushees: () => api.get('/rush/rushees'),
  rushee: (id) => api.get(`/rush/rushees/${id}`),
  rusheePhoto: (id) => api.get(`/rush/rushees/${id}/photo`, { responseType: 'blob' }),
  myComments: () => api.get('/rush/me/comments'),
  comment: (rusheeId, body) => api.post(`/rush/rushees/${rusheeId}/comments`, body),
  updateComment: (id, body) => api.patch(`/rush/comments/${id}`, body),
  checkinToken: (token) => api.get(`/rush/checkin/token/${encodeURIComponent(token)}`),
  checkinSearch: (q, config) => api.get('/rush/checkin/search', { params: { q }, ...config }),
  checkinTonight: () => api.get('/rush/checkin/tonight'),
  checkIn: (body) => api.post('/rush/checkin', body),
  myFlags: () => api.get('/rush/me/flags'),
  updateBidCommittee: (id, members) => api.put(`/rush/seasons/${id}/bid-committee`, { members }),
  updateReleases: (id, body) => api.put(`/rush/seasons/${id}/releases`, body),
  releaseNight: (id, nightId) => api.post(`/rush/seasons/${id}/nights/${nightId}/release`),
  unreleaseNight: (id, nightId) => api.post(`/rush/seasons/${id}/nights/${nightId}/unrelease`),
  bidcomRushees: (names) => api.get('/rush/bidcom/rushees', { params: names ? { names: 1 } : {} }),
  bidcomRushee: (code, names) => api.get(`/rush/bidcom/rushees/${encodeURIComponent(code)}`, { params: names ? { names: 1 } : {} }),
  bidcomPhoto: (code, names) => api.get(`/rush/bidcom/rushees/${encodeURIComponent(code)}/photo`, { responseType: 'blob', params: names ? { names: 1 } : {} }),
  flagComment: (id, body) => api.post(`/rush/bidcom/comments/${id}/flag`, body),
  dismissFlag: (id) => api.patch(`/rush/bidcom/flags/${id}`, { status: 'dismissed' }),
  review: (code, since) => api.get(`/rush/bidcom/reviews/${encodeURIComponent(code)}`, { params: since === undefined ? {} : { since } }),
  takeLease: (code, section) => api.post(`/rush/bidcom/reviews/${encodeURIComponent(code)}/lease/${section}`),
  dropLease: (code, section) => api.delete(`/rush/bidcom/reviews/${encodeURIComponent(code)}/lease/${section}`),
  saveSection: (code, section, body) => api.put(`/rush/bidcom/reviews/${encodeURIComponent(code)}/sections/${section}`, body),
  bidcomRoom: (since) => api.get('/rush/bidcom/room', { params: since === undefined ? {} : { since } }),
  bidcomNights: () => api.get('/rush/bidcom/nights'),
  saveBidcomNight: (date, body) => api.put(`/rush/bidcom/nights/${date}`, body),
  removeBidcomNight: (date) => api.delete(`/rush/bidcom/nights/${date}`),
  markDiscussed: (code, group) => api.post(`/rush/bidcom/rushees/${encodeURIComponent(code)}/discussed`, group ? { group } : {}),
  undoDiscussed: (code) => api.delete(`/rush/bidcom/rushees/${encodeURIComponent(code)}/discussed`),
  startQuickVote: (body) => api.post('/rush/bidcom/votes', body),
  castQuickVote: (id, choice) => api.post(`/rush/bidcom/votes/${id}/cast`, { choice }),
  endQuickVote: (id) => api.post(`/rush/bidcom/votes/${id}/end`),
  saveBidcomCriteria: (seasonId, criteria) => api.put(`/rush/seasons/${seasonId}/bidcom-criteria`, { criteria }),
  invites: (names) => api.get('/rush/bidcom/invites', { params: names ? { names: 1 } : {} }),
  markInvite: (stage, code, body) => api.put(`/rush/bidcom/invites/${stage}/${encodeURIComponent(code)}`, body),
  fillInvites: (stage, names) => api.post(`/rush/bidcom/invites/${stage}/fill`, {}, { params: names ? { names: 1 } : {} }),
  publishInvites: (stage, names) => api.post(`/rush/bidcom/invites/${stage}/publish`, {}, { params: names ? { names: 1 } : {} }),
  inviteEmails: (stage) => api.get(`/rush/bidcom/invites/${stage}/emails`),
  board: (since, names) => api.get('/rush/sorting', { params: { ...(since === undefined ? {} : { since }), ...(names ? { names: 1 } : {}) } }),
  moveCard: (code, body) => api.patch(`/rush/sorting/${encodeURIComponent(code)}`, body),
  voteState: (since) => api.get('/rush/vote/state', { params: since === undefined ? {} : { since } }),
  castVote: (ballotId, choice) => api.post('/rush/vote', { ballotId, choice }),
  voteQueue: () => api.get('/rush/vote/queue'),
  voteFloor: (rusheeId) => api.post('/rush/vote/floor', { rusheeId }),
  voteMid: (rusheeId) => api.post('/rush/vote/mid', { rusheeId }),
  callMid: (rusheeId) => api.post('/rush/vote/mid-call', { rusheeId }),
  dismissMid: () => api.post('/rush/vote/mid-call/dismiss'),
  voteSkip: () => api.post('/rush/vote/skip'),
  voteUndo: (rusheeId) => api.post('/rush/vote/undo', { rusheeId }),
  startBallot: (body) => api.post('/rush/vote/ballots', body),
  openBallot: (id) => api.post(`/rush/vote/ballots/${id}/open`),
  closeBallot: (id) => api.post(`/rush/vote/ballots/${id}/close`),
  voteTimer: (id, body) => api.post(`/rush/vote/ballots/${id}/timer`, body),
  voteHeadcount: (headcount) => api.put('/rush/vote/headcount', { headcount }),
  votePresent: () => api.get('/rush/vote/present'),
  voteFloorNotes: (since) => api.get('/rush/vote/floor-notes', { params: since ? { since } : {} }),
  voteReveal: () => api.get('/rush/vote/reveal'),
  startReveal: () => api.post('/rush/vote/reveal/start'),
  revealCursor: (body) => api.post('/rush/vote/reveal/cursor', body),
  finalizeVote: () => api.post('/rush/vote/finalize'),
};

export const experienceAPI = {
  create: (data) => api.post('/experiences', data),
  getMyExperiences: () => api.get('/experiences'),
  getAllExperiences: () => api.get('/experiences/all'),
  update: (id, data) => api.put(`/experiences/${id}`, data),
  delete: (id) => api.delete(`/experiences/${id}`),
  toggleBookmark: (id) => api.post(`/experiences/${id}/bookmark`),
};

export const pointsAPI = {
  me: (semester) => api.get('/points/me', { params: semester ? { semester } : {} }),
  table: (semester) => api.get('/points/table', { params: semester ? { semester } : {} }),
  semesters: () => api.get('/points/semesters'),
  createSemester: (body) => api.post('/points/semesters', body),
  updateSemester: (id, body) => api.put(`/points/semesters/${id}`, body),
  seed: (id) => api.post(`/points/semesters/${id}/seed`),
  categories: (id) => api.get(`/points/semesters/${id}/categories`),
  saveCategories: (id, categories) => api.put(`/points/semesters/${id}/categories`, { categories }),
  member: (id, userId, category) => api.get(`/points/semesters/${id}/members/${userId}`, { params: category ? { category } : {} }),
  recent: (id) => api.get(`/points/semesters/${id}/entries`),
  match: (id, text) => api.post(`/points/semesters/${id}/match`, { text }),
  exportCsv: (id) => api.get(`/points/semesters/${id}/export`, { responseType: 'blob' }),
  add: (body) => api.post('/points/entries', body),
  setTotal: (body) => api.post('/points/entries/total', body),
  voidEntry: (id, reason) => api.post(`/points/entries/${id}/void`, { reason }),
};

export const eventsAPI = {
  list: (semester) => api.get('/events', { params: semester ? { semester } : {} }),
  get: (id) => api.get(`/events/${id}`),
  create: (body) => api.post('/events', body),
  update: (id, body) => api.put(`/events/${id}`, body),
  remove: (id) => api.delete(`/events/${id}`),
  people: () => api.get('/events/people'),
  roster: (id) => api.get(`/events/${id}/roster`),
  mark: (id, userId, late) => api.put(`/events/${id}/attendance/${userId}`, { late }),
  unmark: (id, userId) => api.delete(`/events/${id}/attendance/${userId}`),
  screen: (id) => api.get(`/events/${id}/screen`),
  pass: (e, t) => api.post('/events/checkin/pass', { e, t }),
  checkIn: (id, pass) => api.post(`/events/${id}/checkin`, { pass }),
};

export default api;
