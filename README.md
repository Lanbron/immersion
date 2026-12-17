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
- Teaches the words you type most often first.
- Marks a word as known when you use it yourself, and brings the translation back when you ask what a word means.
- Shows the spinner in the language: `Sto pensando… (Thinking)`.
- Shows a one-line word or example sentence while Claude works: as the spinner's tip in the terminal, and as a row above the prompt elsewhere.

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
| `/immersion intensity <gentle\|steady\|bold>` | How quickly new words arrive |
| `/immersion language <name>` | Switches language; progress is kept per language |
| `/immersion forget <word>` | Sends a word back to the start |
| `/immersion mining <on\|off>` | Whether the words you type are counted |
| `/immersion reset confirm` | Clears progress for the current language |

## Languages

Italian has a curated word list, spinner verbs and example sentences. Any other language works without them: Claude chooses common words itself and the spinner stays as it is.

## What is stored

Everything stays on your machine, in the plugin's own store under your Claude Code configuration folder:

- your word list and progress, per language;
- counts of single plain words you type (never the text of a prompt; code, links and paths are left out). `/immersion mining off` stops this and deletes the counts;
- your settings and a count of sessions.

Nothing is sent anywhere by the plugin. The lesson text, which lists this session's words, becomes part of the conversation the model reads.

## Limits

- Built and tested on Claude Code 2.1.345. It uses the hooks-module plugin API, which the Claude Code docs mark as experimental.
- The lesson is attached to a prompt, not written into the system prompt: Claude Code's built-in security plugin does not let an installed plugin change the system prompt. It is attached again after a compaction, a `/clear`, and every 20 prompts.
- The rules above depend on the model following them. They are tested for wording, not yet measured against real conversations.
- Words are matched by listed forms, so an inflected form that is not listed is not counted.
- Days are counted in UTC.

## Developing

```text
claude plugin validate <this folder>
claude plugin test <this folder>
```

`core/` holds the learning logic as plain functions with no dependency on Claude Code. `hooks/register.tsx` wires it to the engine. `packs/` holds the word lists.
