import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine, MockClock } from 'claude-code/testing'

import { CARD_MS, REMIND_EVERY } from '../core/constants'

const SPINNER = {
  plugin: 'immersion',
  component: 'Spinner',
  requestId: 'main',
  props: { word: 'Sauteing', message: null, suffix: '…', mode: 'thinking' },
} as const

// The row above the prompt, while a turn runs.
const BAND = {
  plugin: 'immersion',
  component: 'AbovePrompt',
  requestId: 'main',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: true,
    maxRows: 10,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const typed = (text: string) =>
  ({ text, wait: true, origin: { kind: 'composer' } }) as const

// Nothing sits beneath the plugin: each hook here stands for the engine.
const start = async ($: Engine, on: On): Promise<MockClock> => {
  mock.store(on)
  const clock = mock.clock(on, { now: Date.UTC(2026, 0, 5) })
  on('command.register', () => ({ value: { command: 'immersion' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  // The engine's end of a prompt: what arrived is what entered.
  on('prompt.submit', (_, e) =>
    e.context ? { text: e.text, context: e.context } : { text: e.text },
  )
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return e.component === 'Spinner' ? (
      <Text>
        {e.props.word}
        {e.props.suffix}
      </Text>
    ) : (
      <Text>engine</Text>
    )
  })

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  return clock
}

const run = async ($: Engine, args: string): Promise<string> =>
  (
    await $.command.run({
      command: 'immersion',
      args,
      origin: { kind: 'composer' },
      presentation: { isFullscreen: false, columns: 80 },
    })
  ).text ?? ''

/** What the model was handed beside a prompt, unseen by the person. */
const submit = async ($: Engine, text: string): Promise<readonly string[]> => {
  const entered = await $.prompt.submit(typed(text))

  expect(entered.text).toBe(text)

  return entered.context ?? []
}

/** Every line of text a drawing shows, top to bottom. */
const lines = async (ui: {
  findAll: (query: { type: 'Text' }) => Promise<{ text?: string }[]>
}): Promise<(string | undefined)[]> =>
  (await ui.findAll({ type: 'Text' })).map(one => one.text)

const answer = ($: Engine, text: string) =>
  $.turn.complete({
    answer: text,
    durationMs: 1,
    isAborted: false,
    turnId: 't1',
    reason: 'answer',
  })

test('the lesson goes out once, beside the first prompt', async ($, on) => {
  await start($, on)

  const [lesson, ...rest] = await submit($, 'hello there')

  expect(rest).toHaveLength(0)
  expect(lesson).toContain('learning Italian by immersion')
  expect(lesson).toContain('Gloss every time: sì = yes; grazie = thanks')
  expect(await submit($, 'and another thing')).toHaveLength(0)
})

test('a long conversation is handed the same lesson again', async ($, on) => {
  await start($, on)

  const [lesson] = await submit($, 'first')
  await answer($, 'All *fatto* (done). I also found a *gatto* (cat).')

  for (let n = 1; n < REMIND_EVERY; n += 1) {
    expect(await submit($, `prompt ${n}`)).toHaveLength(0)
  }

  // Word for word: the session's lesson does not change as words are seen.
  expect(await submit($, 'one more')).toEqual([lesson])
  expect(await submit($, 'and after')).toHaveLength(0)
})

test('pausing tells the model to stop, resuming hands the lesson back', async ($, on) => {
  await start($, on)

  const [lesson] = await submit($, 'hello')

  expect(await run($, 'pause')).toContain('paused')
  expect((await submit($, 'carry on'))[0]).toContain('immersion is paused')
  expect(await submit($, 'still paused')).toHaveLength(0)

  expect(await run($, 'resume')).toContain('resumed')
  expect(await submit($, 'back')).toEqual([lesson])
})

test('paused before the first prompt, nothing is said at all', async ($, on) => {
  await start($, on)
  await run($, 'pause')

  expect(await submit($, 'hello')).toHaveLength(0)
})

test('a notice that no person typed carries no lesson', async ($, on) => {
  await start($, on)

  const notice = await $.prompt.submit({
    text: 'a background task finished',
    wait: true,
    origin: { kind: 'task-notification' },
  })

  expect(notice.context).toBeUndefined()
  // The lesson still waits for what the person types.
  expect(await submit($, 'hello')).toHaveLength(1)
})

test('a reply counts the words it showed and takes in a new one', async ($, on) => {
  await start($, on)
  await submit($, 'hello')
  await answer($, 'All *fatto* (done). I also found a *gatto* (cat) in `*codice* (code)`.')

  const words = await run($, 'words')

  expect(words).toContain('gatto = cat')
  expect(words).not.toContain('codice')
})

test('a word the person types becomes known', async ($, on) => {
  await start($, on)
  await submit($, 'grazie, now run the tests')

  expect(await run($, 'words')).toContain('Known: grazie = thanks')

  await submit($, 'what does grazie mean?')

  expect(await run($, 'words')).toContain('Familiar: grazie = thanks')
})

test('the spinner speaks the language where the word says nothing', async ($, on) => {
  await start($, on)

  // In the terminal: the verb in the language, and under it the same in the
  // person's own.
  const rows = await $.ui.mount({ ...SPINNER, surface: 'terminal' })

  expect(await lines(rows)).toEqual(['Sto pensando…', 'Thinking…'])
  await rows.unmount()

  // Where the spinner's row is one line high, the two share it.
  for (const surface of ['desktop', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...SPINNER, surface })

    expect(await lines(ui)).toEqual(['Sto pensando · Thinking…'])
    await ui.unmount()
  }

  // On the desktop a word that describes the step is kept.
  const step = await $.ui.mount({
    ...SPINNER,
    surface: 'desktop',
    props: { ...SPINNER.props, word: 'Creating notes.md', mode: 'tool-use' },
  })

  expect(await lines(step)).toEqual(['Creating notes.md…'])
  await step.unmount()
})

test('paused, the spinner is left alone', async ($, on) => {
  await start($, on)
  await run($, 'pause')

  const ui = await $.ui.mount({ ...SPINNER, surface: 'terminal' })

  expect(await lines(ui)).toEqual(['Sauteing…'])
  await ui.unmount()
})

test('another language has a lesson with no word list', async ($, on) => {
  await start($, on)

  expect(await run($, 'language Welsh')).toContain('There is no word list for it yet')
  expect((await submit($, 'hello'))[0]).toContain('No word list is set for Welsh yet')
})

test('a language is chosen by any of its names, and keeps one record', async ($, on) => {
  await start($, on)

  expect(await run($, 'language Deutsch')).toContain('Now learning German')
  expect(await run($, 'language')).toContain('Spanish, French, German')
  expect((await submit($, 'hello'))[0]).toContain('danke = thanks')
})

test('another script is taught with its reading, in the lesson and the spinner', async ($, on) => {
  await start($, on)
  await run($, 'language Japanese')

  const [lesson = ''] = await submit($, 'hello')

  expect(lesson).toContain('*はい* (hai: yes)')
  expect(lesson).toContain('ありがとう (arigatō) = thanks')

  const ui = await $.ui.mount({ ...SPINNER, surface: 'terminal' })

  expect(await lines(ui)).toEqual(['考え中 (Kangaechū)…', 'Thinking…'])

  const desk = await $.ui.mount({ ...SPINNER, surface: 'desktop' })

  expect(await lines(desk)).toEqual(['考え中 (Kangaechū) · Thinking…'])
  await desk.unmount()
  await ui.unmount()

  await answer($, '*ありがとう* (arigatō: thanks) for waiting.')

  expect(await run($, 'words')).toContain('ありがとう (arigatō) = thanks')
})

test('a glossed word in another script is not taken into the list', async ($, on) => {
  await start($, on)
  await submit($, 'hello')
  await answer($, 'Japanese shows *問題* (mondai: problem), and here *presto* (soon).')

  const words = await run($, 'words')

  expect(words).toContain('presto = soon')
  expect(words).not.toContain('問題')
  expect(words).not.toContain('mondai')
})

test('a flashcard asks a word already met, then answers it, on every surface', async ($, on) => {
  const clock = await start($, on)

  await submit($, 'hello')
  await answer($, 'It is *fatto* (done), *sì* (yes).')

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    await $.turn.start({ text: 'next', turnId: surface })

    const ui = await $.ui.mount({ ...BAND, surface })
    const line = async () => (await ui.find({ type: 'Text' }))?.text ?? ''
    const asked = await line()

    // A word met in this session is asked; one not yet met is shown whole.
    expect(asked).toMatch(/^Parola: \S+ = (\?|thanks|hello)$/)

    await clock.advance(CARD_MS)
    expect(await line()).toMatch(/^Parola: \S+ = (yes|thanks|hello|done)$/)
    expect((await line()).startsWith(asked.replace(/\?$/, ''))).toBe(true)

    await clock.advance(CARD_MS)
    expect(await line()).not.toBe(asked)

    await ui.unmount()
    await answer($, 'ok')
  }
})

test('the first card of a session asks sì once it has been met', async ($, on) => {
  const clock = await start($, on)

  await submit($, 'hello')
  await $.turn.start({ text: 'one', turnId: 'a' })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const line = async () => (await ui.find({ type: 'Text' }))?.text

  expect(await line()).toBe('Parola: sì = yes')

  await answer($, 'Yes: *sì* (yes).')
  await $.turn.start({ text: 'two', turnId: 'b' })
  expect(await line()).toBe('Parola: grazie = thanks')

  await answer($, 'ok')
  await $.turn.start({ text: 'three', turnId: 'c' })
  // Two cards on, each asked and then answered: round to the first again.
  await clock.advance(CARD_MS * 2 * 2)
  expect(await line()).toBe('Parola: sì = ?')

  await clock.advance(CARD_MS)
  expect(await line()).toBe('Parola: sì = yes')

  // The cards stop with the turn.
  await answer($, 'ok')
  await clock.advance(CARD_MS * 4)
  expect(await line()).toBe('Parola: sì = yes')
  await ui.unmount()
})

test('with flashcards off or immersion paused, the row is left alone', async ($, on) => {
  await start($, on)
  await submit($, 'hello')
  await $.turn.start({ text: 'one', turnId: 'a' })

  const shown = async () => {
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    const text = (await ui.find({ type: 'Text' }))?.text

    await ui.unmount()

    return text
  }

  expect(await shown()).toContain('Parola:')
  expect(await run($, 'cards off')).toContain('Flashcards off')
  await $.turn.start({ text: 'two', turnId: 'b' })
  expect(await shown()).toBe('engine')

  expect(await run($, 'cards on')).toContain('Flashcards on')
  await run($, 'pause')
  await $.turn.start({ text: 'three', turnId: 'c' })
  expect(await shown()).toBe('engine')
})

test('a placement check lists words by number and marks the ones answered', async ($, on) => {
  await start($, on)

  const asked = await run($, 'placement')

  expect(asked).toContain('Placement check for Italian')
  expect(asked).toContain(' 1. grazie')
  expect(asked).toContain('24. ')
  expect(asked).not.toContain('thanks')
  expect(await run($, 'placement none')).toContain('Nothing changed')

  const placed = await run($, 'placement 1, 2 3 4 99')

  expect(placed).toContain('Marked 20 words as known')
  expect(placed).toContain('grazie = thanks')
  expect(await run($, '')).toContain('Known 20,')

  const all = await run($, 'placement all')

  expect(all).toContain('Marked 100 words as known')
  expect(all).toContain('stage 3')

  const [lesson = ''] = await submit($, 'hello')

  expect(lesson).toContain('Current stage: 3')
  expect(lesson).toContain('Bare: ')
  expect(lesson).toContain('Due for review today')
})

test('placement needs a word list', async ($, on) => {
  await start($, on)
  await run($, 'language Welsh')

  expect(await run($, 'placement')).toContain('needs a word list')
})

test('one word can be marked as known, met or not', async ($, on) => {
  await start($, on)

  expect(await run($, 'know il lavoro')).toContain('il lavoro is marked as known')
  expect(await run($, 'know grazie')).toContain('grazie is marked as known')
  expect(await run($, 'know zzz')).toContain('No word "zzz"')

  const words = await run($, 'words')

  expect(words).toMatch(/Known: .*il lavoro = the work/)
  expect(words).toMatch(/Known: .*grazie = thanks/)
})

test('the status says how many words are due back', async ($, on) => {
  const clock = await start($, on)

  await submit($, 'hello')
  await answer($, 'It is *fatto* (done).')
  expect(await run($, '')).toContain('Due for review today: 0.')

  await clock.set(Date.UTC(2026, 0, 6))
  await run($, 'intensity steady')
  expect(await run($, '')).toContain('Due for review today: 1.')
})

test('the two spinner lines change together, and the second can be turned off', async ($, on) => {
  await start($, on)

  const shown = async (mode: 'thinking' | 'tool-use' | 'responding' | 'requesting') => {
    const ui = await $.ui.mount({
      ...SPINNER,
      surface: 'terminal',
      props: { ...SPINNER.props, mode },
    })
    const all = await lines(ui)

    await ui.unmount()

    return all
  }

  expect(await shown('thinking')).toEqual(['Sto pensando…', 'Thinking…'])
  expect(await shown('tool-use')).toEqual(['Sto lavorando…', 'Working…'])
  expect(await shown('responding')).toEqual(['Sto scrivendo…', 'Writing…'])
  expect(await shown('requesting')).toEqual(['Un momento…', 'One moment…'])

  // A new turn brings the next verb, on both lines.
  await $.turn.start({ text: 'next', turnId: 'a' })
  expect(await shown('thinking')).toEqual(['Ci penso…', 'Thinking it over…'])

  expect(await run($, 'echo off')).toContain('in Italian alone')
  expect(await shown('thinking')).toEqual(['Ci penso…'])

  const bare = await $.ui.mount({ ...SPINNER, surface: 'desktop' })

  expect(await lines(bare)).toEqual(['Ci penso…'])
  await bare.unmount()
  expect(await run($, 'echo on')).toContain('with it the same in your own language')
  expect(await shown('thinking')).toEqual(['Ci penso…', 'Thinking it over…'])
})
