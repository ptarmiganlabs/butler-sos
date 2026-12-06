<!-- gitnexus:start -->
## GitNexus

This repository is indexed by GitNexus: a knowledge graph of the code, on this machine, with an MCP
server that answers what calls what, what a change breaks and which symbols a diff touches.
[`docs/README.gitnexus.md`](docs/README.gitnexus.md) has the whole set-up. This section is written
by hand: `indexOnly` in `.gitnexusrc` keeps GitNexus from writing a block of its own here.

### Which index, under which name

Pass `repo` on every GitNexus call. With more than one index registered, GitNexus does not guess.

- **`butler-sos`** is the shared index, of the main checkout, `~/code/butler-sos`. That checkout
  usually sits on `master`, often some commits behind. Use it for "what calls this" and "how does
  this work".
- **`butler-sos--<worktree>`**, after git's name for the worktree, is a worktree's own index. It
  exists once `npm run gitnexus:index` has run in that worktree, which prints the name; the
  SessionStart hook names it too.

Before `detect_changes`, or `impact` on code this branch changed, build the worktree's own index and
pass its name. Against the shared index, `detect_changes` maps the worktree diff's line numbers onto
other content: it names symbols nobody edited and misses the ones that were. The graph-check hook
warns when a call is about to do that.

### Using the graph

- Run `impact` (upstream) before changing a function, class or method others call. Report the blast
  radius, and stop to tell the user when it says HIGH or CRITICAL.
- Run `detect_changes` before committing, against the worktree's own index, to check that the change
  touches only what it should.
- Use `query` to find execution flows instead of grepping, and `context` for one symbol's callers,
  callees and flows.
- Rename a symbol with `rename`, not find-and-replace.
- **Tests are not in the graph.** GitNexus leaves `__tests__` and `fixtures` out, so `impact` lists
  no tests. Run the whole suite, `npm test`, not the tests the graph points at.

### Keeping it current

The git hooks re-index after a commit, merge, checkout or rebase, and the SessionStart hook catches
what git runs no hook for. To re-index by hand, use the npm scripts and nothing else:

```bash
npm run gitnexus:index
```

`npm run gitnexus:status` says whether this checkout's index matches its HEAD, and
`npm run gitnexus:refresh` adds embeddings for semantic search. Never run a bare `gitnexus analyze`
or `npx gitnexus`: the scripts carry the pinned version, the index's name and `--index-only`.
<!-- gitnexus:end -->

## Ask before building when the goal is unclear

**Ask up to four clarifying questions before starting** whenever anything about the intended
goal, the requirements, which files to touch, or the existing conventions is ambiguous. Ask them
up front, together, not one at a time mid-task.

Ambiguous means two readings would lead to materially different work. It does not mean every
judgement call — if the repo, the code or an obvious default settles it, settle it and say which
way you went. The test is whether being wrong would waste the work.

Ask especially about **what the change is meant to prevent or achieve**, not just what to build.
A task framed only as an implementation invites verification that confirms the code does what it
says, rather than that it solves the problem — which is how a change can pass every check and
still miss the point.

## Git workflow

- **STOP when the solution is done. Do not commit, push, open a PR, or merge until Göran says
  so.** Finish the work, leave it in the working tree, and report what changed and what you
  verified. This is not a gate you can decide you have satisfied. Only an explicit instruction
  releases it, and it releases only the step named — "commit this" is not permission to push,
  and "push" is not permission to merge.
- **Branch names MUST be prefixed with `claude/`.** When creating a branch for ongoing work,
  name it `claude/<short-description>` — for example `claude/fix-udp-source-validation` or
  `claude/add-influxdb-v3-retry`. This keeps agent-created branches clearly namespaced and
  easy to filter or bulk-clean.
- Never commit directly to `master`. Branch first, then open a PR.
- **One topic per commit.** Group changes by the subject they address, not by the order you
  happened to make them. Work that touches three unrelated things is three commits, and often
  three branches. A commit message that needs the word "and" to describe itself is usually two
  commits. An unrelated fix noticed in passing does not belong in the current commit.
- Commits follow Conventional Commits — release-please derives the changelog and version bump
  from the commit type, so the type is load-bearing, not decoration. Format the subject as
  `<type>: <imperative summary>`. Types with a changelog section are defined in
  `release-please-config.json`: `feat`, `fix`, `chore`, `refactor`, `docs`, `build`, `test`.

## Finish by recommending what is worth doing next

Every time you hand work back, close with what remains and what it is worth. Rank the remaining
items by value against cost — not by the order you happened to find them — and say which one you
would do next, and why. State explicitly anything you chose not to do, and what it would take.

Be willing to recommend against work. "Not worth doing" is a useful answer; an exhaustive list of
everything technically possible is not. If the most valuable next step is outside the current
task — a different file, a different branch, or a decision only Göran can make — say so rather
than filling the space with what happens to be nearby.

## Doc site staging — `docs/to-doc-site`

User-visible changes must be documented in `docs/to-doc-site`, in the same PR as the code
change — otherwise the change ships and the doc site never learns about it. That covers new
or changed features, config settings, bug fixes an administrator would notice, and new log
messages or status codes an operator might search for.

Skip it for changes with no admin-visible effect: internal refactors, test-only changes,
CI/tooling, and dependency bumps.

**Read `docs/to-doc-site/README.md` before writing.** It is the single source of truth for
when a file is required, who the audience is, and how the file must be named and structured.

## OpenWiki

This repository has documentation located in the /openwiki directory.

Start here:
- [OpenWiki quickstart](openwiki/quickstart.md)

OpenWiki includes repository overview, architecture notes, workflows, domain concepts, operations, integrations, testing guidance, and source maps.

When working in this repository, read the OpenWiki quickstart first, then follow its links to the relevant architecture, workflow, domain, operation, and testing notes.
