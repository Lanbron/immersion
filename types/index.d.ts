/** A short target-language text and what it means. */
export type Phrase = { target: string; native: string }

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
  tips: Phrase[]
  tipIndex: number
  spinner: Record<SpinnerKind, Phrase[]>
  /** Whether spinner verbs still carry their meaning in parentheses. */
  hasSpinnerEcho: boolean
}

declare module 'claude-code' {
  interface PluginState {
    immersion: { plan: Plan | null }
  }
}
