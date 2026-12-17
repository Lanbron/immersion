import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { REMIND_EVERY } from '../core/constants'

const SPINNER = {
  plugin: 'immersion',
  component: 'Spinner',
  requestId: 'main',
  props: { word: 'Sauteing', message: null, suffix: '…', mode: 'thinking' },
} as const

const typed = (text: string) =>
  ({ text, wait: true, origin: { kind: 'composer' } }) as const

// Nothing sits beneath the plugin: each hook here stands for the engine.
const start = async ($: Engine, on: On): Promise<void> => {
  mock.store(on)
  mock.clock(on, { now: Date.UTC(2026, 0, 5) })
  on('command.register', () => ({ value: { command: 'immersion' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  // The engine's end of a prompt: what arrived is what entered.
  on('prompt.submit', (_, e) =>
    e.context ? { text: e.text, context: e.context } : { text: e.text },
  )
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

  for (const surface of ['terminal', 'desktop', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...SPINNER, surface })

    expect((await ui.find({ type: 'Text' }))?.text).toBe('Sto pensando… (Thinking)')
    await ui.unmount()
  }

  // On the desktop a word that describes the step is kept.
  const step = await $.ui.mount({
    ...SPINNER,
    surface: 'desktop',
    props: { ...SPINNER.props, word: 'Creating notes.md', mode: 'tool-use' },
  })

  expect((await step.find({ type: 'Text' }))?.text).toBe('Creating notes.md…')
  await step.unmount()
})

test('paused, the spinner is left alone', async ($, on) => {
  await start($, on)
  await run($, 'pause')

  const ui = await $.ui.mount({ ...SPINNER, surface: 'terminal' })

  expect((await ui.find({ type: 'Text' }))?.text).toBe('Sauteing…')
  await ui.unmount()
})

test('another language has a lesson with no word list', async ($, on) => {
  await start($, on)

  expect(await run($, 'language Welsh')).toContain('no curated word list')
  expect((await submit($, 'hello'))[0]).toContain('No word list is set for Welsh yet')
})
