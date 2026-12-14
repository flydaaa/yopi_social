/**
 * a light swear and slur filter for the mod application answers.
 *
 * the text is read two ways: once with "!" as the letter i, once without it, so
 * "sh!t" and "f!ck" both land. digits and symbols fold to letters, then
 * punctuation and spaces are dropped, so "f u c k", "f.u.c.k" and "f*ck" read
 * as one word.
 *
 * strong roots match inside longer words ("fuckface", "dipshit", "clusterfuck")
 * and allow stretched letters ("fuuuck"). short or ambiguous words need a word
 * boundary, so "class", "peacock", "raccoon", "spices" and "Scunthorpe" stay
 * clean. words like "rape" match from their start only, so "drape" and
 * "therapist" stay clean too.
 *
 * it is a speed bump, not a wall. a determined person can still write around it.
 */
const STRONG_ROOTS = [
  'fuck',
  'fuk',
  'fck',
  'shit',
  'nigg',
  'fagg',
  'asshole',
  'dumbass',
  'jackass',
  'bastard',
  'bitch',
  'whore',
  'slut',
  'twat',
  'dickhead',
  'douche',
  'wanker',
  'bollock',
  'piss',
  'pedophile',
  'nazi',
  'hitler',
];

const WHOLE_WORDS = [
  'ass',
  'asses',
  'dick',
  'dicks',
  'cock',
  'cocks',
  'cunt',
  'cunts',
  'fag',
  'fags',
  'spic',
  'coon',
  'pedo',
  'prick',
  'damn',
  'goddamn',
  'kys',
  'bimbo',
  'hoe',
];

const PREFIX_WORDS = ['rape', 'rapist'];

/** every letter may repeat, so "fuuuck" and "fuckk" still match */
function stretchPattern(root: string): RegExp {
  return new RegExp(
    [...root].map((letter) => `${letter}+`).join('')
  );
}

const STRONG_PATTERNS = STRONG_ROOTS.map(stretchPattern);
const WHOLE_PATTERNS = WHOLE_WORDS.map((word) => new RegExp(`\\b${word}\\b`));
const PREFIX_PATTERNS = PREFIX_WORDS.map((word) => new RegExp(`\\b${word}`));

/** fold leet spellings and symbols back to plain letters */
function fold(text: string, bangIsI: boolean): string {
  const folded = text
    .toLowerCase()
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/\|/g, 'i')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't');

  return bangIsI ? folded.replace(/!/g, 'i') : folded.replace(/!/g, '');
}

export function containsProfanity(text: string): boolean {
  if (!text.trim()) return false;

  for (const bangIsI of [true, false]) {
    const folded = fold(text, bangIsI);
    const compact = folded.replace(/[^a-z]/g, '');
    const spaced = folded.replace(/[^a-z]+/g, ' ').trim();

    if (STRONG_PATTERNS.some((pattern) => pattern.test(compact))) return true;
    if (WHOLE_PATTERNS.some((pattern) => pattern.test(spaced))) return true;
    if (PREFIX_PATTERNS.some((pattern) => pattern.test(spaced))) return true;
  }

  return false;
}
