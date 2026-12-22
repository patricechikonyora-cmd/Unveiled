// Generated from packages/validation/src/identity.ts (types stripped).
// Identity protection for every pre-unveiling conversation (love letters, Pulse, notes, feedback).
//
// Runs on the server before anything is stored or delivered. It looks for phone numbers, email addresses,
// street addresses, social handles, identifying links and disguised versions of these (spelled-out digits,
// "at"/"dot" spellings, look-alike characters, spaced-out letters, numbers split across messages).
// Ordinary numbers are allowed: ages, dates, times, prices, counts and years.
//
// Nothing here is perfect; it is a first line of defence. Interceptions are counted (never stored with the
// text) so repeated attempts can reach human moderators.

                                                                             

                                  
                              
 

const NUMBER_WORDS                         = {
  zero: '0', oh: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
};

const TLDS = 'com|net|org|edu|gov|io|me|co|app|ly|info|biz|us|uk|ca|au|nz|za|ie|de|fr|link|bio|page|site|online|xyz|dev|tv|gg';
const PLATFORMS = 'instagram|insta|ig|snapchat|snap|sc|whats ?app|wa|telegram|tg|signal|facebook|fb|messenger|tiktok|twitter|threads|linkedin|discord|wechat|kik|hinge|tinder|bumble|onlyfans|venmo|cash ?app';
const STREET = 'street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|court|ct|way|place|pl|terrace|close|crescent|cres|parkway|pkwy|highway|hwy|square|sq';

/** Folds look-alike characters, keycap emoji and full-width forms into plain text. */
export function normaliseForScreening(text        )         {
  return text
    .normalize('NFKC')
    .replace(/[️⃣​-‍⁠]/g, '') // keycaps and zero-width characters
    .replace(/[‐‑‒–—―−]/g, '-')
    .toLowerCase();
}

/** Remove things that look numeric but are harmless, so they never count toward a phone number. */
function stripBenignNumbers(t        )         {
  return t
    .replace(/\b\d{4}-\d{1,2}-\d{1,2}\b/g, ' ') // 2026-12-13
    .replace(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, ' ') // 12/13/2026
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?/g, ' ') // 7:30 pm
    .replace(/\b\d{1,2}\s*[ap]\.?m\.?\b/g, ' ') // 7pm
    .replace(/[$£€¥₹]\s?\d[\d,]*(?:\.\d+)?\s*(?:k|m|million|thousand)?/g, ' ') // $40,000
    .replace(/\b\d[\d,]*(?:\.\d+)?\s*(?:dollars?|usd|pounds?|gbp|euros?|eur|bucks|k\b|percent|%|miles?|km|kilomet(?:er|re)s?|kg|lbs?|years?|yrs?|months?|weeks?|days?|hours?|minutes?|mins?|kids?|children|people)/g, ' ')
    .replace(/\b(?:19|20)\d{2}s?\b/g, ' '); // years
}

/** Turns words and look-alikes into digits so "six one seven" and "6l7" are seen as numbers. */
function digitStream(t        )         {
  return t
    .replace(/\b(zero|oh|one|two|three|four|five|six|seven|eight|nine)\b/g, (w) => NUMBER_WORDS[w] )
    .replace(/\b[0-9oil|]{3,}\b/g, (tok) => (/\d.*\d/.test(tok) ? tok.replace(/o/g, '0').replace(/[il|]/g, '1') : tok))
    // Look-alike letters that directly follow digits ("555 oloo") are digits too.
    .replace(/(\d[\s\-.]{0,3})([oil|]{3,})\b/g, (_m, a        , b        ) => a + b.replace(/o/g, '0').replace(/[il|]/g, '1'));
}

function hasPhone(text        )          {
  const t = digitStream(stripBenignNumbers(text));
  // Digits that are only separated by spaces, dashes, dots, brackets, slashes or a plus count as one run.
  for (const m of t.matchAll(/\+?\d(?:[\s\-.()/+]{0,3}\d)+/g)) {
    if (m[0].replace(/\D/g, '').length >= 7) return true;
  }
  return false;
}

/** Collapse spaced-out letters ("g m a i l") so they cannot be used to dodge the checks. */
function collapseSpacedLetters(t        )         {
  return t.replace(/\b(?:[a-z0-9]\s){3,}[a-z0-9]\b/g, (s) => s.replace(/\s/g, ''));
}

