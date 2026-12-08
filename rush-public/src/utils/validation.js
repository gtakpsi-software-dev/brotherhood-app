const { z } = require('zod');
const { HttpError } = require('./http');

const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
const PHONE = /^(?:\+?1[\s.-]?)?\(?([2-9]\d{2})\)?[\s.-]?([2-9]\d{2})[\s.-]?(\d{4})$/;
const OBJECT_ID = /^[a-f0-9]{24}$/i;

const MESSAGES = {
  email: 'Enter a valid email.',
  code: 'Enter the 6-digit code from your email.',
  firstName: 'Enter your first name (up to 60 characters).',
  lastName: 'Enter your last name (up to 60 characters).',
  pronouns: 'Pick pronouns from the list, or leave them blank.',
  phone: 'Enter a 10-digit US phone number.',
  housing: 'Enter where you live (up to 100 characters).',
  major: 'Enter your major (up to 80 characters).',
  classYear: 'Pick your class year from the list.',
  exposure: 'Pick how you heard about us from the list.',
  slotIds: 'Pick up to 100 times from the list.',
  flexWindow: 'Flex window must be yes or no.',
};

const text = (max) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !CONTROL.test(value));

const oneOf = (options) => z.string().refine((value) => Array.isArray(options) && options.includes(value));

const email = z.string().trim().toLowerCase().max(254).regex(EMAIL);

const phone = z
  .string()
  .trim()
  .max(30)
  .regex(PHONE)
  .transform((value) => value.match(PHONE).slice(1).join(''));

const profileShape = (form = {}) => ({
  firstName: text(60),
  lastName: text(60),
  pronouns: z.union([z.literal(''), oneOf(form.pronouns)]),
  phone,
  housing: text(100),
  major: text(80),
  classYear: oneOf(form.classYears),
  exposure: oneOf(form.exposure),
});

const createProfileSchema = (form) => {
  const shape = profileShape(form);
  return z.strictObject({ ...shape, pronouns: shape.pronouns.optional().default('') });
};

const updateProfileSchema = (form) => {
  const shape = profileShape(form);
  const optional = Object.fromEntries(Object.entries(shape).map(([key, schema]) => [key, schema.optional()]));
  return z.strictObject(optional);
};

const codeRequestSchema = z.strictObject({ email });
const verifySchema = z.strictObject({ email, code: z.string().trim().max(12) });
const availabilitySchema = z.strictObject({
  slotIds: z
    .array(z.string().regex(OBJECT_ID))
    .max(100)
    .transform((ids) => [...new Set(ids.map((id) => id.toLowerCase()))]),
  flexWindow: z.boolean(),
});

const messageFor = (issue) => {
  if (issue.code === 'unrecognized_keys') return "That request had a field we don't accept.";
  const field = issue.path[0];
  return MESSAGES[field] || "We couldn't read that request.";
};

const parse = (schema, body) => {
  const result = schema.safeParse(body);
  if (!result.success) throw new HttpError(400, messageFor(result.error.issues[0]));
  return result.data;
};

module.exports = {
  EMAIL,
  codeRequestSchema,
  verifySchema,
  availabilitySchema,
  createProfileSchema,
  updateProfileSchema,
  parse,
};
