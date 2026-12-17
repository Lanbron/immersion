import { MINED_CAP } from './constants'

const FENCE = /```[\s\S]*?(?:```|$)/g
const INLINE = /`[^`\n]*`/g
const URL = /https?:\/\/\S+/g
const PATH = /\S*[\\/]\S*/g
const SEPARATOR = /[^\p{L}\p{N}]+/u
const PLAIN = /^[a-z]{3,20}$/

/**
 * The prose of a text: fenced blocks and inline code taken out, since
 * nothing inside them is ever woven, counted or mined.
 */
export const stripCode = (text: string): string =>
  text.replace(FENCE, ' ').replace(INLINE, ' ')

/**
 * Lowercase word tokens; an apostrophe splits ("l'errore" is two). The dot
 * a lowercased Turkish capital I leaves behind is dropped, so "İşte" and
 * "işte" are one word.
 */
export const tokens = (text: string): string[] =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/\u0307/g, '')
    .split(SEPARATOR)
    .filter(Boolean)

/** A meaning without its article or "to": "the error" is "error". */
export const headOf = (native: string): string =>
  native.toLowerCase().replace(/^(the|to|a|an)\s+/, '')

export const hasSequence = (
  hay: readonly string[],
  needle: readonly string[],
): boolean => {
  if (needle.length === 0) {
    return false
  }

  for (let at = 0; at + needle.length <= hay.length; at += 1) {
    if (needle.every((token, i) => hay[at + i] === token)) {
      return true
    }
  }

  return false
}

/**
 * English function words. They are never mined as "a word this person uses
 * a lot": they carry no topic. Content words (change, check, error, work)
 * are left out on purpose: those are the ones worth teaching first.
 */
export const COMMON = new Set(
  (
    'the and for are but not you any can had her was one our out get has him his how its let put say she too who did got ' +
    'that with have this will your from they been much some very when here just like many more only over such than them were what ' +
    'about after also back because before being both could does doing down each even into just keep less made might most must off once really should since still sure then there these those through under until upon where which while would yeah yes yet ' +
    'able above across actually ago almost already always another around away between cant dont else ever instead isnt ive may maybe mine nothing okay ones onto ours own per quite rather said seem seems something soon whats whole why wont yours ' +
    'please thank thanks want need going make take give tell know think come'
  ).split(' '),
)

/**
 * Counts the plain words of what the person typed: single words only, never
 * the text. Code, links and paths are left out, and so is any word in
 * `skip`: the words of the language being learned, which are not theirs.
 */
export const mine = (
  counts: Readonly<Record<string, number>>,
  text: string,
  skip: ReadonlySet<string> = new Set(),
): Record<string, number> => {
  const prose = stripCode(text).replace(URL, ' ').replace(PATH, ' ')
  const next: Record<string, number> = { ...counts }

  for (const token of tokens(prose)) {
    if (PLAIN.test(token) && !COMMON.has(token) && !skip.has(token)) {
      next[token] = (next[token] ?? 0) + 1
    }
  }

  const entries = Object.entries(next)

  if (entries.length <= MINED_CAP) {
    return next
  }

  return Object.fromEntries(
    entries.sort((a, b) => b[1] - a[1]).slice(0, MINED_CAP),
  )
}

const ASKING =
  /\b(what does|what is|what's|whats|what do you mean|meaning of|mean by|translate|translation)\b/i

/** Whether a prompt reads as asking what a word means. */
export const isAsking = (text: string): boolean => ASKING.test(text)