function hasEmail(t        )          {
  if (/[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/.test(t)) return true;
  const at = String.raw`(?:@|\(at\)|\[at\]|\{at\}|\s+at\s+)`;
  const dot = String.raw`(?:\.|\(dot\)|\[dot\]|\{dot\}|\s+dot\s+)`;
  if (new RegExp(String.raw`\b[a-z0-9._+-]{2,}\s*${at}\s*[a-z0-9-]+\s*${dot}\s*(?:${TLDS})\b`).test(t)) return true;
  return /\b(?:gmail|yahoo|hotmail|outlook|icloud|proton ?mail|aol|live\.com)\b/.test(t);
}

function hasLink(t        )          {
  if (/\bhttps?:\/\/|\bwww\s*\./.test(t)) return true;
  if (new RegExp(String.raw`\b[a-z0-9-]{2,}\s*(?:\.|\s+dot\s+|\(dot\)|\[dot\])\s*(?:${TLDS})\b(?!\.\w)`).test(t)) return true;
  return /\b(?:linktr\.ee|bit\.ly|t\.me|wa\.me|ig\.me|m\.me)\b/.test(t);
}

function hasHandle(t        )          {
  if (/(?:^|[\s(])@[a-z0-9_.]{2,}/.test(t)) return true;
  if (/\b(?:my\s+)?(?:handle|username|user\s*name|user\s*id|gamertag|snapcode)\b\s*(?:is|:|=)?\s*\S+/.test(t)) return true;
  const verbs = String.raw`(?:add|find|follow|dm|message|msg|text|reach|contact|hit|look|search|friend|chat|talk)`;
  const p = `(?:${PLATFORMS})`;
  return new RegExp(String.raw`\b${verbs}\b(?:\s+\w+){0,3}\s+(?:on|via|at|through)?\s*${p}\b|\bmy\s+${p}\b|\b${p}\s*(?:is|:|-)\s*\S+|\b${p}\s+me\b`).test(t);
}

function hasAddress(raw        , t        )          {
  if (new RegExp(String.raw`\b\d{1,6}[a-z]?\s+(?:[a-z]+\s+){0,3}(?:${STREET})\b\.?`).test(t)) return true;
  if (/\b(?:apt|apartment|unit|suite|flat|room)\s*#?\s*\d+[a-z]?\b/.test(t)) return true;
  if (/\b(?:p\.?\s*o\.?\s*box)\s*\d+/.test(t)) return true;
  if (/\b[A-Z]{2}\s+\d{5}(?:-\d{4})?\b/.test(raw)) return true; // US state + ZIP
  return /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/.test(raw); // UK postcode
}

/**
 * Screens one message. `recent` holds the sender's last messages in the same conversation so a number split
 * across messages ("617 555" then "0100") is still caught.
 */
export function findIdentityDetails(text        , recent                    = [])                    {
  const raw = text.normalize('NFKC');
  const t = normaliseForScreening(text);
  const collapsed = collapseSpacedLetters(t);
  const kinds = new Set              ();
  if (hasPhone(t) || hasPhone(collapsed)) kinds.add('phone');
  if (hasEmail(t) || hasEmail(collapsed)) kinds.add('email');
  if (hasLink(t) || hasLink(collapsed)) kinds.add('link');
  if (hasHandle(t) || hasHandle(collapsed)) kinds.add('handle');
  if (hasAddress(raw, t)) kinds.add('address');
  if (!kinds.size && recent.length) {
    // Split across messages: only phone numbers and emails are realistically split this way.
    const joined = normaliseForScreening([...recent.slice(-2), text].join(' '));
    const ownBefore = normaliseForScreening(recent.slice(-2).join(' '));
    if (hasPhone(joined) && !hasPhone(ownBefore)) kinds.add('phone');
    if (hasEmail(collapseSpacedLetters(joined)) && !hasEmail(collapseSpacedLetters(ownBefore))) kinds.add('email');
  }
  return [...kinds].map((kind) => ({ kind }));
}

const LABEL                               = {
  phone: 'a phone number', email: 'an email address', address: 'an address', handle: 'a social media handle', link: 'a link',
};

/** A kind, editable explanation for the sender. Never mentions how detection works. */
export function identityMessage(findings                            )         {
  const parts = findings.map((f) => LABEL[f.kind]);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} or ${parts.at(-1)}` : parts[0];
  return `This looks like it may include ${list}. To protect you both, contact details can be shared only after you are unveiled. Please edit your message and try again.`;
}
