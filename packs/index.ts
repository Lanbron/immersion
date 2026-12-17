import type { Pack } from '../core/model'
import { italian } from './it'

const PACKS: Record<string, Pack> = {
  italian,
  italiano: italian,
  it: italian,
}

/** The key progress is kept under for a language, however it was typed. */
export const languageKey = (language: string): string =>
  language.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')

/**
 * The curated pack for a language, or null: without one the model picks
 * common words itself, and the spinner and tips stay as they are.
 */
export const packFor = (language: string): Pack | null =>
  PACKS[languageKey(language)] ?? null
