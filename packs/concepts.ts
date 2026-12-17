import type { Phrase, SpinnerKind } from '../types'
import type { Pack, PackWord } from '../core/model'

/**
 * What every pack teaches, in teaching order (after the person's own
 * frequent words): the street-sign words first, then the nouns and verbs of
 * everyday work. A concept's text is also the word's key in a person's
 * progress, so one is never renamed.
 */
export const CONCEPTS = [
  'yes',
  'thanks',
  'hello',
  'done',
  'here it is',
  'perfect',
  'ready',
  'then',
  'now',
  'also',
  'the work',
  'the error',
  'to check',
  'the change',
  'the problem',
  'please',
  'one moment',
  'the question',
  'new',
  'to find',
  'the result',
  'today',
  'to see',
  'the page',
  'all',
  'to change',
  'the folder',
  'well',
  'to write',
  'the answer',
  'of course',
  'to read',
  'the line',
  'maybe',
  'to try',
  'the step',
  'next',
  'to wait',
  'the example',
  'small',
  'to start',
  'the thing',
  'agreed',
  'to finish',
  'the name',
  'always',
  'to open',
  'the list',
  'easy',
  'to search',
  'the word',
  'before',
  'after',
  'to add',
  'the code',
  'big',
  'to use',
  'the project',
  'again',
  'to think',
  'the part',
  'important',
  'to look',
  'the day',
  'already',
  'to close',
  'the solution',
  'right',
  'wrong',
  'to remove',
  'the number',
  'here',
  'to save',
  'the update',
  'fast',
  'to work',
  'the message',
  'together',
  'to help',
  'the help',
  'because',
  'the choice',
  'difficult',
  'to understand',
  'the detail',
  'when',
  'the way',
  'last',
  'to know',
  'the version',
  'without',
  'the task',
  'same',
  'the tool',
  'every',
  'the key',
  'other',
  'the search',
  'immediately',
  'the beginning',
  'never',
  'the button',
  'tomorrow',
  'the window',
  'good',
  'the image',
  'a lot',
  'the user',
  'almost',
  'the place',
  'the data',
  "let's see",
  "let's go",
  "I'm done",
  'I understand',
  'all good',
  'good morning',
  "you're welcome",
  'sorry',
  'careful',
] as const

export type Concept = (typeof CONCEPTS)[number]

/** Terms developers leave in English in nearly every language. */
export const CORE_KEEP = [
  'commit',
  'branch',
  'merge',
  'pull request',
  'API',
  'token',
  'plugin',
  'framework',
  'bug',
  'test',
  'script',
  'web',
]

/**
 * A pack as it is written. A word is one string:
 * `target|form|form;reading`.
 *
 * - `target` is how the word is shown, with its article where natural.
 * - The forms are what is looked for in text. With none, the target is the
 *   one form. A word spelled like an English word lists only forms that carry
 *   an article ("el error"), so it is never mistaken for the English one.
 * - `reading`, after a semicolon, is the romanization of a word in another
 *   script.
 *
 * A concept a language has no clean word for, or shares with another
 * concept, is left out.
 */
export type PackSource = {
  language: string
  /** Other names the language is asked for by, lowercase. */
  aliases: string[]
  tipLabel: string
  words: Partial<Record<Concept, string>>
  /** A short sentence using the word: [sentence, its meaning]. */
  examples?: Partial<Record<Concept, [string, string]>>
  /** Terms left in English, beyond CORE_KEEP. */
  keep?: string[]
  /** [verb, its meaning, its reading if in another script]. */
  spinner: Record<SpinnerKind, [string, string, string?][]>
}

const phraseOf = ([target, native, reading]: [string, string, string?]): Phrase =>
  reading === undefined ? { target, native } : { target, native, reading }

export const makePack = (source: PackSource): Pack => {
  const words: PackWord[] = []

  for (const concept of CONCEPTS) {
    const row = source.words[concept]

    if (row === undefined) {
      continue
    }

    const [main = '', reading] = row.split(';')
    const [target = '', ...forms] = main.split('|')
    const example = source.examples?.[concept]

    words.push({
      native: concept,
      target,
      forms: forms.length > 0 ? forms : [target],
      ...(reading === undefined ? {} : { reading }),
      ...(example === undefined
        ? {}
        : { example: { target: example[0], native: example[1] } }),
    })
  }

  return {
    language: source.language,
    aliases: source.aliases,
    tipLabel: source.tipLabel,
    words,
    keep: [...CORE_KEEP, ...(source.keep ?? [])],
    spinner: {
      thinking: source.spinner.thinking.map(phraseOf),
      working: source.spinner.working.map(phraseOf),
      writing: source.spinner.writing.map(phraseOf),
      waiting: source.spinner.waiting.map(phraseOf),
    },
  }
}
