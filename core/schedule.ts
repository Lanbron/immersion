import type { Phrase } from '../types'
import {
  ACTIVE_CAP,
  ADOPTED_CAP,
  DAYS_KEPT,
  FAMILIAR_DAYS,
  FAMILIAR_LISTED,
  FAMILIAR_SESSIONS,
  KNOWN_LISTED,
  KNOWN_SESSIONS,
  LEARNING_SESSIONS,
  MINED_LISTED,
  MINED_MIN,
  NEW_PER_SESSION,
  REFRESH_DAYS,
  REVIEW_DAYS,
  REVIEW_LISTED,
  REVIEW_START,
  STAGE_AT,
} from './constants'
import type { Intensity, Pack, PackWord, Word, Words } from './model'
import { headOf, tokens } from './text'

const DAY_MS = 86_400_000

/** The calendar day of a time, `YYYY-MM-DD` (UTC). */
export const dayOf = (ms: number): string =>
  new Date(ms).toISOString().slice(0, 10)

const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS)

const addDays = (day: string, days: number): string =>
  dayOf(Date.parse(day) + days * DAY_MS)

export const idOf = (native: string): string => native.trim().toLowerCase()

/** The days between a word's reviews, as it stands. */
export const intervalOf = (word: Word): number =>
  word.interval ?? REVIEW_START[word.state]

/**
 * Whether a word already met is due to be met again. One never shown is not
 * due: it is new. One with no day set is due now.
 */
export const isDue = (word: Word, day: string): boolean =>
  (word.state !== 'new' || word.sessionsSeen > 0) &&
  (word.due === undefined || word.due === null || word.due <= day)

/**
 * Moves a word up the review schedule from the interval it held, and sets
 * the day it comes back.
 */
export const reschedule = (
  word: Word,
  held: number,
  day: string,
  steps = 1,
): Word => {
  const at = REVIEW_DAYS.findLastIndex(days => days <= held)
  const interval =
    REVIEW_DAYS[Math.min(at + steps, REVIEW_DAYS.length - 1)] ?? REVIEW_DAYS[0]

  return { ...word, interval, due: addDays(day, interval) }
}

/** The stage, 1 to 5, a number of known words stands at. */
export const stageOf = (words: Words): number => {
  const known = Object.values(words).filter(w => w.state === 'known').length
  let stage = 1

  STAGE_AT.forEach((needed, i) => {
    if (known >= needed) {
      stage = i + 1
    }
  })

  return stage
}

/** A pack's word as it stands before it has ever been shown. */
export const fromPack = (entry: PackWord): Word => ({
  id: idOf(entry.native),
  target: entry.target,
  forms: entry.forms.map(form => form.toLowerCase()),
  ...(entry.reading === undefined ? {} : { reading: entry.reading }),
  source: 'pack',
  state: 'new',
  sessionsSeen: 0,
  daysSeen: [],
  produced: 0,
  confusions: 0,
  lastSeen: null,
})

const typed = (mined: Readonly<Record<string, number>>, head: string): number =>
  (mined[head] ?? 0) + (mined[`${head}s`] ?? 0)

const byLastSeen = (a: Word, b: Word): number =>
  (a.lastSeen ?? '').localeCompare(b.lastSeen ?? '')

/** The word due back longest ago first. */
const byDue = (a: Word, b: Word): number =>
  (a.due ?? '').localeCompare(b.due ?? '') || byLastSeen(a, b)

export type SessionWords = {
  words: Words
  stage: number
  /** Glossed every time: new and learning. */
  glossAlways: Word[]
  /** Glossed on first use: familiar. */
  glossFirst: Word[]
  /** Written bare: known. */
  bare: Word[]
  /** Due back today, longest overdue first, whatever their state. */
  review: Word[]
  /** Words the person types a lot that have no translation yet. */
  mined: string[]
}

/**
 * Chooses a session's words: refreshes stale known words, introduces new
 * ones (the person's own frequent words first, then pack order), and sorts
 * what the lesson lists, the words due back first.
 */
