import { expect, test } from 'claude-code/testing'

import { cardLine, deckOf } from '../core/cards'
import {
  PLACEMENT_BAND,
  PLACEMENT_PICKS,
  REVIEW_DAYS,
  REVIEW_LISTED,
} from '../core/constants'
import { buildLesson } from '../core/lesson'
import type { Settings, Word, Words } from '../core/model'
import { markKnown, place, placementSample } from '../core/placement'
import { confuse, isDue, planWords, produce, see } from '../core/schedule'
import { italian } from '../packs/it'
import { japanese } from '../packs/ja'

const SETTINGS: Settings = {
  language: 'Italian',
  native: 'English',
  intensity: 'steady',
  isPaused: false,
  isMining: true,
  hasCards: true,
  hasEcho: true,
}

const word = (id: string, target: string, over: Partial<Word> = {}): Word => ({
  id,
  target,
  forms: [target],
  source: 'pack',
  state: 'new',
  sessionsSeen: 0,
  daysSeen: [],
  produced: 0,
  confusions: 0,
  lastSeen: null,
  ...over,
})

const day = (n: number): string => `2026-01-${String(n).padStart(2, '0')}`

/** One session on a day in which a reply shows the word. */
const meet = (words: Words, id: string, on: number): Words => see(words, [id], [], day(on))

const plan = (words: Words, on: number) =>
  planWords({ words, pack: null, mined: {}, intensity: 'steady', day: day(on) })

test('a word comes back after a day, then at widening gaps', () => {
  let words: Words = { done: word('done', 'fatto') }

  expect(isDue(words.done as Word, day(1))).toBe(false)

  words = meet(words, 'done', 1)
  expect(words.done).toMatchObject({ interval: 1, due: day(2) })
  expect(isDue(words.done as Word, day(1))).toBe(false)
  expect(isDue(words.done as Word, day(2))).toBe(true)

  words = meet(words, 'done', 2)
  expect(words.done).toMatchObject({ interval: 3, due: day(5) })

  words = meet(words, 'done', 5)
  expect(words.done).toMatchObject({ interval: 7, due: day(12) })

  words = meet(words, 'done', 20)
  expect(words.done).toMatchObject({ interval: 16, due: '2026-02-05' })
})

test('met before it is due, a word keeps its day; twice in a day counts once', () => {
  let words: Words = { done: word('done', 'fatto') }

  words = meet(words, 'done', 1)
  words = meet(words, 'done', 1)
  expect(words.done).toMatchObject({ interval: 1, due: day(2), sessionsSeen: 2 })

  words = meet(meet(words, 'done', 2), 'done', 3)
  expect(words.done).toMatchObject({ interval: 3, due: day(5), sessionsSeen: 4 })
})

test('the longest gap is the last one', () => {
  const last = REVIEW_DAYS[REVIEW_DAYS.length - 1] ?? 0
  const words = meet({ done: word('done', 'fatto', { sessionsSeen: 9, interval: last, due: day(1) }) }, 'done', 1)

  expect(words.done?.interval).toBe(last)
})

test('asking what a word means brings it back at once, from the start', () => {
  const held = word('done', 'fatto', {
    state: 'known',
    sessionsSeen: 9,
    interval: 35,
    due: '2026-03-01',
  })
  let words = confuse({ done: held }, 'done')

  expect(words.done).toMatchObject({ state: 'familiar', interval: 0, due: null })
  expect(isDue(words.done as Word, day(1))).toBe(true)

  words = meet(words, 'done', 1)
  expect(words.done).toMatchObject({ interval: 1, due: day(2) })
})

test('a word the person uses themselves skips ahead', () => {
  const words = produce({ hello: word('hello', 'ciao', { interval: 1, due: day(2) }) }, 'hello', day(2))

  expect(words.hello).toMatchObject({ state: 'known', interval: 7, due: day(9) })
})

test('a record kept before words had a schedule is due, and joins it', () => {
  const old = word('done', 'fatto', { state: 'known', sessionsSeen: 9, lastSeen: day(1) })

  expect(isDue(old, day(2))).toBe(true)
  expect(meet({ done: old }, 'done', 2).done).toMatchObject({ interval: 35 })
})

test('a session lists the words due back, longest overdue first', () => {
  const words: Words = {
    a: word('a', 'uno', { state: 'known', sessionsSeen: 9, interval: 16, due: day(3) }),
    b: word('b', 'due', { state: 'familiar', sessionsSeen: 5, interval: 7, due: day(1) }),
    c: word('c', 'tre', { state: 'known', sessionsSeen: 9, interval: 16, due: day(20) }),
    d: word('d', 'quattro', { state: 'learning', sessionsSeen: 2, interval: 1, due: day(4) }),
    e: word('e', 'cinque'),
  }
  const session = plan(words, 5)

  expect(session.review.map(one => one.id)).toEqual(['b', 'a', 'd'])
  // Known words are still all listed, the one due first.
  expect(session.bare.map(one => one.id)).toEqual(['a', 'c'])

  const lesson = buildLesson({ settings: SETTINGS, pack: null, session })

  expect(lesson).toContain('Due for review today, longest overdue first: due = b; uno = a; quattro = d.')
  expect(buildLesson({ settings: SETTINGS, pack: null, session: plan(words, 1) })).toContain('Due for review today, longest overdue first: due = b.')
  expect(buildLesson({ settings: SETTINGS, pack: null, session: plan({ e: word('e', 'cinque') }, 1) })).not.toContain('Due for review')
})

