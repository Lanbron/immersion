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
  /** The romanization of a word in another script: "mondai". */
  reading?: string
  source: WordSource
  state: WordState
  sessionsSeen: number
  /** Distinct days it was seen, newest last, capped. */
  daysSeen: string[]
  produced: number
  confusions: number
  lastSeen: string | null
  /** Days between the last review and the next; absent in an older record. */
  interval?: number
  /** The day the word is due back, `YYYY-MM-DD`; null or absent means now. */
  due?: string | null
}

export type Words = Record<string, Word>

export type Intensity = 'gentle' | 'steady' | 'bold'

export type Settings = {
  language: string
  native: string
  intensity: Intensity
  isPaused: boolean
  isMining: boolean
  /** Whether flashcards show above the prompt while Claude works. */
  hasCards: boolean
  /** Whether the spinner's verb is echoed under it in the person's language. */
  hasEcho: boolean
}

export type PackWord = {
  native: string
  target: string
  forms: string[]
  reading?: string
  example?: Phrase
}

export type Pack = {
  language: string
  /** Other names the language is asked for by: its own name, its code. */
  aliases: string[]
  /** Heads the tip line in place of "Tip". */
  tipLabel: string
  words: PackWord[]
  /** Terms native speakers use untranslated; never taught. */
  keep: string[]
  spinner: Record<SpinnerKind, Phrase[]>
}
