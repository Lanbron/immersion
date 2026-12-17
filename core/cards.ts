import type { Card } from '../types'
import type { Word } from './model'
import type { SessionWords } from './schedule'

const shownOf = (word: Word): string =>
  word.reading === undefined ? word.target : `${word.target} (${word.reading})`

/**
 * One word's flashcard. A word still being learned is asked for its meaning.
 * A word already familiar is asked the hard way round, from its meaning. A
 * word never yet shown is not asked at all: its card is open.
 */
const cardOf = (word: Word): Card => {
  const isHeld = word.state === 'familiar' || word.state === 'known'

  return isHeld
    ? { id: word.id, question: word.id, answer: shownOf(word), isOpen: false }
    : {
        id: word.id,
        question: shownOf(word),
        answer: word.id,
        isOpen: word.sessionsSeen === 0,
      }
}

/** A session's flashcards: the words due back first, then the rest in play. */
export const deckOf = (session: SessionWords): Card[] => {
  const words = [...session.review, ...session.glossAlways, ...session.glossFirst]
  const ids = new Set<string>()

  return words.flatMap(word => {
    if (ids.has(word.id)) {
      return []
    }

    ids.add(word.id)

    return [cardOf(word)]
  })
}

/**
 * A card as one line: the question, then its answer or a question mark.
 * An open card is answered until its word has been met in this session.
 */
export const cardLine = (
  card: Card,
  isRevealed: boolean,
  seen: readonly string[],
): string => {
  const isAnswered = isRevealed || (card.isOpen && !seen.includes(card.id))

  return `${card.question} = ${isAnswered ? card.answer : '?'}`
}