test('no more words are asked back in a session than fit', () => {
  const words: Words = Object.fromEntries(
    Array.from({ length: 20 }, (_, i) => {
      const one = word(`w${i}`, `parola${i}`, {
        state: 'known',
        sessionsSeen: 9,
        interval: 16,
        due: day(1),
      })

      return [one.id, one]
    }),
  )

  expect(plan(words, 2).review.length).toBe(REVIEW_LISTED)
})

test('a placement check asks a few words from each part of the list', () => {
  const sample = placementSample(italian)
  const bands = Math.ceil(italian.words.length / PLACEMENT_BAND)

  expect(sample.length).toBe(bands * PLACEMENT_PICKS.length)
  expect(sample[0]).toBe(italian.words[PLACEMENT_PICKS[0]])
  expect(sample[PLACEMENT_PICKS.length]).toBe(italian.words[PLACEMENT_BAND + PLACEMENT_PICKS[0]])
  // A shorter list still has every part asked about.
  expect(placementSample(japanese).length).toBeGreaterThanOrEqual(20)
})

test('placement marks what the person knows, and a part they know nearly all of', () => {
  const sample = placementSample(italian)
  const at = (known: number[], words: Words = {}) =>
    place({ words, pack: italian, known: new Set(known), day: day(1) })

  expect(at([]).placed).toEqual([])
  expect(at(sample.map((_, i) => i + 1)).placed.length).toBe(italian.words.length)

  // One of four: that word alone.
  expect(at([2]).placed.map(one => one.id)).toEqual([sample[1]?.native])

  // Three of four in the first part: all of it but the one missed.
  const first = at([1, 2, 4]).placed.map(one => one.id)

  expect(first.length).toBe(PLACEMENT_BAND - 1)
  expect(first).not.toContain(sample[2]?.native)
  expect(first).toContain(italian.words[0]?.native)

  // Two of four: those two alone.
  expect(at([1, 2]).placed.length).toBe(2)
})

test('a placed word is known, due at once, and one already known is left alone', () => {
  const known = word('yes', 'sì', { state: 'known', sessionsSeen: 12, interval: 35, due: '2026-03-01' })
  const sample = placementSample(italian)
  const { words, placed } = place({
    words: { yes: known },
    pack: italian,
    known: new Set(sample.map((_, i) => i + 1)),
    day: day(1),
  })

  expect(words.yes).toBe(known)
  expect(placed.length).toBe(italian.words.length - 1)
  expect(words.thanks).toMatchObject({ state: 'known', due: day(1), target: 'grazie' })
  expect(isDue(words.thanks as Word, day(1))).toBe(true)
  expect(plan(words, 1).stage).toBe(3)
  expect(markKnown(word('done', 'fatto', { sessionsSeen: 20 }), day(1)).sessionsSeen).toBe(20)
})

test('a flashcard asks for the meaning, or from it once the word is familiar', () => {
  const words: Words = {
    a: word('yes', 'sì'),
    b: word('done', 'fatto', { state: 'learning', sessionsSeen: 2, interval: 1, due: day(9) }),
    c: word('thanks', 'grazie', { state: 'familiar', sessionsSeen: 5, interval: 7, due: day(1) }),
    d: word('problem', '問題', { reading: 'mondai', state: 'learning', sessionsSeen: 2, due: day(9) }),
  }
  const deck = deckOf(plan(Object.fromEntries(Object.values(words).map(one => [one.id, one])), 2))
  const card = (id: string) => deck.find(one => one.id === id) ?? deck[0]

  // The word due back comes first, and each word has one card.
  expect(deck.map(one => one.id)).toEqual(['thanks', 'done', 'problem', 'yes'])

  expect(card('done')).toEqual({ id: 'done', question: 'fatto', answer: 'done', isOpen: false })
  expect(card('thanks')).toEqual({ id: 'thanks', question: 'thanks', answer: 'grazie', isOpen: false })
  expect(card('problem')).toMatchObject({ question: '問題 (mondai)', answer: 'problem' })
  expect(card('yes')).toMatchObject({ question: 'sì', isOpen: true })
})

test('a flashcard line hides its answer until it turns, unless the word is unmet', () => {
  const asked = { id: 'done', question: 'fatto', answer: 'done', isOpen: false }
  const open = { ...asked, isOpen: true }

  expect(cardLine(asked, false, [])).toBe('fatto = ?')
  expect(cardLine(asked, true, [])).toBe('fatto = done')
  expect(cardLine(open, false, [])).toBe('fatto = done')
  expect(cardLine(open, false, ['done'])).toBe('fatto = ?')
})
