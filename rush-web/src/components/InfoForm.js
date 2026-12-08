"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { formatPhone, phoneDigits } from "@/lib/season";
import Button from "./ui/Button";
import Notice from "./ui/Notice";
import { FieldError, Input, Label, Select } from "./ui/Field";

const OTHER = "__other";
const DRAFT_KEY = "rush.draft";
const FIELDS = ["firstName", "lastName", "pronouns", "phone", "housing", "major", "classYear", "exposure"];

const readDraft = () => {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT_KEY)) || null;
  } catch {
    return null;
  }
};

const writeDraft = (values) => {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(values));
  } catch {}
};

export const clearDraft = () => {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {}
};

function initialValues(registration, majors) {
  const source = registration || {};
  const major = source.major || "";
  const listed = !major || majors.includes(major);
  return {
    firstName: source.firstName || "",
    lastName: source.lastName || "",
    pronouns: source.pronouns || "",
    phone: formatPhone(source.phone),
    housing: source.housing || "",
    majorChoice: listed ? major : OTHER,
    majorOther: listed ? "" : major,
    classYear: source.classYear || "",
    exposure: source.exposure || "",
  };
}

function validate(values) {
  const errors = {};
  if (!values.firstName.trim()) errors.firstName = "Enter your first name.";
  if (!values.lastName.trim()) errors.lastName = "Enter your last name.";
  if (phoneDigits(values.phone).length !== 10) errors.phone = "Enter a 10-digit phone number.";
  if (!values.housing.trim()) errors.housing = "Tell us where you live.";
  if (!values.majorChoice) errors.majorChoice = "Choose your major.";
  if (values.majorChoice === OTHER && !values.majorOther.trim()) errors.majorOther = "Type your major.";
  if (!values.classYear) errors.classYear = "Choose your class year.";
  if (!values.exposure) errors.exposure = "Let us know how you heard about rush.";
  return errors;
}

const toPayload = (values) => ({
  firstName: values.firstName.trim(),
  lastName: values.lastName.trim(),
  pronouns: values.pronouns,
  phone: phoneDigits(values.phone),
  housing: values.housing.trim(),
  major: values.majorChoice === OTHER ? values.majorOther.trim() : values.majorChoice,
  classYear: values.classYear,
  exposure: values.exposure,
});

export default function InfoForm({ season, email, registration, onSaved, submitLabel = "Continue", onCancel }) {
  const form = season?.form || {};
  const majors = form.majors || [];
  const [values, setValues] = useState(() => initialValues(registration, majors));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const formRef = useRef(null);

  useEffect(() => {
    if (registration) return;
    const draft = readDraft();
    if (draft) setValues((current) => ({ ...current, ...draft }));
  }, [registration]);

  const set = (name) => (event) => {
    const next = { ...values, [name]: event.target.value };
    setValues(next);
    if (errors[name]) setErrors({ ...errors, [name]: undefined });
    if (!registration) writeDraft(next);
  };

  const fieldProps = (name) => ({
    id: name,
    name,
    value: values[name],
    onChange: set(name),
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
  });

  const submit = async (event) => {
    event.preventDefault();
    const found = validate(values);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      formRef.current?.querySelector(`#${first}`)?.focus();
      return;
    }

    const payload = toPayload(values);
    setSaving(true);
    setError("");
    try {
      if (registration) {
        const changes = Object.fromEntries(FIELDS.filter((key) => payload[key] !== (registration[key] ?? "")).map((key) => [key, payload[key]]));
        const result = Object.keys(changes).length ? await api.update(changes) : { registration };
        onSaved(result.registration);
      } else {
        const result = await api.register(payload).catch((err) => (err.status === 409 ? api.update(payload) : Promise.reject(err)));
        clearDraft();
        onSaved(result.registration);
      }
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <Label htmlFor="firstName">First name</Label>
          <Input {...fieldProps("firstName")} autoComplete="given-name" autoCapitalize="words" maxLength={60} placeholder="George" />
          <FieldError id="firstName-error">{errors.firstName}</FieldError>
        </div>
        <div>
          <Label htmlFor="lastName">Last name</Label>
          <Input {...fieldProps("lastName")} autoComplete="family-name" autoCapitalize="words" maxLength={60} placeholder="Burdell" />
          <FieldError id="lastName-error">{errors.lastName}</FieldError>
        </div>
      </div>

      <div>
        <Label htmlFor="email" hint="From your sign-in">
          Email
        </Label>
        <Input id="email" type="email" value={email || ""} readOnly autoComplete="email" />
      </div>

      <div>
        <Label htmlFor="phone">Phone</Label>
        <Input
          {...fieldProps("phone")}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={20}
          placeholder="(404) 555-0123"
          onBlur={() => setValues((current) => ({ ...current, phone: formatPhone(current.phone) }))}
        />
        <FieldError id="phone-error">{errors.phone}</FieldError>
      </div>

      <div>
        <Label htmlFor="housing">Where do you live?</Label>
        <Input {...fieldProps("housing")} autoComplete="off" maxLength={100} placeholder="Glenn 346" />
        <FieldError id="housing-error">{errors.housing}</FieldError>
      </div>

      <div>
        <Label htmlFor="majorChoice">Major</Label>
        <Select {...fieldProps("majorChoice")}>
          <option value="" disabled>
            Choose your major
          </option>
          {majors.map((major) => (
            <option key={major} value={major}>
              {major}
            </option>
          ))}
          <option value={OTHER}>Other</option>
        </Select>
        <FieldError id="majorChoice-error">{errors.majorChoice}</FieldError>
        {values.majorChoice === OTHER && (
          <div className="mt-3">
            <Label htmlFor="majorOther">Your major</Label>
            <Input {...fieldProps("majorOther")} autoComplete="off" maxLength={80} />
            <FieldError id="majorOther-error">{errors.majorOther}</FieldError>
          </div>
        )}
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <Label htmlFor="pronouns" hint="Optional">
            Pronouns
          </Label>
          <Select {...fieldProps("pronouns")}>
            <option value="">Prefer not to say</option>
            {(form.pronouns || []).map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="classYear">Class year</Label>
          <Select {...fieldProps("classYear")}>
            <option value="" disabled>
              Choose one
            </option>
            {(form.classYears || []).map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </Select>
          <FieldError id="classYear-error">{errors.classYear}</FieldError>
        </div>
      </div>

      <div>
        <Label htmlFor="exposure">How did you hear about rush?</Label>
        <Select {...fieldProps("exposure")}>
          <option value="" disabled>
            Choose one
          </option>
          {(form.exposure || []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </Select>
        <FieldError id="exposure-error">{errors.exposure}</FieldError>
      </div>

      <Notice tone="error">{error}</Notice>

      <div className="flex flex-col gap-3 pt-2 sm:flex-row-reverse">
        <Button type="submit" disabled={saving} className="w-full sm:w-auto">
          {saving ? "Saving..." : submitLabel}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel} className="w-full sm:w-auto">
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
