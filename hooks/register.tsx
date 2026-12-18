import { atom, read, update } from 'claude-code'
import type { EngineInterface, PluginOptions, Register, Timer } from 'claude-code'

import { cardLine, deckOf } from '../core/cards'
import {
  ADOPTED_PER_REPLY,
  CARD_MS,
  CARD_TICKS,
  REMIND_EVERY,
  STAGE_NAMES,
} from '../core/constants'
import { ENGLISH } from '../core/english'
import {
  findByTarget,
  isLatinText,
  mentioned,
  parseGlosses,
} from '../core/gloss'
import { buildLesson } from '../core/lesson'
import type { Intensity, Settings, Word, Words } from '../core/model'
import { markKnown, place, placementSample } from '../core/placement'
import type { SessionWords } from '../core/schedule'
import {
  adopt,
  confuse,
  dayOf,
  fromPack,
  isDue,
  planWords,
  produce,
  see,
} from '../core/schedule'
import { headOf, isAsking, mine, tokens } from '../core/text'
import { LANGUAGES, languageKey, nameOf, packFor } from '../packs/index'
import type { Phrase, Plan, SpinnerKind } from '../types'

const plan = atom({ plugin: 'immersion', key: 'plan' } as const, null)

// The flashcard on show. It is drawn only while Claude works, so the last
// one stays here between turns and the next turn starts on the one after.
const card = atom({ plugin: 'immersion', key: 'card' } as const, null)

const INTENSITIES: readonly Intensity[] = ['gentle', 'steady', 'bold']

/** What the turn is doing, as the spinner says it, to the kind of verb shown. */
const KIND: Record<string, SpinnerKind> = {
  thinking: 'thinking',
  requesting: 'waiting',
  responding: 'writing',
  'tool-input': 'working',
  'tool-use': 'working',
}

/** Where a prompt comes from when a person wrote it. */
const PEOPLE = new Set(['composer', 'bridge', 'sdk'])

/** Spinner words that carry no information of their own on the desktop. */
const GENERIC = new Set(['Working', 'Thinking'])

const PAUSED =
  'Language immersion is paused (the Immersion plugin, at this person\'s request): from now on write only in their own language, with no woven words, until a new lesson arrives.'

const HELP = [
  '/immersion                  where you are and this session\'s words',
  '/immersion pause | resume   stop or restart everything, spinner included',
  '/immersion words            every word, by how well you know it',
  '/immersion intensity <gentle|steady|bold>',
  '/immersion language <name>  progress is kept per language; alone, lists them',
  '/immersion placement        a quick check that skips words you already know',
  '/immersion know <word>      mark one word as known',
  '/immersion forget <word>    send a word back to the start',
  '/immersion cards <on|off>   flashcards above the prompt while Claude works',
  '/immersion echo <on|off>    the spinner\'s verb in your own language as well',
  '/immersion mining <on|off>  whether the words you type are counted',
  '/immersion reset confirm    clear progress for the current language',
].join('\n')

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const textOf = (value: unknown, fallback: string): string =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback

const isIntensity = (value: string): value is Intensity =>
  INTENSITIES.some(one => one === value)

/**
 * Reads a key, applies a change and writes it back only while the key still
 * stands where it was read, since several sessions share the store. A change
 * that returns undefined writes nothing.
 */
const mutate = async <T,>(
  $: EngineInterface,
  key: string,
  initial: T,
  change: (held: T) => T | undefined,
): Promise<void> => {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const held = await $.store.get(key, { isVersioned: true })
    const changed = change(isRecord(held.value) ? (held.value as T) : initial)

    if (changed === undefined) {
      return
    }

    const { isSet } = await $.store.set(key, changed, {
      ifVersion: held.version,
    })

    if (isSet) {
      return
    }
  }
}

