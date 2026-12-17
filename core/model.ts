import type { Phrase, SpinnerKind } from '../types'

export type WordState = 'new' | 'learning' | 'familiar' | 'known'

/** Where a word came from: a curated pack, or a gloss the model introduced. */
export type WordSource = 'pack' | 'model'

export type Word = {
  /** The meaning in the person's language, lowercase: the word's key. */
  id: string
  /** How the word is shown, with its article where natural: "il lavoro". */
  target: string
  /** Forms to look for in text, lowercase: ["lavoro", "lavori"]. */
  forms: string[]
  source: WordSource
  state: WordState
  sessionsSeen: number
  /** Distinct days it was seen, newest last, capped. */
  daysSeen: string[]
  produced: number
  confusions: number
  lastSeen: string | null
}

export type Words = Record<string, Word>

export type Intensity = 'gentle' | 'steady' | 'bold'

export type Settings = {
  language: string
  native: string
  intensity: Intensity
  isPaused: boolean
  isMining: boolean
}

export type PackWord = {
  native: string
  target: string
  forms: string[]
  example?: Phrase
}

export type Pack = {
  language: string
  /** Heads the tip line in place of "Tip". */
  tipLabel: string
  words: PackWord[]
  /** Terms native speakers use untranslated; never taught. */
  keep: string[]
  spinner: Record<SpinnerKind, Phrase[]>
}
