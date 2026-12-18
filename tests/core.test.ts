import { expect, test } from 'claude-code/testing'

import {
  FAMILIAR_SESSIONS,
  KNOWN_SESSIONS,
  LEARNING_SESSIONS,
  NEW_PER_SESSION,
} from '../core/constants'
import { findByTarget, mentioned, parseGlosses } from '../core/gloss'
import { buildLesson } from '../core/lesson'
import type { Settings, Word, Words } from '../core/model'
import {
  adopt,
  confuse,
  planWords,
  produce,
  see,
  stageOf,
} from '../core/schedule'
import { isAsking, mine } from '../core/text'
import { italian } from '../packs/it'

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

const first = (
  mined: Record<string, number> = {},
  words: Words = {},
  day = '2026-01-05',
) => planWords({ words, pack: italian, mined, intensity: 'steady', day })

test('a gloss is read from prose, never from code or bold text', () => {
  const text = [
    'I fixed the *errore* (error) and it is *fatto* (done).',
    '```js',
    'const a = "*dentro* (inside)"',
    '```',
    'Inline `*codice* (code)` and **bold** (not a gloss) and 2*3*4 (math).',
  ].join('\n')

  expect(parseGlosses(text)).toEqual([
    { target: 'errore', native: 'error' },
    { target: 'fatto', native: 'done' },
  ])
})

test('a glossed target finds its word with or without the article', () => {
  const words = first().words
  const all = planWords({
    words,
    pack: italian,
    mined: { error: 9 },
    intensity: 'bold',
    day: '2026-01-06',
  }).words

  expect(findByTarget(all, "l'errore")?.id).toBe('the error')
  expect(findByTarget(all, 'errori')?.id).toBe('the error')
  expect(findByTarget(all, 'gatto')).toBeUndefined()
})

test('bare words are counted in prose, not in code, and never when ambiguous', () => {
  const words = [
    word('thanks', 'grazie'),
    word('yes', 'sì'),
    word('how', 'come'),
    word('please', 'per favore'),
  ]

  expect(mentioned('Grazie! Yes, come here, per favore.', words)).toEqual([
    'thanks',
    'please',
  ])
  expect(mentioned('Run `grazie` now.', words)).toEqual([])
})

test('a first session introduces the pack\'s first words', () => {
  const session = first()

  expect(session.stage).toBe(1)
  expect(session.glossAlways.map(w => w.target)).toEqual([
    'sì',
    'grazie',
    'ciao',
    'fatto',
  ])
  expect(session.glossAlways).toHaveLength(NEW_PER_SESSION.steady)
})

test('words the person types a lot are taught first', () => {
  const session = first({ error: 12, errors: 3, change: 5, kubernetes: 9, file: 40 })

  expect(session.glossAlways.map(w => w.id).slice(0, 2)).toEqual([
    'the error',
    'the change',
  ])
  // No translation is held for it, and it is not a term kept as it is.
  expect(session.mined).toEqual(['kubernetes'])
})

test('a word moves up with sessions and days, once per session', () => {
  let words: Words = { done: word('done', 'fatto') }

  words = see(words, ['done'], [], '2026-01-01')
  expect(words.done?.state).toBe('new')
  // Seen again in the same session: counted once.
  words = see(words, ['done'], ['done'], '2026-01-01')
  expect(words.done?.sessionsSeen).toBe(1)

  words = see(words, ['done'], [], '2026-01-02')
  expect(words.done?.sessionsSeen).toBe(LEARNING_SESSIONS)
  expect(words.done?.state).toBe('learning')

  words = see(words, ['done'], [], '2026-01-02')
  words = see(words, ['done'], [], '2026-01-02')
  // Enough sessions, but only two distinct days.
  expect(words.done?.sessionsSeen).toBe(FAMILIAR_SESSIONS)
  expect(words.done?.state).toBe('learning')

  words = see(words, ['done'], [], '2026-01-03')
  expect(words.done?.state).toBe('familiar')

  for (let n = words.done?.sessionsSeen ?? 0; n < KNOWN_SESSIONS; n += 1) {
    words = see(words, ['done'], [], '2026-01-04')
  }

  expect(words.done?.state).toBe('known')
})