const settingsOf = async (
  $: EngineInterface,
  options: PluginOptions,
): Promise<Settings> => {
  const held = await $.store.get('settings')
  const saved = isRecord(held) ? held : {}
  const intensity = textOf(saved.intensity, textOf(options.intensity, 'steady'))

  return {
    // "Deutsch", "de" and "German" are one language.
    language: nameOf(textOf(saved.language, textOf(options.language, 'Italian'))),
    native: textOf(options.native, 'English'),
    intensity: isIntensity(intensity) ? intensity : 'steady',
    isPaused: saved.isPaused === true,
    isMining: saved.isMining !== false,
    hasCards: saved.hasCards !== false,
    hasEcho: saved.hasEcho !== false,
  }
}

// The leading tag changes with the plan's fields, so a plan an earlier
// version of this file kept through a reload is made again.
const basisOf = (settings: Settings): string =>
  [
    'plan-5',
    settings.language,
    settings.native,
    settings.intensity,
    settings.hasCards ? 'cards' : 'tips',
    settings.hasEcho ? 'echo' : 'bare',
  ].join('|')

const wordsOf = async ($: EngineInterface, language: string): Promise<Words> => {
  const held = await $.store.get(`words:${languageKey(language)}`)

  return isRecord(held) ? (held as Words) : {}
}

/**
 * What the terminal spinner's tip shows: an example sentence for each word
 * in play. The word itself is shown with its meaning only when flashcards
 * are off, since a flashcard asks for exactly that.
 */
const tipsOf = (
  session: SessionWords,
  language: string,
  hasCards: boolean,
): Phrase[] => {
  const examples = new Map(
    (packFor(language)?.words ?? []).map(entry => [
      entry.native.toLowerCase(),
      entry.example,
    ]),
  )

  return session.glossAlways.flatMap(word => {
    const example = examples.get(word.id)

    if (hasCards) {
      return example ? [example] : []
    }

    const own: Phrase =
      word.reading === undefined
        ? { target: word.target, native: word.id }
        : { target: word.target, native: word.id, reading: word.reading }

    return example ? [own, example] : [own]
  })
}

/**
 * Chooses this session's words and builds its lesson, once: the text then
 * stays the same for the whole session, and waits to go out with a prompt.
 */
const makePlan = async (
  $: EngineInterface,
  options: PluginOptions,
): Promise<Plan> => {
  const settings = await settingsOf($, options)
  const key = languageKey(settings.language)
  const pack = packFor(settings.language)
  const day = dayOf(await $.clock.now())
  const mined = await $.store.get('mined')
  const made: { session?: SessionWords } = {}

  await mutate<Words>($, `words:${key}`, {}, held => {
    made.session = planWords({
      words: held,
      pack,
      mined: isRecord(mined) ? (mined as Record<string, number>) : {},
      intensity: settings.intensity,
      day,
    })

    return made.session.words
  })

  const session =
    made.session ??
    planWords({ words: {}, pack, mined: {}, intensity: settings.intensity, day })
  const sessions: { count: number } = { count: 1 }

  await mutate<{ count: number }>($, `sessions:${key}`, { count: 0 }, held => {
    sessions.count = (Number(held.count) || 0) + 1

    return { count: sessions.count }
  })

  const lessonText = buildLesson({ settings, pack, session })
  const made_: Plan = {
    basis: basisOf(settings),
    language: settings.language,
    isPaused: settings.isPaused,
    isMining: settings.isMining,
    stage: session.stage,
    lessonText,
    pending: settings.isPaused ? null : lessonText,
    prompts: 0,
    seen: [],
    day,
    tipLabel: pack?.tipLabel ?? settings.language,
    tips: tipsOf(session, settings.language, settings.hasCards),
    tipIndex: 0,
    cards: deckOf(session),
    hasCards: settings.hasCards,
    spinner: pack?.spinner ?? { thinking: [], working: [], writing: [], waiting: [] },
    hasSpinnerEcho: settings.hasEcho,
  }

  await update($, plan, () => made_)

  return made_
}

/** The session's plan, made if there is none or its settings changed. */
const ensurePlan = async (
  $: EngineInterface,
  options: PluginOptions,
): Promise<Plan> => {
  const held = await read($, plan)
  const settings = await settingsOf($, options)

  return held !== null && held.basis === basisOf(settings)
    ? held
    : makePlan($, options)
}

