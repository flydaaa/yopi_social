/**
 * a light swear and slur filter for the application and santa forms.
 *
 * text is NFKD-normalized with combining marks stripped and lowercased, then
 * read two ways: once with "!" as the letter i, once without it, so "sh!t" and
 * "f!ck" both land. pure digit/numeric-punctuation segments (like "455" or
 * "4/5/5") are cleared before leet-folding so numbers never fold into words;
 * segments containing letters or "@$|!" still fold digits and symbols normally.
 *
 * matching avoids concatenating separate multi-letter words across spaces (so
 * phrases like "wish it", "finish it", "push it", "help issues" and "top issue"
 * stay clean):
 * - each whitespace-separated token has non-letters stripped inside the token
 *   and is checked against strong roots, whole words, and prefix words
 *   (catching "f*ck", "f.u.c.k", "c.u.n.t", "k-y-s", "r.a.p.e", "f_a_g",
 *   "p.e.d.o", "sh!t", "dipshit", and stretched spellings like "fuuuck").
 * - runs of 3+ whitespace-separated single-letter tokens (like "f u c k",
 *   "f. u. c. k." or "you are a c u n t") are checked: strong roots against
 *   the full joined run, and whole/prefix patterns against every contiguous
 *   sub-slice of length 3 to 10.
 * - short or ambiguous words need a word boundary, so "class", "peacock",
 *   "raccoon", "spices", "Scunthorpe" and "smartwatch" stay clean. words like
 *   "rape" and "nazi" match from their start only, so "drape", "therapist"
 *   and "Ashkenazi" stay clean too.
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
  'dickhead',
  'douche',
  'wanker',
  'bollock',
  'piss',
  'pedophile',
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
  'twat',
  'twats',
];

const PREFIX_WORDS = ['rape', 'rapist', 'nazi'];

/** every letter may repeat, so "fuuuck" and "fuckk" still match */
function stretchPattern(root: string): RegExp {
  return new RegExp([...root].map((letter) => `${letter}+`).join(''));
}

const STRONG_PATTERNS = STRONG_ROOTS.map(stretchPattern);
const WHOLE_PATTERNS = WHOLE_WORDS.map((word) => new RegExp(`\\b${word}\\b`));
const PREFIX_PATTERNS = PREFIX_WORDS.map((word) => new RegExp(`\\b${word}`));

const PURE_NUMERIC_SEGMENT_RE = /^[\d.,:/\-+()]+$/;

/** fold accents, leet spellings, and symbols back to plain letters */
function fold(text: string, bangIsI: boolean): string {
  const normalized = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/\s+/)
    .map((segment) => (PURE_NUMERIC_SEGMENT_RE.test(segment) ? '' : segment))
    .join(' ');

  const folded = normalized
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

/** collect consecutive single-letter tokens (length >= 3) */
function collectSingleLetterRuns(tokens: string[]): string[][] {
  const runs: string[][] = [];
  let current: string[] = [];

  for (const token of tokens) {
    if (token.length === 1) {
      current.push(token);
    } else {
      if (current.length >= 3) runs.push(current);
      current = [];
    }
  }

  if (current.length >= 3) runs.push(current);
  return runs;
}

export function containsProfanity(text: string): boolean {
  if (!text.trim()) return false;

  for (const bangIsI of [true, false]) {
    const folded = fold(text, bangIsI);
    const spaced = folded.replace(/[^a-z]+/g, ' ').trim();
    const tokens = folded
      .split(/\s+/)
      .map((token) => token.replace(/[^a-z]/g, ''))
      .filter((token) => token.length > 0);

    for (const token of tokens) {
      if (STRONG_PATTERNS.some((pattern) => pattern.test(token))) return true;
      if (WHOLE_PATTERNS.some((pattern) => pattern.test(token))) return true;
      if (PREFIX_PATTERNS.some((pattern) => pattern.test(token))) return true;
    }

    for (const run of collectSingleLetterRuns(tokens)) {
      const joined = run.join('');
      if (STRONG_PATTERNS.some((pattern) => pattern.test(joined))) return true;

      const maxLen = Math.min(run.length, 10);
      for (let len = 3; len <= maxLen; len += 1) {
        for (let start = 0; start <= run.length - len; start += 1) {
          const slice = run.slice(start, start + len).join('');
          if (WHOLE_PATTERNS.some((pattern) => pattern.test(slice))) return true;
          if (PREFIX_PATTERNS.some((pattern) => pattern.test(slice))) return true;
        }
      }
    }

    if (WHOLE_PATTERNS.some((pattern) => pattern.test(spaced))) return true;
    if (PREFIX_PATTERNS.some((pattern) => pattern.test(spaced))) return true;
  }

  return false;
}
