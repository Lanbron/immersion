import type { Phrase } from '../types'
import { ENGLISH } from './english'
import type { Word, Words } from './model'
import { hasSequence, headOf, stripCode, tokens } from './text'

// *parola* (word): italics, then the meaning in parentheses. The character
// before the opening star is neither a star nor a letter, so **bold** (x)
// and 2*3*4 (x) are not glosses.
const GLOSS = /(^|[^*\p{L}\p{N}])\*([^*\n]{1,60})\*\s?\(([^()\n]{1,80})\)/gu

// Scripts written without spaces between words, or with particles joined to
// them: kana, Han and Hangul. A word in one is looked for anywhere in a text.
const UNSPACED = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/

// Latin letters with their accents; a word of only these could be English.
const LATIN = /^[\u0041-\u024f\u1e00-\u1eff]+$/

// A text with no letter outside the Latin ones.
const LATIN_TEXT = /^[^\p{L}]*(?:[\u0041-\u024f\u1e00-\u1eff][^\p{L}]*)*$/u

/** Whether a text has no letter outside the Latin ones. */
export const isLatinText = (text: string): boolean => LATIN_TEXT.test(text)

/**
 * Every gloss in a reply's prose, in order. A word in another script is
 * glossed with its reading first, *問題* (mondai: problem): the reading is
 * split from the meaning.
 */
export const parseGlosses = (text: string): Phrase[] => {
  const found: Phrase[] = []

  for (const match of stripCode(text).matchAll(GLOSS)) {
    const target = (match[2] ?? '').trim()
    const inside = (match[3] ?? '').trim()
    // Only a word in another script carries a reading.
    const colon = isLatinText(target) ? -1 : inside.indexOf(': ')
    const native = colon === -1 ? inside : inside.slice(colon + 2).trim()
    const reading = colon === -1 ? '' : inside.slice(0, colon).trim()

    if (target !== '' && native !== '') {
      found.push(reading === '' ? { target, native } : { target, native, reading })
    }
  }

  return found
}

const sameTokens = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((token, i) => token === b[i])

/** A token sequence, and the same without a leading article. */
const withoutLead = (seq: readonly string[]): (readonly string[])[] =>
  seq.length > 1 ? [seq, seq.slice(1)] : [seq]

/**
 * The word a glossed target names, if the store holds it: by its display
 * form or any of its forms as written, and failing that with a leading
 * article dropped on either side. The exact match comes first, so "tutto
 * bene" is itself and not "bene".
 */
export const findByTarget = (words: Words, target: string): Word | undefined => {
  const all = Object.values(words).map(word => ({
    word,
    seqs: [word.target, ...word.forms].map(form => tokens(form)),
  }))
  const whole = tokens(target)
  const asked = withoutLead(whole)

  return (
    all.find(({ seqs }) => seqs.some(seq => sameTokens(seq, whole))) ??
    all.find(({ seqs }) =>
      seqs.some(seq =>
        withoutLead(seq).some(one => asked.some(other => sameTokens(one, other))),
      ),
    )
  )?.word
}

/**
 * Whether a one-word form may be counted when it stands bare in a sentence.
 * Not when it is one or two Latin letters, is spelled like an English word,
 * or is spelled like its own meaning ("Problem" for "the problem"): such a
 * word in an English sentence is most likely English.
 */
const isCountable = (token: string, head: string): boolean => {
  if (!LATIN.test(token)) {
    return true
  }

  const isCognate = token === head || token === `${head}s`

  return token.length >= 3 && !ENGLISH.has(token) && !isCognate
}

/** The ids of the given words that a text's prose mentions bare. */
export const mentioned = (text: string, words: readonly Word[]): string[] => {
  const prose = stripCode(text).normalize('NFC').toLowerCase()
  const hay = tokens(prose)
  const single = new Set(hay)

  return words
    .filter(word =>
      word.forms.some(form => {
        if (UNSPACED.test(form)) {
          // One character is too little to tell a word by.
          return form.length >= 2 && prose.includes(form)
        }

        const seq = tokens(form)
        const only = seq.length === 1 ? seq[0] : undefined

        return only === undefined
          ? hasSequence(hay, seq)
          : isCountable(only, headOf(word.id)) && single.has(only)
      }),
    )
    .map(word => word.id)
}
