import type { Intensity } from './model'

// Every threshold of the learning design lives here: they are starting
// values, to be tuned from real use.

/** Known words needed to enter stage 1, 2, 3, 4 and 5. */
export const STAGE_AT = [0, 25, 75, 200, 400] as const

export const STAGE_NAMES = [
  'Street signs',
  'Echo fades',
  'Phrases',
  'Questions',
  'Conversation',
] as const

/** Sessions a word must be seen in to become `learning`. */
export const LEARNING_SESSIONS = 2
/** Sessions and distinct days to become `familiar`. */
export const FAMILIAR_SESSIONS = 4
export const FAMILIAR_DAYS = 3
/** Sessions to become `known`. */
export const KNOWN_SESSIONS = 8

/** A known word unseen this many days comes back for one glossed refresher. */
export const REFRESH_DAYS = 30

/** New words introduced per session. */
export const NEW_PER_SESSION: Record<Intensity, number> = {
  gentle: 2,
  steady: 4,
  bold: 6,
}

/** Most words in `new` or `learning` at once, glossed every time. */
export const ACTIVE_CAP: Record<Intensity, number> = {
  gentle: 5,
  steady: 8,
  bold: 12,
}

/** How many familiar and known words the lesson text lists. */
export const FAMILIAR_LISTED = 15
export const KNOWN_LISTED = 60

/** Times a word must be typed before it counts as one the person uses a lot. */
export const MINED_MIN = 4
/** Untranslated frequent words offered to the model per session. */
export const MINED_LISTED = 5
/** Most distinct words kept in the typed-word counts. */
export const MINED_CAP = 400

/** Most words a single reply may add that the model introduced by itself. */
export const ADOPTED_PER_REPLY = 3
/** Most model-introduced words kept in all. */
export const ADOPTED_CAP = 300

export const DAYS_KEPT = 10

/**
 * Prompts after which the lesson is attached again, so a long conversation
 * does not drift away from it.
 */
export const REMIND_EVERY = 20

/** Sessions for which spinner verbs still show their meaning. */
export const SPINNER_ECHO_SESSIONS = 6
