# .claude/skills/ — encoded policy

A skill is a rule you'd otherwise have to remember to state. Skills here
trigger automatically during Stage 2 (Plan) and Stage 3 (Build) so the rule
applies without you having to bring it up. They're advisory controls: they
make correct behavior likely, unlike hooks (`.claude/hooks/`), which make
violations impossible.

`simple-code/`, `error-handling/` and `logging/` are the filled-out examples,
and the three worth keeping on every project. The others aren't policy — they drive the process itself:
`sdlc/` (`/sdlc` — which stage the branch is in and what's next),
`bootstrap/` (one-time project setup), `worktree/` (parallel work streams),
`review/` (`/review` — Stage 4's default local pass against
`REVIEW.md`, run inline instead of fanning out into subagents),
`autopilot/` (`/autopilot` — writes or checks a brief for an unattended run, and
starts it),
`skeleton-update/` (`/skeleton-update` — takes the project to a newer
skeleton version, from `.claude/skeleton.json`),
`document/` (`/document` — keeps `docs/` in step with the code, Stage 4's
docs step) and `document-baseline/` (`/document-baseline` — documents an
existing codebase; it sets `disable-model-invocation`, so it runs only when
typed).

Add more folders following the same shape — one directory per skill,
containing a `SKILL.md` with frontmatter describing when it triggers. Good
candidates on a personal project are the things you keep re-explaining: a
house style for a particular kind of module, a checklist for a deploy target,
the conventions of an API you keep integrating with.

Prefer `CLAUDE.md` for anything that's always true, and a skill for anything
that's true only in a specific situation — a skill that always triggers is
just `CLAUDE.md` with extra steps.

The same split works *inside* a skill once its `SKILL.md` covers several
situations at once. `sdlc/` is the worked example: the `SKILL.md` works out
which stage the branch is in, and the `stages/*.md` files hold the
instructions for one stage each, plus one for splitting work. A session reads
the one it's in and never pays for the others. Split a skill this way only when something can name
the right file without reading them all — here the `SKILL.md` and the
SessionStart hook both do. Without that, you've hidden the instructions rather
than deferred them.