test('using a word makes it known, asking about it moves it down', () => {
  let words: Words = { done: word('done', 'fatto') }

  words = produce(words, 'done', '2026-01-01')
  expect(words.done?.state).toBe('known')
  words = confuse(words, 'done')
  expect(words.done?.state).toBe('familiar')
  words = confuse(words, 'done')
  expect(words.done?.state).toBe('learning')
  expect(words.done?.confusions).toBe(2)
})

test('a known word unseen for a month comes back for a refresher', () => {
  const words: Words = {
    done: word('done', 'fatto', { state: 'known', lastSeen: '2026-01-01' }),
  }
  const soon = first({}, words, '2026-01-20')
  const late = first({}, words, '2026-03-01')

  expect(soon.bare.map(w => w.id)).toEqual(['done'])
  expect(late.glossFirst.map(w => w.id)).toEqual(['done'])
})

test('the stage follows the number of known words', () => {
  const known = (count: number): Words =>
    Object.fromEntries(
      Array.from({ length: count }, (_, i) => [
        `w${i}`,
        word(`w${i}`, `t${i}`, { state: 'known' }),
      ]),
    )

  expect(stageOf(known(0))).toBe(1)
  expect(stageOf(known(24))).toBe(1)
  expect(stageOf(known(25))).toBe(2)
  expect(stageOf(known(75))).toBe(3)
  expect(stageOf(known(200))).toBe(4)
  expect(stageOf(known(400))).toBe(5)
})

test('a word the model introduced is taken in, a sentence is not', () => {
  const grown = adopt({}, { target: 'il gatto', native: 'The cat' })

  expect(grown['the cat']?.forms).toEqual(['il gatto', 'gatto'])
  expect(grown['the cat']?.source).toBe('model')

  const sentence = { target: 'Ho finito tutto il lavoro oggi', native: 'done' }
  expect(adopt({}, sentence)).toEqual({})
  // A meaning already held is left as it is.
  expect(adopt(grown, { target: 'la gatta', native: 'the cat' })).toBe(grown)
})

test('typed words are counted without code, links, paths or filler', () => {
  const counts = mine(
    {},
    'Please fix the error in `src/error.ts`, see https://example.com/error and C:\\tmp\\error.log. The error is back.',
  )

  expect(counts.error).toBe(2)
  expect(counts.please).toBeUndefined()
  expect(counts.the).toBeUndefined()
  expect(counts.src).toBeUndefined()
  expect(counts.example).toBeUndefined()
  // A word of the language being learned is not one of the person's own.
  expect(mine({}, 'ciao, fix the error', new Set(['ciao']))).toEqual({
    fix: 1,
    error: 1,
  })
})

test('a question about meaning is told from a use', () => {
  expect(isAsking('what does fatto mean?')).toBe(true)
  expect(isAsking("What's poi?")).toBe(true)
  expect(isAsking('grazie, now run the tests')).toBe(false)
})

test('the lesson states the rules, the format and the words', () => {
  const text = buildLesson({ settings: SETTINGS, pack: italian, session: first() })

  expect(text).toContain('## Never change these')
  expect(text).toContain('stays entirely in English')
  expect(text).toContain('exactly like this: *sì* (yes)')
  expect(text).toContain('Gloss every time: sì = yes; grazie = thanks')
  expect(text).toContain('Never translate these terms')
  expect(text).toContain('Use at most 2 Italian words')
})

test('a language with no pack still gets a lesson', () => {
  const session = planWords({
    words: {},
    pack: null,
    mined: {},
    intensity: 'gentle',
    day: '2026-01-05',
  })
  const text = buildLesson({
    settings: { ...SETTINGS, language: 'Welsh', intensity: 'gentle' },
    pack: null,
    session,
  })

  expect(text).toContain('No word list is set for Welsh yet')
  expect(text).toContain('*parola* (word)')
})