export const planWords = (input: {
  words: Words
  pack: Pack | null
  mined: Readonly<Record<string, number>>
  intensity: Intensity
  day: string
}): SessionWords => {
  const { pack, mined, intensity, day } = input
  const words: Words = {}

  for (const word of Object.values(input.words)) {
    const isStale =
      word.state === 'known' &&
      word.lastSeen !== null &&
      daysBetween(word.lastSeen, day) >= REFRESH_DAYS

    words[word.id] = isStale
      ? {
          ...word,
          state: 'familiar',
          sessionsSeen: KNOWN_SESSIONS - 1,
          interval: REVIEW_DAYS[0],
          due: null,
        }
      : word
  }

  const isActive = (word: Word): boolean =>
    word.state === 'new' || word.state === 'learning'
  const room = ACTIVE_CAP[intensity] - Object.values(words).filter(isActive).length
  const fresh = Math.max(0, Math.min(NEW_PER_SESSION[intensity], room))
  const candidates = (pack?.words ?? [])
    .filter(entry => words[idOf(entry.native)] === undefined)
    .map((entry, order) => ({
      entry,
      order,
      score: typed(mined, headOf(entry.native)),
    }))
    .sort((a, b) => b.score - a.score || a.order - b.order)

  for (const { entry } of candidates.slice(0, fresh)) {
    const word = fromPack(entry)
    words[word.id] = word
  }

  const all = Object.values(words)
  const heads = new Set([
    ...all.map(word => headOf(word.id)),
    ...(pack?.words ?? []).map(entry => headOf(entry.native)),
    ...(pack?.keep ?? []).map(term => term.toLowerCase()),
  ])

  return {
    words,
    stage: stageOf(words),
    // Words already under way come before ones never shown.
    glossAlways: all
      .filter(isActive)
      .sort((a, b) => b.sessionsSeen - a.sessionsSeen)
      .slice(0, ACTIVE_CAP[intensity]),
    glossFirst: all
      .filter(word => word.state === 'familiar')
      .sort(byDue)
      .slice(0, FAMILIAR_LISTED),
    bare: all
      .filter(word => word.state === 'known')
      .sort(byDue)
      .slice(0, KNOWN_LISTED),
    review: all
      .filter(word => isDue(word, day))
      .sort(byDue)
      .slice(0, REVIEW_LISTED),
    mined: Object.entries(mined)
      .filter(([word, count]) => count >= MINED_MIN && !heads.has(word))
      .sort((a, b) => b[1] - a[1])
      .slice(0, MINED_LISTED)
      .map(([word]) => word),
  }
}

const promote = (word: Word): Word => {
  if (word.state === 'new' && word.sessionsSeen >= LEARNING_SESSIONS) {
    return { ...word, state: 'learning' }
  }

  if (
    word.state === 'learning' &&
    word.sessionsSeen >= FAMILIAR_SESSIONS &&
    word.daysSeen.length >= FAMILIAR_DAYS
  ) {
    return { ...word, state: 'familiar' }
  }

  if (word.state === 'familiar' && word.sessionsSeen >= KNOWN_SESSIONS) {
    return { ...word, state: 'known' }
  }

  return word
}

/**
 * Records that a reply showed these words. A word counts once per session
 * (`seen` holds the ids already counted), and moves up at most one state.
 * Met when it was due, or for the first time, it also moves up the review
 * schedule; met early, it keeps the day it was due back.
 */
export const see = (
  words: Words,
  ids: readonly string[],
  seen: readonly string[],
  day: string,
): Words => {
  const next: Words = { ...words }

  for (const id of new Set(ids)) {
    const word = next[id]

    if (word === undefined) {
      continue
    }

    if (seen.includes(id)) {
      next[id] = { ...word, lastSeen: day }
      continue
    }

    const daysSeen = word.daysSeen.includes(day)
      ? word.daysSeen
      : [...word.daysSeen, day].slice(-DAYS_KEPT)

    const counted = promote({
      ...word,
      sessionsSeen: word.sessionsSeen + 1,
      daysSeen,
      lastSeen: day,
    })
    const isReview = word.sessionsSeen === 0 || isDue(word, day)

    next[id] = isReview ? reschedule(counted, intervalOf(word), day) : counted
  }

  return next
}

/**
 * The person used the word themselves: it is known, and comes back two
 * steps later than it would have.
 */
export const produce = (words: Words, id: string, day: string): Words => {
  const word = words[id]

  return word === undefined
    ? words
    : {
        ...words,
        [id]: reschedule(
          {
            ...word,
            state: 'known',
            produced: word.produced + 1,
            lastSeen: day,
          },
          intervalOf(word),
          day,
          2,
        ),
      }
}

/**
 * The person asked what the word means: it drops one state, and its review
 * schedule starts over, due now.
 */
export const confuse = (words: Words, id: string): Words => {
  const held = words[id]

  if (held === undefined) {
    return words
  }

  const word: Word = { ...held, interval: 0, due: null }
  const confusions = word.confusions + 1

  if (word.state === 'known') {
    return {
      ...words,
      [id]: { ...word, confusions, state: 'familiar', sessionsSeen: FAMILIAR_SESSIONS },
    }
  }

  if (word.state === 'familiar') {
    return {
      ...words,
      [id]: { ...word, confusions, state: 'learning', sessionsSeen: LEARNING_SESSIONS },
    }
  }

  return { ...words, [id]: { ...word, confusions } }
}

/**
 * Takes in a word the model introduced with a gloss of its own, when it is
 * short enough to be a word and not a sentence. Returns the words unchanged
 * when it is not, or when the meaning is already held.
 */
export const adopt = (words: Words, gloss: Phrase): Words => {
  const id = idOf(gloss.native)
  const seq = tokens(gloss.target)
  const adopted = Object.values(words).filter(w => w.source === 'model').length
  const isWord = seq.length >= 1 && seq.length <= 3 && id.length <= 40

  if (!isWord || words[id] !== undefined || adopted >= ADOPTED_CAP) {
    return words
  }

  const whole = gloss.target.toLowerCase()
  const forms = seq.length > 1 ? [whole, seq.slice(1).join(' ')] : [whole]

  return {
    ...words,
    [id]: {
      id,
      target: gloss.target,
      forms,
      ...(gloss.reading === undefined ? {} : { reading: gloss.reading }),
      source: 'model',
      state: 'new',
      sessionsSeen: 0,
      daysSeen: [],
      produced: 0,
      confusions: 0,
      lastSeen: null,
    },
  }
}
