// Age eligibility (blueprint §2.1: adults 18+). Dates are ISO calendar dates (YYYY-MM-DD), compared in UTC.

export const MINIMUM_AGE = 18;

export function ageOn(dateOfBirth: string, onDate: Date = new Date()): number {
  const [y, m, d] = dateOfBirth.split('-').map(Number) as [number, number, number];
  const ty = onDate.getUTCFullYear();
  const tm = onDate.getUTCMonth() + 1;
  const td = onDate.getUTCDate();
  let age = ty - y;
  if (tm < m || (tm === m && td < d)) age -= 1;
  return age;
}

export function isAdult(dateOfBirth: string, onDate: Date = new Date()): boolean {
  return ageOn(dateOfBirth, onDate) >= MINIMUM_AGE;
}
