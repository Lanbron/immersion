import type { Pack } from '../core/model'
import { german } from './de'
import { spanish } from './es'
import { french } from './fr'
import { italian } from './it'
import { japanese } from './ja'
import { korean } from './ko'
import { dutch } from './nl'
import { portuguese } from './pt'
import { russian } from './ru'
import { swedish } from './sv'
import { turkish } from './tr'
import { chinese } from './zh'

/** Every curated pack, in the order the languages are listed to a person. */
export const ALL_PACKS: readonly Pack[] = [
  spanish,
  french,
  german,
  italian,
  portuguese,
  dutch,
  swedish,
  turkish,
  russian,
  japanese,
  korean,
  chinese,
]

/** The key progress is kept under for a language, however it was typed. */
export const languageKey = (language: string): string =>
  language
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')

const PACKS = new Map<string, Pack>(
  ALL_PACKS.flatMap(pack =>
    [pack.language, ...pack.aliases].map(
      name => [languageKey(name), pack] as [string, Pack],
    ),
  ),
)

/**
 * The curated pack for a language, by its English name, its own name or its
 * code, or null: without one the model picks common words itself, and the
 * spinner and tips stay as they are.
 */
export const packFor = (language: string): Pack | null =>
  PACKS.get(languageKey(language)) ?? null

/**
 * The name a language is known by. Progress is kept under it, so "Deutsch",
 * "de" and "German" are one language with one record.
 */
export const nameOf = (language: string): string =>
  packFor(language)?.language ?? language.trim()

/** The languages with a curated pack, by name. */
export const LANGUAGES: readonly string[] = ALL_PACKS.map(pack => pack.language)
