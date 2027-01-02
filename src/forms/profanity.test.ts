import { describe, expect, it } from 'vitest';
import { containsProfanity } from './profanity';

describe('containsProfanity', () => {
  it('flags real profanity', () => {
    expect(containsProfanity('fuck')).toBe(true);
    expect(containsProfanity('shit')).toBe(true);
    expect(containsProfanity('bitch')).toBe(true);
    expect(containsProfanity('asshole')).toBe(true);
    expect(containsProfanity('bastard')).toBe(true);
    expect(containsProfanity('ass')).toBe(true);
    expect(containsProfanity('dick')).toBe(true);
    expect(containsProfanity('cunt')).toBe(true);
    expect(containsProfanity('damn')).toBe(true);
    expect(containsProfanity('kys')).toBe(true);
    expect(containsProfanity('what the fuck is this')).toBe(true);
  });

  it('flags leet-speak and symbol substitutions', () => {
    expect(containsProfanity('sh!t')).toBe(true);
    expect(containsProfanity('f!ck')).toBe(true);
    expect(containsProfanity('@ss')).toBe(true);
    expect(containsProfanity('f*ck')).toBe(true);
    expect(containsProfanity('f.u.c.k')).toBe(true);
    expect(containsProfanity('b1tch')).toBe(true);
    expect(containsProfanity('$h17')).toBe(true);
    expect(containsProfanity('a55h0l3')).toBe(true);
  });

  it('flags stretched letters', () => {
    expect(containsProfanity('fuuuck')).toBe(true);
    expect(containsProfanity('shiiiit')).toBe(true);
    expect(containsProfanity('ffuucckk')).toBe(true);
    expect(containsProfanity('biiitch')).toBe(true);
  });

  it('flags compound words containing strong roots', () => {
    expect(containsProfanity('dipshit')).toBe(true);
    expect(containsProfanity('fuckface')).toBe(true);
    expect(containsProfanity('clusterfuck')).toBe(true);
    expect(containsProfanity('bullshit')).toBe(true);
  });

  it('flags spaced single-letter evasion', () => {
    expect(containsProfanity('f u c k')).toBe(true);
    expect(containsProfanity('s h i t')).toBe(true);
    expect(containsProfanity('b i t c h')).toBe(true);
    expect(containsProfanity('f. u. c. k.')).toBe(true);
    expect(containsProfanity('k y s')).toBe(true);
    expect(containsProfanity('a s s')).toBe(true);
    expect(containsProfanity('please s h i t elsewhere')).toBe(true);
  });

  it('flags prefix words', () => {
    expect(containsProfanity('rape')).toBe(true);
    expect(containsProfanity('rapist')).toBe(true);
    expect(containsProfanity('r a p e')).toBe(true);
    expect(containsProfanity('raped')).toBe(true);
  });

  it('does not flag false-positive phrases or benign words', () => {
    const cleanSamples = [
      'i wish it snows',
      'finish it',
      'push it',
      'help issues',
      'top issue',
      'class',
      'peacock',
      'therapist',
      'drape',
      'raccoon',
      'spices',
      'Scunthorpe',
      'pass the scissors',
      'I scraped my knee',
      'grape juice',
      'assistant moderator',
      'an apple smartwatch',
      'wristwatch',
      'saltwater',
      'nightwatch',
      'Ashkenazi',
      'moderated a 455 member server',
      '2455',
      '4558',
      '4/5/5',
    ];

    for (const sample of cleanSamples) {
      expect(containsProfanity(sample), `expected "${sample}" to be clean`).toBe(false);
    }
  });

  it('catches punctuated, spaced, accented, slur, and leet-speak evasion regressions', () => {
    const flaggedSamples = [
      'c.u.n.t',
      'k-y-s',
      'r.a.p.e',
      'f_a_g',
      'p.e.d.o',
      'you are a c u n t',
      'he is a p e d o',
      'u k y s',
      'i r a p e',
      'a t w a t',
      'shït',
      'bítch',
      'nîgger',
      'twat',
      'twats',
      'nazi',
      'nazis',
      'a55',
      '4ss',
      '@55',
      '$h!t',
    ];

    for (const sample of flaggedSamples) {
      expect(containsProfanity(sample), `expected "${sample}" to be flagged`).toBe(true);
    }
  });

  it('returns false for empty and whitespace-only strings', () => {
    expect(containsProfanity('')).toBe(false);
    expect(containsProfanity('   ')).toBe(false);
    expect(containsProfanity('\n\t  ')).toBe(false);
  });
});