/** Counts the words a reply showed: glossed ones, and known ones left bare. */
const track = async ($: EngineInterface, answer: string): Promise<void> => {
  const held = await read($, plan)

  if (held === null || held.isPaused) {
    return
  }

  const day = dayOf(await $.clock.now())
  const glosses = parseGlosses(answer)
  const counted: { ids: string[] } = { ids: [] }
  // A glossed word in another script than the language's is an example from
  // some other language, not a word of this one: it is never taken in.
  const pack = packFor(held.language)
  const isLatinPack =
    pack === null ? null : pack.words.every(entry => entry.reading === undefined)
  const isOfLanguage = (target: string): boolean =>
    isLatinPack === null || isLatinText(target) === isLatinPack

  await mutate<Words>($, `words:${languageKey(held.language)}`, {}, stored => {
    let words = stored
    let adopted = 0
    const ids: string[] = []

    for (const gloss of glosses) {
      let word = findByTarget(words, gloss.target)

      if (
        word === undefined &&
        adopted < ADOPTED_PER_REPLY &&
        isOfLanguage(gloss.target)
      ) {
        const grown = adopt(words, gloss)

        if (grown !== words) {
          adopted += 1
          words = grown
          word = findByTarget(words, gloss.target)
        }
      }

      if (word !== undefined) {
        ids.push(word.id)
      }
    }

    const bare = Object.values(words).filter(
      word => word.state === 'familiar' || word.state === 'known',
    )
    ids.push(...mentioned(answer, bare))
    counted.ids = ids

    return ids.length > 0 ? see(words, ids, held.seen, day) : undefined
  })

  await update($, plan, now =>
    now === null
      ? now
      : {
          ...now,
          seen: [...new Set([...now.seen, ...counted.ids])],
          tipIndex: now.tipIndex + 1,
        },
  )
}

/**
 * Reads what the person typed, never changing it: counts their plain words,
 * and notes a target word they used themselves or asked the meaning of.
 */
const observe = async ($: EngineInterface, text: string): Promise<void> => {
  const held = await read($, plan)

  if (held === null || held.isPaused) {
    return
  }

  if (held.isMining) {
    // A taught word typed is not a word of the person's own language, unless
    // it is spelled like one ("das Problem" must not hide "problem").
    const taught = new Set(
      Object.values(await wordsOf($, held.language)).flatMap(word =>
        word.forms
          .flatMap(tokens)
          .filter(token => !ENGLISH.has(token) && token !== headOf(word.id)),
      ),
    )

    await mutate<Record<string, number>>($, 'mined', {}, counts =>
      mine(counts, text, taught),
    )
  }

  const day = dayOf(await $.clock.now())
  const isQuestion = isAsking(text)

  await mutate<Words>($, `words:${languageKey(held.language)}`, {}, stored => {
    const used = mentioned(text, Object.values(stored))

    if (used.length === 0) {
      return undefined
    }

    return used.reduce(
      (words, id) => (isQuestion ? confuse(words, id) : produce(words, id, day)),
      stored,
    )
  })
}

/**
 * What to attach, unseen, to the prompt now entering: the lesson when the
 * model has not been given it (a new session, after a compaction or a
 * resume) or has gone many prompts without it, or the note that it is paused.
 */
const takeNote = async ($: EngineInterface): Promise<string | null> => {
  const held = await read($, plan)

  if (held === null) {
    return null
  }

  const isDue = !held.isPaused && held.prompts + 1 >= REMIND_EVERY
  const note = held.pending ?? (isDue ? held.lessonText : null)

  await update($, plan, now =>
    now === null
      ? now
      : { ...now, pending: null, prompts: note === null ? now.prompts + 1 : 0 },
  )

  return note
}

/** Has the lesson go out again with the next prompt, unless paused. */
const resend = ($: EngineInterface): Promise<unknown> =>
  update($, plan, now =>
    now === null
      ? now
      : { ...now, pending: now.isPaused ? null : now.lessonText },
  )

