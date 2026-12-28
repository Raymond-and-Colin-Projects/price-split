---
trigger: always_on
---

# Guardrail: No Comments in the Codebase

ALL agents (Lead Planner, Front-end, Back-end, Docs, Reviewer, and Tester) are strictly prohibited from writing comments in codebase source files.

## Rules

1. **Zero comments in code**: Never add single-line comments (`//`, `--`, `#`), block comments (`/* ... */`), JSDoc blocks (`/** ... */`), JSX comments (`{/* ... */}`), or HTML comments (`<!-- ... -->`) in codebase files (`.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.css`, `.scss`, `.less`, `.sql`, `.py`, `.sh`, `.bash`, `.zsh`, `.yml`, `.yaml`, `.html`, `.htm`).
2. **Express intent in code and docs**: Use clear identifiers, small well-named functions, explicit types, and Markdown documentation under `docs/` or `.team/` instead of inline code comments.
3. **Legacy files**: Pre-existing comments on untouched lines of existing files do not block edits to unrelated lines, but you must never add new comments or modify existing comments into new comment text.
4. **Never bypass the guardrail**: Do not use shell commands (`cat`, `sed`, `python`, `node`, etc.) to write commented code around tool hooks.

## Enforcement

- **PreToolUse hook** (`.agents/hooks.json` -> `.agents/scripts/pre-tool-no-comments.mjs`): Automatically inspects `write_file` / `edit_file` calls using TypeScript's AST parser and language-specific lexers, and hard-denies any call that introduces or modifies comments in codebase files.
- **Stop hook** (`.agents/hooks.json` -> `.agents/scripts/stop-no-comments.mjs`): Safety net scanning git working-tree changes for any newly introduced comments before a turn finishes.
- **Verification command**: Run `npm run check:no-comments` during review and testing.
