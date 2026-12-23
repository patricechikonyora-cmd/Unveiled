// Dependency-free input validation shared by web, mobile, admin and the API.
// The server always re-validates; client-side use is for convenience only.

import { breaksConduct, CONDUCT_MESSAGE } from './conduct.ts';
import { isAdult, RELATIONSHIP_INTENTS, type RelationshipIntent, type Result } from '../../domain/src/index.ts';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateEmail(raw: unknown): Result<string> {
  if (typeof raw !== 'string') return { ok: false, errors: ['email is required'] };
  const email = normalizeEmail(raw);
  if (email.length > 254 || !EMAIL_RE.test(email)) return { ok: false, errors: ['email is not valid'] };
  return { ok: true, value: email };
}

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

export function validatePassword(raw: unknown): Result<string> {
  if (typeof raw !== 'string') return { ok: false, errors: ['password is required'] };
  const length = [...raw].length; // count code points, not UTF-16 units
  if (length < PASSWORD_MIN) return { ok: false, errors: [`password must be at least ${PASSWORD_MIN} characters`] };
  if (length > PASSWORD_MAX) return { ok: false, errors: [`password must be at most ${PASSWORD_MAX} characters`] };
  return { ok: true, value: raw };
}

export function isValidIsoDate(raw: string): boolean {
  if (!ISO_DATE_RE.test(raw)) return false;
  const [y, m, d] = raw.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function validateDateOfBirth(raw: unknown, today: Date = new Date()): Result<string> {
  if (typeof raw !== 'string' || !isValidIsoDate(raw)) {
    return { ok: false, errors: ['date of birth must be a valid date (YYYY-MM-DD)'] };
  }
  if (!isAdult(raw, today)) return { ok: false, errors: ['you must be at least 18 to join Unveiled'] };
  const [y] = raw.split('-').map(Number) as [number];
  if (today.getUTCFullYear() - y > 120) return { ok: false, errors: ['date of birth is not plausible'] };
  return { ok: true, value: raw };
}

export interface ProfileInput {
  firstName: string;
  dateOfBirth: string;
  gender: string;
  seekingGenders: string[];
  city: string;
  countryCode: string;
  intent: RelationshipIntent;
  about?: string;
}

function trimmedString(v: unknown, field: string, min: number, max: number, errors: string[]): string {
  if (typeof v !== 'string') {
    errors.push(`${field} is required`);
    return '';
  }
  const s = v.trim();
  if (s.length < min || s.length > max) errors.push(`${field} must be ${min}–${max} characters`);
  return s;
}

export function validateProfileInput(raw: unknown, today: Date = new Date()): Result<ProfileInput> {
  if (typeof raw !== 'object' || raw === null) return { ok: false, errors: ['profile is required'] };
  const r = raw as Record<string, unknown>;
  const errors: string[] = [];

  const firstName = trimmedString(r['firstName'], 'first name', 1, 50, errors);
  const gender = trimmedString(r['gender'], 'gender', 1, 40, errors);
  const city = trimmedString(r['city'], 'city', 1, 100, errors);

  const dob = validateDateOfBirth(r['dateOfBirth'], today);
  if (!dob.ok) errors.push(...dob.errors);

  const seeking = r['seekingGenders'];
  let seekingGenders: string[] = [];
  if (!Array.isArray(seeking) || seeking.length === 0 || !seeking.every((s) => typeof s === 'string' && s.trim())) {
    errors.push('choose at least one gender you would like to be matched with');
  } else {
    seekingGenders = [...new Set(seeking.map((s: string) => s.trim()))];
  }

  const countryCode = typeof r['countryCode'] === 'string' ? r['countryCode'].trim().toUpperCase() : '';
  if (!/^[A-Z]{2}$/.test(countryCode)) errors.push('country must be a two-letter code');

  const intent = r['intent'];
  if (!RELATIONSHIP_INTENTS.includes(intent as RelationshipIntent)) errors.push('relationship intent is required');

  let about: string | undefined;
  if (r['about'] !== undefined) {
    if (typeof r['about'] !== 'string' || r['about'].length > 2000) errors.push('about must be at most 2000 characters');
    else about = r['about'].trim();
  }

  // The other member sees these after unveiling (the first name also in Pulse).
  if ([firstName, city, gender, about ?? ''].some((t) => typeof t === 'string' && breaksConduct(t))) errors.push(CONDUCT_MESSAGE);
  if (errors.length) return { ok: false, errors };
  const value: ProfileInput = {
    firstName,
    dateOfBirth: dob.ok ? dob.value : '',
    gender,
    seekingGenders,
    city,
    countryCode,
    intent: intent as RelationshipIntent,
  };
  if (about !== undefined) value.about = about;
  return { ok: true, value };
}
export * from './letters.ts';
export * from './conduct.ts';
export * from './identity.ts';