/** A word and its meaning on one line, with its reading if it has one. */
const shown = (phrase: Phrase): string =>
  phrase.reading === undefined
    ? `${phrase.target} = ${phrase.native}`
    : `${phrase.target} (${phrase.reading}) = ${phrase.native}`

const listed = (words: readonly Word[]): string =>
  words.length === 0
    ? 'none yet'
    : words.map(word => shown({ ...word, native: word.id })).join('; ')

const status = async ($: EngineInterface, now: Plan): Promise<string> => {
  const words = Object.values(await wordsOf($, now.language))
  const count = (state: Word['state']): number =>
    words.filter(word => word.state === state).length
  const active = words.filter(
    word => word.state === 'new' || word.state === 'learning',
  )

  return [
    `Immersion${now.isPaused ? ' (paused)' : ''}: ${now.language}, stage ${now.stage} (${STAGE_NAMES[now.stage - 1] ?? ''}).`,
    `Known ${count('known')}, familiar ${count('familiar')}, in progress ${active.length}. Due for review today: ${words.filter(word => isDue(word, now.day)).length}.`,
    `In progress: ${listed(active)}`,
    '',
    HELP,
  ].join('\n')
}

/**
 * The verb the spinner says now, or null where the line is left as it is:
 * paused, a message in place of the word, or a desktop step that says what
 * it is doing.
 */
const spinnerVerb = async (
  $: EngineInterface,
  props: { word: string; message: string | null; mode: string },
  surface: string,
  turns: number,
): Promise<(Phrase & { hasEcho: boolean }) | null> => {
  const held = await read($, plan)
  const verbs = held === null ? [] : held.spinner[KIND[props.mode] ?? 'working']
  const verb = verbs[turns % Math.max(1, verbs.length)]
  // On the desktop the word often says what the step is doing: keep it.
  const isInformative =
    surface === 'desktop' && props.mode !== 'thinking' && !GENERIC.has(props.word)

  return held === null ||
    held.isPaused ||
    props.message !== null ||
    verb === undefined ||
    isInformative
    ? null
    : { ...verb, hasEcho: held.hasSpinnerEcho }
}

// Turns the flashcards while a turn runs.
let ticker: Timer | undefined

const stopCards = (): void => {
  ticker?.cancel()
  ticker = undefined
}

/**
 * Puts the next flashcard up for the turn now starting, then keeps them
 * turning: a question, its answer, the next question.
 */
const deal = async ($: EngineInterface): Promise<void> => {
  stopCards()

  const held = await read($, plan)
  const count =
    held === null || held.isPaused || !held.hasCards ? 0 : held.cards.length

  if (count === 0) {
    return
  }

  await update($, card, shown => ({
    index: shown === null ? 0 : (shown.index + 1) % count,
    isRevealed: false,
  }))

  let ticks = 0
  const turning = $.clock.every(CARD_MS, () => {
    ticks += 1

    // A turn whose end was never heard does not turn cards for ever.
    if (ticks >= CARD_TICKS) {
      turning.cancel()
    }

    update($, card, shown =>
      shown === null
        ? shown
        : shown.isRevealed
          ? { index: (shown.index + 1) % count, isRevealed: false }
          : { ...shown, isRevealed: true },
    ).catch(() => undefined)
  })

  ticker = turning
}

