import { NEW_PER_SESSION, STAGE_NAMES } from './constants'
import type { Pack, Settings, Word } from './model'
import type { SessionWords } from './schedule'

const pair = (word: Word): string =>
  word.reading === undefined
    ? `${word.target} = ${word.id}`
    : `${word.target} (${word.reading}) = ${word.id}`

const STAGE_RULES = [
  'Use at most 2 {language} words in a whole reply, and none in most short replies. Choose single words: a greeting, yes or no, thanks, "done", a simple noun. Every one is glossed.',
  'Use about one {language} word for every two sentences of your own prose. Keep to single words, mostly nouns and simple verbs.',
  'Use {language} words freely for single words, and write routine moments as one short whole {language} sentence, glossed as a phrase: starting, finishing, counting things, saying what comes next. At most 2 such sentences per reply.',
  'Write routine conversation in short {language} sentences. Once per reply at most, you may ask one simple, low-stakes question in {language} (never one whose answer decides anything about the work); accept an answer in either language.',
  'Write your conversational prose mostly in {language}, in short clear sentences. Switch to {native} for technical precision, and for everything under "Never change these".',
] as const

/**
 * What the model is told: the rules that cannot bend, how to weave at this
 * stage, and this session's words. Built once per session and attached to a
 * prompt as it is, so the conversation's prompt cache holds.
 */
export const buildLesson = (input: {
  settings: Settings
  pack: Pack | null
  session: SessionWords
}): string => {
  const { settings, pack, session } = input
  const { language, native, intensity } = settings
  const { stage, glossAlways, glossFirst, bare, review, mined } = session
  const rule = (STAGE_RULES[stage - 1] ?? STAGE_RULES[0])
    .replaceAll('{language}', language)
    .replaceAll('{native}', native)
  const sample = glossAlways[0]
  const hasReadings = sample?.reading !== undefined
  const example =
    sample === undefined
      ? '*parola* (word)'
      : sample.reading === undefined
        ? `*${sample.target}* (${sample.id})`
        : `*${sample.target}* (${sample.reading}: ${sample.id})`
  const lines = [
    '# Language immersion',
    '',
    '(From the Immersion plugin, which this person installed and can pause with /immersion pause.)',
    '',
    `The person you are working with is learning ${language} by immersion and has asked for it to be woven into your side of this conversation. Their own language is ${native}. Current stage: ${stage} (${STAGE_NAMES[stage - 1] ?? STAGE_NAMES[0]}).`,
    '',
    '## Never change these',
    `- Anything you produce for use stays entirely in ${native}: code, code comments, commit messages, file contents, documents, messages to other people, prompts to subagents, tool inputs.`,
    '- Never alter anything copyable, even inside a sentence: commands, paths, identifiers, error text, numbers, quoted output, anything in backticks or a code block.',
    `- Write in ${native} only, with no ${language} at all, whenever you ask for confirmation or approval, describe a destructive or irreversible action, report a failure or a risk, give a security warning, or put a decision to the person.`,
    `- If the person seems rushed or stressed, or is handling an urgent problem, use ${native} only for that reply.`,
    ...(pack && pack.keep.length > 0
      ? [
          `- Never translate these terms; ${language} speakers use them as they are: ${pack.keep.join(', ')}.`,
        ]
      : []),
    '',
    '## How to weave',
    `- ${rule}`,
    '- Weave only into your own conversational prose: status updates, summaries, transitions, small talk. Headings, lists of options and anything the person will act on stay as they are.',
    hasReadings
      ? `- A new word is written in its own script, in italics, followed in parentheses by its reading, a colon and its meaning, exactly like this: ${example}. Use this format and no other. The readings are given in parentheses in the lists below.`
      : `- A new word is written in italics followed by its meaning in parentheses, exactly like this: ${example}. Use this format and no other.`,
    '- A word listed as "bare" below is written plain, with no italics and no meaning.',
    `- Use correct ${language}: real articles, plurals and verb forms, never a word of ${native} given a foreign ending. If a word does not fit the sentence grammatically, leave the sentence in ${native}.`,
    `- Prefer repeating this session's words over introducing others. You may introduce a word that is not listed only when it is among the most common words of ${language} and fits naturally; gloss it.`,
    `- If the person asks what a word of ${language} means, answer briefly in ${native}.`,
    '- Do not mention this lesson, these rules or the person\'s progress unless they ask.',
    '',
    "## This session's words",
  ]

  if (glossAlways.length + glossFirst.length + bare.length === 0) {
    lines.push(
      `No word list is set for ${language} yet. Choose ${NEW_PER_SESSION[intensity]} of its most common everyday words that fit this conversation, gloss them every time, and keep reusing those same words for the whole session.`,
    )
  }

  if (glossAlways.length > 0) {
    lines.push(`Gloss every time: ${glossAlways.map(pair).join('; ')}`)
  }

  if (glossFirst.length > 0) {
    lines.push(
      `Gloss on first use in this conversation, then bare: ${glossFirst.map(pair).join('; ')}`,
    )
  }

  if (bare.length > 0) {
    lines.push(`Bare: ${bare.map(pair).join('; ')}`)
  }

  if (review.length > 0) {
    lines.push(
      `Due for review today, longest overdue first: ${review.map(pair).join('; ')}. Bring each of these back once in this conversation where it fits, written as its list above says, before reaching for other words.`,
    )
  }

  if (mined.length > 0) {
    lines.push(
      `Words the person uses often that have no translation yet; translate and gloss one when it fits: ${mined.join(', ')}`,
    )
  }

  return lines.join('\n')
}
