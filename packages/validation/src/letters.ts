// Love-letter content screening (blueprint §2.3 proposed): no contact details, links, handles,
// or money requests. This is a first automated pass; flagged content will also go to human moderation (Phase 3).

import type { Result } from '../../domain/src/index.ts';

const RULES: readonly { re: RegExp; message: string }[] = [
  { re: /[^\s@]+@[^\s@]+\.[a-z]{2,}/i, message: 'Please do not share email addresses in love letters.' },
  { re: /(?:\+?\d[\s().-]*){7,}/, message: 'Please do not share phone numbers in love letters.' },
  { re: /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|io|me|co|app|ly)\b/i, message: 'Links are not allowed in love letters.' },
  { re: /(?:^|\s)@[a-z0-9_.]{2,}/i, message: 'Please do not share social media handles in love letters.' },
  { re: /\b(?:instagram|snapchat|whatsapp|telegram|facebook|tiktok|insta|snap|ig)\b/i, message: 'Please keep the conversation on Unveiled until you are unveiled.' },
  { re: /\b(?:send|wire|lend|transfer)\b[^.?!]{0,40}\b(?:money|cash|funds|\$|bitcoin|crypto|gift ?cards?)\b|\b(?:cash ?app|venmo|zelle|paypal|western union|bitcoin|crypto)\b/i, message: 'Requests involving money are not allowed. If someone asks you for money, please report it.' },
];

export function screenLetter(raw: unknown, maxLength: number): Result<string> {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false, errors: ['Please write something first.'] };
  const text = raw.trim();
  if ([...text].length > maxLength) return { ok: false, errors: [`Please keep it under ${maxLength} characters.`] };
  const errors = RULES.filter((r) => r.re.test(text)).map((r) => r.message);
  return errors.length ? { ok: false, errors } : { ok: true, value: text };
}
