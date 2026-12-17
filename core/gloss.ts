import type { Phrase } from '../types'
import type { Word, Words } from './model'
import { COMMON, hasSequence, stripCode, tokens } from './text'

// *parola* (word): italics, then the meaning in parentheses. The character
// before the opening star is neither a star nor a letter, so **bold** (x)
// and 2*3*4 (x) are not glosses.
const GLOSS = /(^|[^*\p{L}\p{N}])\*([^*\n]{1,60})\*\s?\(([^()\n]{1,80})\)/gu

/** Every gloss in a reply's prose, in order. */
export const parseGlosses = (text: string): Phrase[] => {
  const found: Phrase[] = []

  for (const match of stripCode(text).matchAll(GLOSS)) {
    const target = (match[2] ?? '').trim()
    const native = (match[3] ?? '').trim()

    if (target !== '' && native !== '') {
      found.push({ target, native })
    }
  }

  return found
}

const sameTokens = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((token, i) => token === b[i])

/**
 * The word a glossed target names, if the store holds it: by any of its
 * forms, by its display form, or by either with a leading article dropped.
 */
export const findByTarget = (words: Words, target: string): Word | undefined => {
  const asked = tokens(target)
  const tries = asked.length > 1 ? [asked, asked.slice(1)] : [asked]

  return Object.values(words).find(word =>
    [word.target, ...word.forms].some(form => {
      const seq = tokens(form)

      return tries.some(one => sameTokens(one, seq))
    }),
  )
}

/**
 * Whether a form may be counted when it stands bare in a sentence: not a
 * one- or two-letter word, and not spelled like a common English word.
 */
const isCountable = (seq: readonly string[]): boolean => {
  const only = seq.length === 1 ? seq[0] : undefined

  return only === undefined || (only.length >= 3 && !COMMON.has(only))
}

/** The ids of the given words that a text's prose mentions bare. */
export const mentioned = (text: string, words: readonly Word[]): string[] => {
  const hay = tokens(stripCode(text))
  const single = new Set(hay)

  return words
    .filter(word =>
      word.forms.some(form => {
        const seq = tokens(form)

        if (!isCountable(seq)) {
          return false
        }

        const only = seq.length === 1 ? seq[0] : undefined

        return only === undefined ? hasSequence(hay, seq) : single.has(only)
      }),
    )
    .map(word => word.id)
}
