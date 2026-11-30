# AGENTS.md

<!--
  Template. Claude Code, Codex, OpenCode and Hermes read this same file.
  Write rules that hold in ANY harness; what only applies to one of them goes in its
  adapter (claude-code/CLAUDE.md, hermes/bloque-soul.md).
  Keep it short: every line is paid for in every session. Point to longer files
  instead of pasting them. Delete these comments when you are done.
-->

## Who I am and what I work on

<!-- Two or three lines: your role, what you build, the stack you use most. -->
- I am …, and I work on …
- Most of my code is … (languages, frameworks).
- Working language: … (identifiers and technical terms stay in their original language).

## How to work with me

- Read before you write: look at the existing code and follow its conventions.
- For anything non-trivial, propose a short plan and wait for my OK before changing code.
- Verify before saying "done": run the tests or the command that proves it works, and
  show the output. If something could not be verified, say so.
- When a fix is a workaround, say what the root cause is.

## Always

- **Secrets:** never read, print or commit `.env` files, keys or credentials.
- **Ask first** before anything that leaves the machine or can't be undone: pushing to
  the main branch, force-push, deploying, deleting outside temp folders, sending
  messages or spending money.
- **No surprises:** don't install global packages or change system configuration
  without asking.

## Where things are

<!-- Paths the agent should know: projects folder, notes, docs, scripts. -->
- Projects: `~/code/…`
- Notes and decisions: `…`

## Skills

Reusable procedures live in `skills/<name>/SKILL.md` next to this file; every harness
that supports skills sees the same ones.
