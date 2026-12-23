// Content screening for pre-unveiling text (love letters, Pulse, notes, feedback).
// Identity details are handled by identity.ts; money requests are refused everywhere, even after unveiling.

import type { Result } from '../../domain/src/index.ts';
import { breaksConduct, CONDUCT_MESSAGE } from './conduct.ts';
import { findIdentityDetails, identityMessage, type IdentityFinding } from './identity.ts';

export const MONEY_MESSAGE = 'Requests involving money are not allowed. If someone asks you for money, please report it.';
const MONEY_RE = /\b(?:send|wire|lend|loan|transfer)\b[^.?!]{0,40}\b(?:money|cash|funds|\$|bitcoin|crypto|gift ?cards?)\b|\b(?:cash ?app|venmo|zelle|paypal|western union|moneygram|bitcoin|crypto(?:currency)?|gift ?cards?)\b/i;

export function hasMoneyRequest(text: string): boolean {
  return MONEY_RE.test(text.normalize('NFKC'));
}

export interface ScreenResult {
  readonly ok: boolean;
  readonly value?: string;
  readonly errors: readonly string[];
  readonly identity: readonly IdentityFinding[];
}

/** Screens pre-unveiling text. `recent` is the sender's own recent text in the same conversation. */
export function screenPreUnveiling(raw: unknown, maxLength: number, recent: readonly string[] = []): ScreenResult {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false, errors: ['Please write something first.'], identity: [] };
  const text = raw.trim();
  if ([...text].length > maxLength) return { ok: false, errors: [`Please keep it under ${maxLength} characters.`], identity: [] };
  const identity = findIdentityDetails(text, recent);
  const errors = [...(identity.length ? [identityMessage(identity)] : []), ...(hasMoneyRequest(text) ? [MONEY_MESSAGE] : []),
    ...(breaksConduct(text) ? [CONDUCT_MESSAGE] : [])];
  return errors.length ? { ok: false, errors, identity } : { ok: true, value: text, errors: [], identity };
}

/** Backwards-compatible wrapper used by existing routes. */
export function screenLetter(raw: unknown, maxLength: number, recent: readonly string[] = []): Result<string> {
  const r = screenPreUnveiling(raw, maxLength, recent);
  return r.ok ? { ok: true, value: r.value! } : { ok: false, errors: [...r.errors] };
}
