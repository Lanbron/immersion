# Immersion

Learn a language by immersion while you work with Claude Code. Claude's side of the conversation drifts, word by word, into the language you are learning. Your work output never changes language.

"Immersion" is a working name.

## Install

At the prompt of a Claude Code terminal session (2.1.275 or later):

```text
/plugin install immersion --marketplace Lanbron/immersion
```

From a shell:

```text
claude plugin install immersion --marketplace Lanbron/immersion
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `Lanbron/immersion`, then Add plugin.

Answer `y` to add the marketplace, pick a scope, and set the language you want to learn. The plugin is active from then on.

## What it does

- Hands Claude a short lesson each session, unseen, beside your first prompt: a few words to weave into its replies, each followed by its meaning, like *fatto* (done). What you type is never changed.
- Tracks which words you have seen. Words you have met often enough lose the translation, and new ones arrive.
- Brings each word back on a widening schedule: a day after you first meet it, then 3 days, 7, 16, 35, 80 and 180. A word you ask the meaning of starts over and comes back at once.
- Shows a flashcard above the prompt while Claude works: `fatto = ?`, then `fatto = done` four seconds later. A word you know well is asked the harder way round, `done = ?`.
- Skips what you already know: `/immersion placement` asks about 24 words and marks the ones you know, and the parts of the list you clearly know, as known.
- Teaches the words you type most often first.
- Marks a word as known when you use it yourself, and brings the translation back when you ask what a word means.
- Shows the spinner in the language together with the same verb in your own language, changing as one. In the terminal the second sits on a line right under the first: `Sto pensando…` over `Thinking…`. In the desktop app and VS Code, where the spinner has one line, they share it: `Sto pensando · Thinking…`. A verb in another script keeps its reading beside it: `考え中 (Kangaechū)`.
- Gives a word in another script with how to say it: *問題* (mondai: problem).
- Shows an example sentence as the spinner's tip in the terminal.

## What it never does

- Change code, comments, commit messages, file contents or documents.
- Change commands, paths, identifiers, error text or anything in backticks.
- Use the language when asking for confirmation, describing a destructive action, reporting a failure or putting a decision to you.

These are instructions to the model, not a filter on its output. See "Limits".

## Commands

| Command | Does |
| --- | --- |
| `/immersion` | Stage, word counts, words in progress |
| `/immersion pause` and `resume` | Stops or restarts everything, spinner included |
| `/immersion words` | Every word, by how well you know it |
| `/immersion placement` | Lists 24 words by number; answer with the numbers you know, or `all` or `none` |
| `/immersion know <word>` | Marks one word as known |
| `/immersion cards <on\|off>` | Flashcards above the prompt while Claude works |
| `/immersion echo <on\|off>` | The spinner's verb in your own language as well |
| `/immersion intensity <gentle\|steady\|bold>` | How quickly new words arrive |
| `/immersion language <name>` | Switches language; progress is kept per language. Alone, lists the languages |
| `/immersion forget <word>` | Sends a word back to the start |
| `/immersion mining <on\|off>` | Whether the words you type are counted |
| `/immersion reset confirm` | Clears progress for the current language |

## Languages

Twelve languages have a word list of about 115 everyday and working words, plus spinner verbs:

| Language | Also answers to | Notes |
| --- | --- | --- |
| Spanish | español, es | |
| French | français, fr | |
| German | deutsch, de | |
| Italian | italiano, it | |
| Portuguese | português, pt | Brazilian usage where the two differ |
| Dutch | nederlands, nl | |
| Swedish | svenska, sv | Nouns are shown with "the" on the end, as Swedish writes it |
| Turkish | türkçe, tr | |
| Russian | русский, ru | Each word comes with its reading: *спасибо* (spasibo: thanks) |
| Japanese | 日本語, ja | Each word comes with its reading: *問題* (mondai: problem) |
| Korean | 한국어, ko | Each word comes with its reading: *문제* (munje: problem) |
| Chinese | mandarin, 中文, zh | Mandarin, simplified characters, pinyin readings |

Set the language when you install ("Language to learn"), or with `/immersion language <name>`. Every list teaches the same things in the same order: yes, thanks and hello first, then the words of everyday work.

Any other language works without a list: Claude chooses common words itself and the spinner stays as it is.

The lists were written by Claude and have not been checked by native speakers. A correction is a one-line change in `packs/<code>.ts`.

## What is stored

Everything stays on your machine, in the plugin's own store under your Claude Code configuration folder:

- your word list and progress, per language;
- counts of single plain words you type (never the text of a prompt; code, links and paths are left out). `/immersion mining off` stops this and deletes the counts;
- your settings and a count of sessions.

Nothing is sent anywhere by the plugin. The lesson text, which lists this session's words, becomes part of the conversation the model reads.

## Limits

- Built and tested on Claude Code 2.1.345. It uses the hooks-module plugin API, which the Claude Code docs mark as experimental.
- The lesson is attached to a prompt, not written into the system prompt: Claude Code's built-in security plugin does not let an installed plugin change the system prompt. It is attached again after a `/clear` and every 20 prompts. The same security plugin can keep the plugin from hearing a compaction, so after one the lesson may be missing for up to 20 prompts.
- The rules above depend on the model following them. They are tested for wording, not yet measured against real conversations.
- A flashcard is not graded: the plugin cannot tell whether you remembered the word. What moves a word forward is meeting it in a reply when it is due, using it yourself, or asking what it means.
- The review schedule decides which words Claude is asked to bring back. Whether it does is up to the model.
- A placement check takes a part of the list as known from a few words of it, and the list is ordered by usefulness, not difficulty, so it can overshoot. Asking what a word means corrects it.
- Words are matched by listed forms, so an inflected form that is not listed is not counted. This matters most in Russian, Turkish, Japanese and Korean, where a word takes many endings.
- A word spelled like an English word (German *fast*, Swedish *bra*, Italian *pronto*) is counted only when Claude marks it in italics with its meaning, never when it stands bare.
- Japanese, Korean and Chinese are written without spaces, so a word is looked for inside the text, and a short word can be found inside a longer unrelated one.
- Days are counted in UTC.

## Developing

```text
claude plugin validate <this folder>
claude plugin test <this folder>
```

`core/` holds the learning logic as plain functions with no dependency on Claude Code. `hooks/register.tsx` wires it to the engine. `packs/` holds the word lists.

To add a language: copy a file in `packs/`, fill in a word for each concept in `packs/concepts.ts` (leave out any the language has no separate word for), and add it to the list in `packs/index.ts`. `tests/packs.test.ts` then checks it.
