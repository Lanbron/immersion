import { expect, test } from 'claude-code/testing'

import { findByTarget, mentioned, parseGlosses } from '../core/gloss'
import type { Pack, Word, Words } from '../core/model'
import { tokens } from '../core/text'
import { CONCEPTS } from '../packs/concepts'
import { ALL_PACKS, LANGUAGES, languageKey, nameOf, packFor } from '../packs/index'

const KINDS = ['thinking', 'working', 'writing', 'waiting'] as const

// A text with no letter outside the Latin ones.
const isLatin = (text: string): boolean =>
  [...text].every(char => !/\p{L}/u.test(char) || /[\u0041-\u024f\u1e00-\u1eff]/.test(char))

/** Every word of a pack, as a person who knows them all holds them. */
const knownWords = (pack: Pack): Words =>
  Object.fromEntries(
    pack.words.map(entry => {
      const word: Word = {
        id: entry.native.toLowerCase(),
        target: entry.target,
        forms: entry.forms.map(form => form.toLowerCase()),
        ...(entry.reading === undefined ? {} : { reading: entry.reading }),
        source: 'pack',
        state: 'known',
        sessionsSeen: 9,
        daysSeen: [],
        produced: 0,
        confusions: 0,
        lastSeen: null,
      }

      return [word.id, word]
    }),
  )

// Ordinary working English, heavy on the words other languages share.
const ENGLISH_PROSE = [
  'I fixed the error in the code and the test passes now, so the problem is gone.',
  'The last version of the project had a detail wrong in the list of names.',
  'Here is the plan: check the page, then open the folder and read the message.',
  'It was fast and almost perfect, but one moment later the question came back.',
  'Also add a tag for the day, map the data, and die early if the key is absent.',
  'Her son sat in the sedan with a mango and a bra in the bag, sin of all sins.',
  'The solution is simple and important: change the image, save it, and all is well.',
  'A good tool does a lot of work in the same way every time, without a fuss.',
  'Pardon the instant coffee; the dossier and the parties are on the pasta menu.',
  'Listen, the moment I chose to visit the hotel, the attention was total.',
  'We will ship the update when the user can find the button in the window.',
  'Pronto: redo the dag, del the val, and pay attention to the petite piccolo.',
  'The game changer was a quasi grande plan, numero uno, with a leer and a saber.',
].join(' ')

test('a dozen languages each have a full pack', () => {
  expect(ALL_PACKS.length).toBeGreaterThanOrEqual(12)
  expect(new Set(LANGUAGES).size).toBe(ALL_PACKS.length)

  for (const pack of ALL_PACKS) {
    expect(pack.words.length, pack.language).toBeGreaterThanOrEqual(100)
    expect(pack.tipLabel, pack.language).not.toBe('')
    expect(pack.keep.length, pack.language).toBeGreaterThan(5)

    for (const kind of KINDS) {
      expect(pack.spinner[kind].length, `${pack.language} ${kind}`).toBeGreaterThanOrEqual(2)
    }
  }
})

test('a language is found by its name, its own name or its code', () => {
  for (const pack of ALL_PACKS) {
    for (const name of [pack.language, pack.language.toUpperCase(), ...pack.aliases]) {
      expect(packFor(name)?.language, name).toBe(pack.language)
      expect(nameOf(` ${name} `), name).toBe(pack.language)
    }
  }

  // No two languages answer to one name.
  const names = ALL_PACKS.flatMap(pack => [pack.language, ...pack.aliases].map(languageKey))

  expect(new Set(names).size).toBe(names.length)
  expect(packFor('Welsh')).toBe(null)
  expect(nameOf(' Welsh ')).toBe('Welsh')
})

test('a pack teaches each concept once, in the shared order', () => {
  const order = new Map(CONCEPTS.map((concept, i) => [concept as string, i]))

  for (const pack of ALL_PACKS) {
    const places = pack.words.map(entry => order.get(entry.native) ?? -1)

    expect(places.every(place => place >= 0), pack.language).toBe(true)
    expect(places.every((place, i) => i === 0 || place > (places[i - 1] ?? -1)), pack.language).toBe(true)
    // The street-sign words are the first lesson everywhere.
    expect(pack.words.slice(0, 3).map(entry => entry.native), pack.language).toEqual([
      'yes',
      'thanks',
      'hello',
    ])
  }
})

test('no form stands for two words of one pack', () => {
  for (const pack of ALL_PACKS) {
    const owners = new Map<string, string>()

    for (const entry of pack.words) {
      expect(entry.target.trim(), `${pack.language} ${entry.native}`).not.toBe('')
      expect(entry.forms.length, `${pack.language} ${entry.native}`).toBeGreaterThan(0)

      for (const form of new Set([entry.target, ...entry.forms].map(one => tokens(one).join(' ')))) {
        expect(form, `${pack.language} ${entry.native}`).not.toBe('')
        expect(owners.get(form), `${pack.language}: "${form}" is ${entry.native}`).toBe(undefined)
        owners.set(form, entry.native)
      }
    }
  }
})

test('another script carries readings, the Latin one carries none', () => {
  for (const pack of ALL_PACKS) {
    const phrases = [...pack.words, ...KINDS.flatMap(kind => pack.spinner[kind])]

    for (const phrase of phrases) {
      const label = `${pack.language} ${phrase.target}`

      if (isLatin(phrase.target)) {
        expect(phrase.reading, label).toBe(undefined)
      } else {
        expect(phrase.reading ?? '', label).not.toBe('')
        expect(isLatin(phrase.reading ?? ''), label).toBe(true)
      }
    }
  }
})

test('a glossed word is read back as itself in every language', () => {
  for (const pack of ALL_PACKS) {
    const words = knownWords(pack)

    for (const entry of pack.words) {
      const gloss =
        entry.reading === undefined
          ? `*${entry.target}* (${entry.native})`
          : `*${entry.target}* (${entry.reading}: ${entry.native})`
      const [read] = parseGlosses(`Now ${gloss} and on.`)
      const label = `${pack.language} ${gloss}`

      expect(read?.target, label).toBe(entry.target)
      expect(read?.native, label).toBe(entry.native)
      expect(read?.reading, label).toBe(entry.reading)
      expect(findByTarget(words, read?.target ?? '')?.id, label).toBe(entry.native.toLowerCase())
    }
  }
})

test('plain English is never taken for a word of any language', () => {
  for (const pack of ALL_PACKS) {
    expect(mentioned(ENGLISH_PROSE, Object.values(knownWords(pack))), pack.language).toEqual([])
  }
})

test('a word used bare is counted in each script', () => {
  const used = (language: string, text: string): string[] => {
    const pack = packFor(language)

    return pack === null ? [] : mentioned(text, Object.values(knownWords(pack)))
  }

  expect(used('Spanish', 'Gracias, el error ya no está.')).toEqual(['thanks', 'the error'])
  expect(used('German', 'Das Problem ist erledigt, danke!')).toEqual(['thanks', 'done', 'the problem'])
  expect(used('Turkish', 'İşte sonuç, teşekkürler.')).toEqual(['thanks', 'here it is', 'the result'])
  expect(used('Russian', 'Спасибо, ошибку нашёл.')).toEqual(['thanks', 'the error', 'to find'])
  expect(used('Japanese', 'ありがとう、問題を確認しました。')).toEqual(['thanks', 'to check', 'the problem'])
  expect(used('Korean', '감사합니다. 문제를 확인했어요.')).toEqual(['thanks', 'to check', 'the problem'])
  expect(used('Chinese', '谢谢，错误已经修改了。')).toEqual(['thanks', 'the error', 'the change', 'already'])
})
