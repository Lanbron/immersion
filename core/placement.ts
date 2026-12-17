import {
  KNOWN_SESSIONS,
  PLACED_INTERVAL,
  PLACEMENT_BAND,
  PLACEMENT_PICKS,
} from './constants'
import type { Pack, PackWord, Word, Words } from './model'
import { fromPack, idOf } from './schedule'

/** A pack's words in stretches of its teaching order. */
const bandsOf = (pack: Pack): PackWord[][] => {
  const bands: PackWord[][] = []

  for (let at = 0; at < pack.words.length; at += PLACEMENT_BAND) {
    bands.push(pack.words.slice(at, at + PLACEMENT_BAND))
  }

  return bands
}

const picksOf = (band: readonly PackWord[]): PackWord[] =>
  PLACEMENT_PICKS.flatMap(at => {
    const entry = band[at]

    return entry === undefined ? [] : [entry]
  })

/**
 * The words a placement check asks about: a few from each stretch of the
 * list, in order. The person answers with their numbers, counted from 1.
 */
export const placementSample = (pack: Pack): PackWord[] =>
  bandsOf(pack).flatMap(picksOf)

/**
 * A word the person says they know: known, and due back now, so that it is
 * soon used bare and a wrong claim shows itself.
 */
export const markKnown = (word: Word, day: string): Word => ({
  ...word,
  state: 'known',
  sessionsSeen: Math.max(word.sessionsSeen, KNOWN_SESSIONS),
  lastSeen: day,
  interval: PLACED_INTERVAL,
  due: day,
})

/**
 * Applies a placement check's answer. A sample word the person knows is
 * known. Where they know all of a stretch's sample words, or all but one,
 * the rest of that stretch is taken as known too, apart from the one they
 * did not. A word already known is left as it is.
 */
export const place = (input: {
  words: Words
  pack: Pack
  /** The numbers answered, counted from 1 over `placementSample`. */
  known: ReadonlySet<number>
  day: string
}): { words: Words; placed: Word[] } => {
  const { pack, known, day } = input
  const words: Words = { ...input.words }
  const placed: Word[] = []
  let number = 0

  for (const band of bandsOf(pack)) {
    const picks = picksOf(band).map(entry => {
      number += 1

      return { entry, isKnown: known.has(number) }
    })
    const missed = picks.filter(pick => !pick.isKnown).map(pick => pick.entry)
    const isWholeBand = picks.length >= 3 && missed.length <= 1
    const entries = isWholeBand
      ? band.filter(entry => !missed.includes(entry))
      : picks.filter(pick => pick.isKnown).map(pick => pick.entry)

    for (const entry of entries) {
      const held = words[idOf(entry.native)] ?? fromPack(entry)

      if (held.state !== 'known') {
        const word = markKnown(held, day)

        words[word.id] = word
        placed.push(word)
      }
    }
  }

  return { words, placed }
}
