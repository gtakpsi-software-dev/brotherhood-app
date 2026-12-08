const { pisEditable } = require('./season');

const PROFILE_FIELDS = ['firstName', 'lastName', 'pronouns', 'phone', 'housing', 'major', 'classYear', 'exposure'];

const registrationView = (registration, season) => {
  if (!registration) return null;
  const { photo, pis, pisAssigned: assigned } = registration;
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
    checkinToken: registration.checkinToken,
    createdAt: registration.createdAt,
    updatedAt: registration.updatedAt,
  };
};

const list = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string') : []);

const nightView = (night) => ({
  id: night.id,
  name: night.name,
  startsAt: night.startsAt,
  endsAt: night.endsAt,
  location: night.location,
  details: night.details,
});

const seasonView = (season) => {
  if (!season) return null;
  const form = season.form || {};
  const pis = season.pis || {};
  return {
    name: season.name,
    status: season.status,
    timezone: season.timezone,
    registrationOpensAt: season.registrationOpensAt,
    registrationClosesAt: season.registrationClosesAt,
    nights: Array.isArray(season.nights) ? season.nights.map(nightView) : [],
    form: {
      majors: list(form.majors),
      classYears: list(form.classYears),
      pronouns: list(form.pronouns),
      exposure: list(form.exposure),
    },
    pis: {
      intro: pis.intro,
      locationText: pis.locationText,
      rescheduleCutoffHours: pis.rescheduleCutoffHours,
      flexWindowMinutes: pis.flexWindowMinutes,
      availabilityClosesAt: pis.availabilityClosesAt ?? null,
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
