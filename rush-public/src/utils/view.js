const { invitedToPis, pisEditable } = require('./season');

const PROFILE_FIELDS = ['firstName', 'lastName', 'pronouns', 'phone', 'housing', 'major', 'classYear', 'exposure'];

const pisSettingsView = (season) => {
  const pis = season?.pis || {};
  return {
    intro: pis.intro ?? '',
    locationText: pis.locationText ?? '',
    rescheduleCutoffHours: pis.rescheduleCutoffHours ?? 0,
    flexWindowMinutes: pis.flexWindowMinutes ?? 0,
    availabilityClosesAt: pis.availabilityClosesAt ?? null,
  };
};

const invitesView = (invites, season) => {
  const out = {};
  if (invites?.pis) out.pis = { publishedAt: invites.pis.publishedAt, ...pisSettingsView(season) };
  if (invites?.closedNight) {
    const night = invites.closedNight;
    out.closedNight = {
      publishedAt: night.publishedAt,
      name: night.name ?? '',
      startsAt: night.startsAt ?? null,
      endsAt: night.endsAt ?? null,
      location: night.location ?? '',
      details: night.details ?? '',
    };
  }
  return Object.keys(out).length ? out : null;
};

const registrationView = (registration, season) => {
  if (!registration) return null;
  const { photo } = registration;
  const invited = invitedToPis(registration);
  const pis = invited ? registration.pis : null;
  const assigned = invited ? registration.pisAssigned : null;
  const invites = invitesView(registration.invites, season);
  return {
    email: registration.email,
    ...Object.fromEntries(PROFILE_FIELDS.map((field) => [field, registration[field] ?? ''])),
    photo: photo ? { contentType: photo.contentType, updatedAt: photo.updatedAt } : null,
    hasPhoto: Boolean(photo?.fileId),
    pis: pis
      ? {
          availability: Array.isArray(pis.availability) ? pis.availability.map(String) : [],
          flexWindow: Boolean(pis.flexWindow),
          updatedAt: pis.updatedAt ?? null,
        }
      : null,
    pisAssigned: assigned
      ? {
          startsAt: assigned.startsAt,
          endsAt: assigned.endsAt,
          locationText: assigned.locationText ?? '',
          publishedAt: assigned.publishedAt,
        }
      : null,
    pisEditable: pisEditable(season, registration),
    ...(invites && { invites }),
    checkinToken: registration.checkinToken,
    createdAt: registration.createdAt,
    updatedAt: registration.updatedAt,
  };
};

const list = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string') : []);

const CLOSED_NAME = /\bclosed\b/i;

const publicKind = (night) => {
  if (night?.kind === 'open' || night?.kind === 'event') return night.kind;
  if (night?.kind || CLOSED_NAME.test(night?.name || '')) return null;
  return 'open';
};

const nightView = (night) => ({
  id: night.id,
  kind: publicKind(night),
  name: night.name,
  startsAt: night.startsAt,
  endsAt: night.endsAt,
  location: night.location,
  details: night.details,
});

const seasonView = (season) => {
  if (!season) return null;
  const form = season.form || {};
  return {
    name: season.name,
    status: season.status,
    timezone: season.timezone,
    registrationOpensAt: season.registrationOpensAt,
    registrationClosesAt: season.registrationClosesAt,
    nights: Array.isArray(season.nights) ? season.nights.filter(publicKind).map(nightView) : [],
    form: {
      majors: list(form.majors),
      classYears: list(form.classYears),
      pronouns: list(form.pronouns),
      exposure: list(form.exposure),
    },
    contactEmail: season.contactEmail,
    version: season.version,
    publishedAt: season.publishedAt,
  };
};

const slotView = (slot, minStart) => ({
  id: String(slot._id),
  startsAt: slot.startsAt,
  endsAt: slot.endsAt,
  available: !slot.closed && new Date(slot.startsAt) > minStart,
  fallback: Boolean(slot.fallback),
});

module.exports = { PROFILE_FIELDS, registrationView, seasonView, slotView };
