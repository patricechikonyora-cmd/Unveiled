// Public web pages for the terms, privacy policy, child safety standards, account deletion and contact details.
// Both app stores need these on addresses anyone can open without the app. Words: apps/web/public/legal-text.js.
import { LEGAL_ORDER, legalPages, POLICY_DATE, type LegalContact } from '../../web/public/legal-text.js';

export interface LegalSettings extends LegalContact {
  /** True until the owner confirms a lawyer has reviewed the documents. Shows a clear "Draft" notice. */
  readonly draft: boolean;
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Returns the page for /legal, /legal/ or /legal/<name>, or null if there is no such page. */
export function renderLegal(path: string, settings: LegalSettings): string | null {
  const slug = /^\/legal(?:\/([a-z-]*))?$/.exec(path)?.[1] ?? (path === '/legal' || path === '/legal/' ? '' : null);
  if (slug === null) return null;
  const pages = legalPages(settings);
  const page = slug === '' ? null : Object.hasOwn(pages, slug) ? pages[slug]! : undefined;
  if (page === undefined) return null;
  const nav = LEGAL_ORDER.map((s) => `<li><a href="/legal/${s}"${s === slug ? ' aria-current="page"' : ''}>${esc(pages[s]!.title)}</a></li>`).join('');
  const body = page
    ? `<h1>${esc(page.title)}</h1><p class="date">Version of ${POLICY_DATE}</p><p class="intro">${esc(page.intro)}</p>
${slug === 'delete-account' ? '<p><a class="action" href="/app/#/account">Sign in to delete your account</a></p>' : ''}
${page.sections.map(([h, blocks]) => `<section><h2>${esc(h)}</h2>${blocks.map((b) => (Array.isArray(b) ? `<ul>${b.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p>${esc(b)}</p>`)).join('')}</section>`).join('\n')}`
    : '<h1>About Unveiled</h1><p class="intro">Our terms, privacy policy and how to reach us.</p>';
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page ? `${page.title}: Unveiled` : 'About Unveiled')}</title><link rel="icon" href="/app/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/app/legal.css"></head>
<body><header><a class="logo" href="/app/">unveiled.</a></header><main>
${settings.draft ? '<p class="draft" role="note"><b>Draft.</b> This document has not been reviewed by a lawyer yet and is not in force.</p>' : ''}
${body}<nav aria-label="Documents"><ul>${nav}</ul></nav></main></body></html>`;
}

/** What must be in place before the app may open to the public. Returns the problems, in plain words. */
export function productionProblems(s: LegalSettings): string[] {
  const missing: string[] = [];
  if (!s.entity) missing.push('LEGAL_ENTITY: the registered name of the business that runs Unveiled');
  if (!s.address) missing.push('LEGAL_ADDRESS: its postal address');
  if (!s.email) missing.push('CONTACT_EMAIL: the address members and the stores can write to');
  if (!s.safetyName || !s.safetyEmail) missing.push('SAFETY_CONTACT_NAME and SAFETY_CONTACT_EMAIL: the person responsible for child safety reports');
  if (s.draft) missing.push('LEGAL_REVIEWED=yes: set only after a lawyer has reviewed the documents');
  return missing;
}
