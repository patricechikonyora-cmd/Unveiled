// Conduct filter for anything one member writes to, or shows, another: letters, Pulse, messages, notes, profile.
// It refuses clear threats, hate slurs, encouragement of self-harm, sexual solicitation and any sexual reference to
// minors, before the text is stored or sent. It never runs on private writing (The Haven, journals), and nothing the
// member typed is logged. It is a first line of defence: reports are still reviewed by people.
import { normaliseForScreening } from './identity.ts';

export const CONDUCT_MESSAGE = 'This may come across as threatening, hateful or sexual, so it wasn’t sent. Please reword it.';

/** Look-alike digits and symbols inside words ("k1ll", "f@g") are read as letters. */
function unmask(text: string): string {
  return normaliseForScreening(text).normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/(?<=[a-z])[1!|](?=[a-z])/g, 'i').replace(/(?<=[a-z])0(?=[a-z])/g, 'o').replace(/(?<=[a-z])3(?=[a-z])/g, 'e')
    .replace(/(?<=[a-z])[@4](?=[a-z])/g, 'a').replace(/(?<=[a-z])[$5](?=[a-z])/g, 's')
    .replace(/[’‘]/g, "'").replace(/\s+/g, ' ');
}

const WILL = String.raw`(?:i(?:'ll| will|'m going to| am going to|'m gonna|mma| want to| wanna)|we(?:'ll| will))`;
const RULES: readonly RegExp[] = [
  // Threats aimed at the reader.
  new RegExp(String.raw`\b${WILL} (?:(?!never|not)\w+ ){0,2}(?:kill|murder|stab|shoot|strangle|beat|rape|hurt) (?:you|u|your|ya)\b`),
  /\b(?:you deserve to|i hope you|you should) (?:die|get raped|be raped|get killed)\b/,
  // Encouraging self-harm.
  /\b(?:kill|hang|cut|hurt) (?:yourself|urself|ur self)\b|\bkys\b/,
  // Slurs. Kept short and specific to avoid catching ordinary words.
  /\b(?:nigg(?:er|a)s?|fag(?:got)?s?|kikes?|spics?|chinks?|wetbacks?|trann(?:y|ies)|pakis?|gooks?|ragheads?)\b/,
  // Sexual solicitation and explicit sexual messages.
  /\b(?:send|show|trade|swap)(?: me| us)?(?: some| your| ur| a)* (?:nudes?|naked|nude pics?|dick pics?|tits|boobs|pussy)\b/,
  /\b(?:dick pics?|suck my|blow ?jobs?|fuck (?:you|u) (?:so )?(?:hard|tonight|all night)|(?:want|wanna|going|gonna)(?: to)? fuck (?:you|u))\b/,
  // Any sexual reference to children.
  /\b(?:child|kiddie|kid|underage|preteen|minor)s? (?:porn|sex|nudes?|erotica)\b|\bcsam\b/,
];

/** True when the text clearly breaks the conduct rules. */
export function breaksConduct(text: string): boolean {
  const t = unmask(text);
  return RULES.some((r) => r.test(t));
}
