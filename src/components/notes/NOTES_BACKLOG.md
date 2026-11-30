# Notes — next features backlog

Pick from this list after Daily Briefing. Deterministic Briefing shipped on **Home** (no AI). Grounded AI remains optional later.

## High leverage

1. **Tags + filter UI** — schema already has `tags[]`; add chips, autocomplete, Notes-page filter.
2. **Archive / soft delete + restore** — `archived` is filtered in the feed; add Archive action + Archived view.
3. **Editor power-ups (TipTap)** — checklists / task lists, links (toolbar + paste), images / paste screenshots; tables optional.
4. **Note templates** — meeting, weekly review, project brief, decision log; optional seed for today’s day note.
5. **Extract actions → Tasks** — from checklist or selection, create dated tasks on the calendar.
6. **Cross-link Notes ↔ Day / Journal / Tasks** — attach to today, open related day note, link journal ↔ note.

## Modern / sticky

7. **Quick Capture** — global or extension overlay into Inbox note or today’s day note.
8. **Web clipper (extension)** — selection/URL → note with source metadata.
9. **Wikilinks + backlinks (`[[Note]]`)** — autocomplete titles; “Linked from” panel.
10. **Notes page search / sort** — in-list filter; sort by updated / created / pinned.
11. **Version history (lightweight)** — last N content snapshots.

## Longer horizon

12. **Grounded AI (optional)** — summarize / ask / draft journal from the same Daily Briefing payload; never block Briefing load on a model.
13. **Folders / notebooks** — only if tags prove insufficient.
14. **Stronger sharing** — password/expiry, clearer read vs edit on public links.
15. **Full-text search** — Algolia/Meili when volume outgrows client substring search (see `DATABASE_SCHEMA.md`).

## Explicitly deferred

- Notion-style databases / multi-view boards
- Obsidian plugin ecosystem / local Markdown vault
- Real-time multiplayer editing
- Capacities-style object types
- Meeting-bot transcription
