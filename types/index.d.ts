/**
 * A short target-language text and what it means, with its romanization
 * when it is in another script.
 */
export type Phrase = { target: string; native: string; reading?: string }

/**
 * A flashcard: what is asked, and what answers it. One that is open shows
 * its answer from the start, until the word has been met in this session.
 */
export type Card = { id: string; question: string; answer: string; isOpen: boolean }

/** The flashcard on show while Claude works: which, and whether answered. */
export type CardShown = { index: number; isRevealed: boolean }

/** Which kind of work a spinner verb describes. */
export type SpinnerKind = 'thinking' | 'working' | 'writing' | 'waiting'

/**
 * One session's lesson, chosen once when the session starts and kept steady:
 * the text the model is given, and what the interface draws from.
 */
export type Plan = {
  /** The settings the plan was made from; a change of them remakes it. */
  basis: string
  language: string
  isPaused: boolean
  isMining: boolean
  stage: number
  lessonText: string
  /**
   * What the model has yet to be told, attached unseen to the person's next
   * prompt: the lesson at the start, a note when paused; null when nothing.
   */
  pending: string | null
  /** Prompts typed since the lesson was last attached. */
  prompts: number
  /** Word ids already counted as seen in this session. */
  seen: string[]
  /** The calendar day the plan was made, `YYYY-MM-DD`. */
  day: string
  tipLabel: string
  /** Example sentences, shown as the terminal spinner's tip. */
  tips: Phrase[]
  tipIndex: number
  /** This session's flashcards, the words due back first. */
  cards: Card[]
  hasCards: boolean
  spinner: Record<SpinnerKind, Phrase[]>
  /** Whether a spinner verb is echoed under it in the person's own language. */
  hasSpinnerEcho: boolean
}

declare module 'claude-code' {
  interface PluginState {
    immersion: { plan: Plan | null; card: CardShown | null }
  }
}
