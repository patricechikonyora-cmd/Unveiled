// Outside services used in hosted environments: email (Postmark) and error reporting (Sentry).
// Both talk plain HTTPS with fetch, so no SDK is needed, and both take an injectable fetch for tests.
// Credentials come from environment variables on the server and are never sent to the browser.

export interface Mailer {
  send(message: { to: string; subject: string; text: string }): Promise<void>;
}

/** Sends through Postmark's email API. https://postmarkapp.com/developer/api/email-api */
export class PostmarkMailer implements Mailer {
  readonly #token: string;
  readonly #from: string;
  readonly #fetch: typeof fetch;
  constructor(serverToken: string, from: string, fetchImpl: typeof fetch = fetch) {
    this.#token = serverToken;
    this.#from = from;
    this.#fetch = fetchImpl;
  }
  async send(m: { to: string; subject: string; text: string }): Promise<void> {
    const res = await this.#fetch('https://api.postmarkapp.com/email', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json', 'X-Postmark-Server-Token': this.#token },
      body: JSON.stringify({ From: this.#from, To: m.to, Subject: m.subject, TextBody: m.text, MessageStream: 'outbound', TrackOpens: false, TrackLinks: 'None' }),
    });
    if (!res.ok) throw new Error(`Postmark responded ${res.status}`);
  }
}

export interface ErrorReporter {
  /** Reports a server error. Only the error's type, message, stack and the route pattern are sent: never bodies,
   *  headers, cookies, tokens or anything a member wrote. */
  report(error: unknown, context: { method: string; route: string }): void;
}

const PRIVATE_TEXT = /("?(body|note|text|password|token|email|letter|answer)"?\s*[:=]\s*)("[^"]*"|'[^']*'|\S+)/gi;
/** Removes anything that looks like private values from an error message before it leaves the server. */
export function scrub(text: string): string {
  return text.replace(PRIVATE_TEXT, '$1[removed]').replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[email]').slice(0, 2000);
}

/** Minimal Sentry client using the envelope endpoint. https://develop.sentry.dev/sdk/data-model/envelopes/ */
export class SentryReporter implements ErrorReporter {
  readonly #url: string;
  readonly #auth: string;
  readonly #env: string;
  readonly #fetch: typeof fetch;
  constructor(dsn: string, environment: string, fetchImpl: typeof fetch = fetch) {
    const u = new URL(dsn);
    const project = u.pathname.replace(/^\//, '');
    if (!u.username || !project) throw new Error('SENTRY_DSN is not a valid DSN');
    this.#url = `${u.protocol}//${u.host}/api/${project}/envelope/`;
    this.#auth = `Sentry sentry_version=7, sentry_key=${u.username}, sentry_client=unveiled/1.0`;
    this.#env = environment;
    this.#fetch = fetchImpl;
  }
  report(error: unknown, context: { method: string; route: string }): void {
    const e = error instanceof Error ? error : new Error(String(error));
    const id = crypto.randomUUID().replace(/-/g, '');
    const event = {
      event_id: id, timestamp: Date.now() / 1000, platform: 'node', level: 'error', environment: this.#env,
      tags: { method: context.method, route: context.route },
      exception: { values: [{ type: e.name, value: scrub(e.message), stacktrace: { frames: (e.stack ?? '').split('\n').slice(1, 30).reverse()
        .map((line) => ({ function: scrub(line.trim().replace(/^at\s+/, '')) })) } }] },
    };
    const envelope = `${JSON.stringify({ event_id: id, sent_at: new Date().toISOString() })}\n${JSON.stringify({ type: 'event' })}\n${JSON.stringify(event)}\n`;
    this.#fetch(this.#url, { method: 'POST', headers: { 'content-type': 'application/x-sentry-envelope', 'x-sentry-auth': this.#auth }, body: envelope })
      .catch(() => { /* reporting must never break a request */ });
  }
}