export const register: Register = (on, options) => {
  // Counts main-loop turns, so a turn keeps one spinner verb.
  let turns = 0
  let tips = 0

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'immersion',
      description: 'Language immersion: status, pause, words, settings',
      argumentHint:
        '[pause|resume|words|placement|know|intensity|language|cards|echo|forget|mining|reset]',
    })
    await ensurePlan($, options)

    return next(e)
  })

  // A compaction or a /clear takes the lesson out of what the model reads.
  on('session.compact', async ($, e, next) => {
    const compacted = await next(e)

    if (e.agentId === undefined && compacted.skip === undefined) {
      await resend($)
    }

    return compacted
  }).catch(($, e, next) => next(e))

  // Claude Code's own security plugin may pass a compaction on without this
  // plugin's hook above: the classic start-after-compaction is heard as well.
  on('classic.SessionStart', async ($, e, next) => {
    if (e.source === 'compact') {
      await resend($)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') {
      await resend($)
    }

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      turns += 1
      // A turn is never held up by a flashcard.
      await deal($).catch(() => undefined)
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)

    if (e.agentId === undefined) {
      stopCards()
    }

    if (e.agentId === undefined && e.reason === 'answer') {
      await track($, e.answer)
    }

    return done
  })

  on('prompt.submit', async ($, e, next) => {
    // Only what a person wrote: not a task's notice or another session's message.
    const isTyped =
      e.command === undefined &&
      e.isMeta !== true &&
      PEOPLE.has(e.origin.kind)

    if (!isTyped) {
      return next(e)
    }

    // A prompt is never held up by the lesson.
    await observe($, e.text).catch(() => undefined)
    const note = await takeNote($).catch(() => null)

    // The lesson rides beside the prompt, unseen, and what was typed is
    // left as it is.
    return note === null
      ? next(e)
      : next({ ...e, context: [...(e.context ?? []), note] })
  }).catch(($, e, next) => next(e))

  // The spinner says its verb in the language and, in step, the same verb in
  // the person's own: on a line under it in the terminal, and beside it where
  // the spinner's row is one line high (the desktop app, VS Code).
  on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
    const verb = await spinnerVerb($, e.props, e.surface, turns)

    if (verb === null) {
      return next(e)
    }

    // A verb in another script keeps its reading beside it.
    const said =
      verb.reading === undefined ? verb.target : `${verb.target} (${verb.reading})`

    if (!verb.hasEcho) {
      return next({ ...e, props: { ...e.props, word: said, suffix: '…' } })
    }

    if (e.surface !== 'terminal') {
      return next({
        ...e,
        props: { ...e.props, word: `${said} · ${verb.native}`, suffix: '…' },
      })
    }

    const line = await next({
      ...e,
      props: { ...e.props, word: said, suffix: '…' },
    })
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="column">
        {line}
        <Box paddingLeft={2}>
          <Text dimColor>{verb.native}…</Text>
        </Box>
      </Box>
    )
  }).catch(async ($, e, next) => {
    // Where a second line cannot be drawn, the meaning rides on the first.
    const verb = await spinnerVerb($, e.props, e.surface, turns).catch(() => null)

    if (verb === null) {
      return next(e)
    }

    const said =
      verb.reading === undefined ? verb.target : `${verb.target} (${verb.reading})`
    const word = verb.hasEcho ? `${said} · ${verb.native}` : said

    return next({ ...e, props: { ...e.props, word, suffix: '…' } })
  })

  on('ui.tip', async ($, e, next) => {
    const held = await read($, plan)
    tips += 1

    // Every third tip stays Claude Code's own.
    if (held === null || held.isPaused || tips % 3 === 0) {
      return next(e)
    }

    const tip = held.tips[(held.tipIndex + tips) % Math.max(1, held.tips.length)]

    return tip === undefined
      ? next(e)
      : {
          id: 'immersion.word',
          label: held.tipLabel,
          text: shown(tip),
        }
  })

  // A row above the prompt while Claude works: a flashcard, on every
  // surface. With flashcards off it is the tip, where the terminal's spinner
  // does not already show one.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const held = await read($, plan)
    const at = await read($, card)

    if (held === null || held.isPaused || e.props.hasSurvey || !e.props.isWorking) {
      return next(e)
    }

    const flash =
      held.hasCards && at !== null
        ? held.cards[at.index % Math.max(1, held.cards.length)]
        : undefined
    const tip =
      held.hasCards || e.surface === 'terminal'
        ? undefined
        : held.tips[held.tipIndex % Math.max(1, held.tips.length)]
    const line =
      flash !== undefined && at !== null
        ? cardLine(flash, at.isRevealed, held.seen)
        : tip === undefined
          ? undefined
          : shown(tip)

    if (line === undefined) {
      return next(e)
    }

    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box>
        <Text dimColor>
          {held.tipLabel}: {line}
        </Text>
      </Box>
    )
  })

  on('command.run', { command: 'immersion' }, async ($, e) => {
    const [verb = '', ...rest] = e.args.trim().split(/\s+/).filter(Boolean)
    const value = rest.join(' ')
    const save = (change: Record<string, unknown>): Promise<void> =>
      mutate<Record<string, unknown>>($, 'settings', {}, held => ({
        ...held,
        ...change,
      }))
    const say = (text: string) => ({ text, isTextDisplayOnly: true as const })
    const now = await ensurePlan($, options)

    if (verb === '' || verb === 'status') {
      return say(await status($, now))
    }

    if (verb === 'pause' || verb === 'resume') {
      const isPaused = verb === 'pause'
      await save({ isPaused })
      await update($, plan, held => {
        if (held === null) {
          return held
        }

        // Pausing before the lesson ever went out leaves nothing to take back.
        const isUnsent = held.pending === held.lessonText
        const pending = isPaused ? (isUnsent ? null : PAUSED) : held.lessonText

        return { ...held, isPaused, pending }
      })

      return say(
        isPaused
          ? 'Immersion paused: replies and the spinner are back to normal. /immersion resume restarts it.'
          : `Immersion resumed: ${now.language}, stage ${now.stage}.`,
      )
    }

    if (verb === 'words') {
      const words = Object.values(await wordsOf($, now.language))
      const of = (state: Word['state']): string =>
        listed(words.filter(word => word.state === state))

      return say(
        [
          `Known: ${of('known')}`,
          `Familiar: ${of('familiar')}`,
          `Learning: ${of('learning')}`,
          `New: ${of('new')}`,
        ].join('\n'),
      )
    }

    if (verb === 'intensity') {
      if (!isIntensity(value)) {
        return say('Intensity is gentle, steady or bold.')
      }

      await save({ intensity: value })
      await makePlan($, options)

      return say(`Intensity set to ${value}.`)
    }

    if (verb === 'language') {
      if (value === '') {
        return say(
          [
            `Learning ${now.language}. /immersion language <name> changes it.`,
            `With a word list, spinner and tips: ${LANGUAGES.join(', ')}.`,
            'Any other language works too: Claude then chooses common words itself.',
          ].join('\n'),
        )
      }

      await save({ language: value })
      const made = await makePlan($, options)

      return say(
        packFor(value) === null
          ? `Now learning ${made.language}. There is no word list for it yet, so Claude chooses common words itself and the spinner stays as it is. With a word list: ${LANGUAGES.join(', ')}.`
          : `Now learning ${made.language}, stage ${made.stage}.`,
      )
    }

    if (verb === 'cards') {
      if (value !== 'on' && value !== 'off') {
        return say('Cards is on or off.')
      }

      await save({ hasCards: value === 'on' })
      await makePlan($, options)

      return say(
        value === 'on'
          ? 'Flashcards on: while Claude works, a word is asked above the prompt and answered a few seconds later.'
          : 'Flashcards off.',
      )
    }

    if (verb === 'echo') {
      if (value !== 'on' && value !== 'off') {
        return say('Echo is on or off.')
      }

      await save({ hasEcho: value === 'on' })
      await makePlan($, options)

      return say(
        value === 'on'
          ? `The spinner shows its verb in ${now.language}, and with it the same in your own language.`
          : `The spinner shows its verb in ${now.language} alone.`,
      )
    }

    if (verb === 'placement') {
      const pack = packFor(now.language)

      if (pack === null) {
        return say(
          `A placement check needs a word list, and ${now.language} has none yet.`,
        )
      }

      const sample = placementSample(pack)
      const numbers = value
        .split(/[\s,]+/)
        .filter(part => /^\d+$/.test(part))
        .map(Number)
        .filter(number => number >= 1 && number <= sample.length)

      if (value !== 'all' && value !== 'none' && numbers.length === 0) {
        return say(
          [
            `Placement check for ${now.language}: which of these could you translate?`,
            '',
            ...sample.map(
              (entry, i) =>
                `${String(i + 1).padStart(2)}. ${entry.reading === undefined ? entry.target : `${entry.target} (${entry.reading})`}`,
            ),
            '',
            'Answer with the numbers you know, like /immersion placement 1 2 5 9, or with all or none.',
            'Where you know all the words asked from one part of the list, or all but one, the rest of that part is taken as known too.',
          ].join('\n'),
        )
      }

      const known = new Set(
        value === 'all' ? sample.map((_, i) => i + 1) : value === 'none' ? [] : numbers,
      )
      const day = dayOf(await $.clock.now())
      const result: { placed: Word[] } = { placed: [] }

      await mutate<Words>($, `words:${languageKey(now.language)}`, {}, held => {
        const placement = place({ words: held, pack, known, day })
        result.placed = placement.placed

        return placement.placed.length > 0 ? placement.words : undefined
      })

      if (result.placed.length === 0) {
        return say('Nothing changed: no new word was marked as known.')
      }

      const made = await makePlan($, options)
      const some = result.placed.slice(0, 40)
      const more = result.placed.length - some.length

      return say(
        [
          `Marked ${result.placed.length} words as known. You are at stage ${made.stage} (${STAGE_NAMES[made.stage - 1] ?? ''}).`,
          `They now appear without a translation: ${listed(some)}${more > 0 ? `; and ${more} more` : ''}`,
          'If Claude uses one you do not know, ask what it means and its translation comes back. /immersion forget <word> sends one back to the start.',
        ].join('\n'),
      )
    }

    if (verb === 'know') {
      const pack = packFor(now.language)
      const day = dayOf(await $.clock.now())
      const found = { target: '' }

      await mutate<Words>($, `words:${languageKey(now.language)}`, {}, held => {
        // A word not yet met can be known too, if the list holds it.
        const all: Words = {
          ...Object.fromEntries(
            (pack?.words ?? []).map(entry => [
              entry.native.toLowerCase(),
              fromPack(entry),
            ]),
          ),
          ...held,
        }
        const word =
          value === '' ? undefined : (findByTarget(all, value) ?? all[value.toLowerCase()])

        if (word === undefined) {
          return undefined
        }

        found.target = word.target

        return { ...held, [word.id]: markKnown(word, day) }
      })

      if (found.target === '') {
        return say(`No word "${value}" in the ${now.language} list.`)
      }

      await makePlan($, options)

      return say(`${found.target} is marked as known, and appears without a translation.`)
    }

    if (verb === 'mining') {
      if (value !== 'on' && value !== 'off') {
        return say('Mining is on or off.')
      }

      const isMining = value === 'on'
      await save({ isMining })
      await update($, plan, held => (held === null ? held : { ...held, isMining }))

      if (!isMining) {
        await $.store.delete('mined')
      }

      return say(
        isMining
          ? 'Counting the plain words you type, to teach your own frequent words first. Only single-word counts are kept.'
          : 'Stopped counting the words you type, and cleared the counts.',
      )
    }

    if (verb === 'forget') {
      const found = { target: '' }

      await mutate<Words>($, `words:${languageKey(now.language)}`, {}, held => {
        const word = findByTarget(held, value) ?? held[value.toLowerCase()]

        if (word === undefined) {
          return undefined
        }

        found.target = word.target

        return { ...held, [word.id]: { ...word, state: 'new', sessionsSeen: 0, daysSeen: [] } }
      })

      return say(
        found.target === ''
          ? `No word "${value}" in your ${now.language} list.`
          : `${found.target} goes back to the start.`,
      )
    }

    if (verb === 'reset') {
      if (value !== 'confirm') {
        return say(
          `This clears all ${now.language} progress and cannot be undone. Run /immersion reset confirm to do it.`,
        )
      }

      await $.store.delete(`words:${languageKey(now.language)}`)
      await $.store.delete(`sessions:${languageKey(now.language)}`)
      await makePlan($, options)

      return say(`${now.language} progress cleared.`)
    }

    return say(HELP)
  })
}
