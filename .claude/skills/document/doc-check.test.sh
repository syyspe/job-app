#!/usr/bin/env bash
# Regression tests for doc-check.py. Builds a throwaway git repo with a
# content plan and one doc, walks it through each finding, and checks the
# exit code and the line reported. No test framework, because the skeleton
# doesn't pick one for you.
#
# Run: bash .claude/skills/document/doc-check.test.sh

set -uo pipefail

CHECK="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/doc-check.py"

repo=$(mktemp -d)
trap 'rm -rf "$repo"' EXIT

commit() {
  git -C "$repo" add -A
  git -C "$repo" -c user.email=t@example.com -c user.name=t \
    commit -q -m "$1"
}

pass=0
fail=0

# check <expected exit code> [expected substring of the output]
check() {
  out=$(cd "$repo" && python3 "$CHECK" 2>&1)
  code=$?
  if [ "$code" -eq "$1" ] && [[ "$out" == *"${2:-}"* ]]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    printf 'FAIL: wanted exit %s and %s\n      got exit %s:\n%s\n' \
      "$1" "${2:-}" "$code" "$out"
  fi
}

git -C "$repo" init -q -b master
check 2 'not found'

mkdir -p "$repo/docs" "$repo/app/core"
cat >"$repo/docs/content-plan.md" <<'EOF'
# Documentation content plan

```inventory
include: <pathspec ...>
exclude:
open:
```
EOF
check 2 "isn't filled in"

cat >"$repo/docs/content-plan.md" <<'EOF'
# Documentation content plan

```inventory
include: app/
exclude: app/generated/
open:
```

| Doc | Status |
|---|---|
| [architecture](architecture.md) | Done |
| [core](subsystems/core/README.md) | Planned |
EOF
cat >"$repo/docs/architecture.md" <<'EOF'
# Architecture
<!-- sources: app/ -->

Up: [content plan](content-plan.md). Next: [core](subsystems/core/README.md).
Entry point: @file app/main.src:12
EOF
echo main >"$repo/app/main.src"
echo engine >"$repo/app/core/engine.src"
commit "docs and code"
check 0 'coverage: 2/2'
check 0 'PENDING    docs/architecture.md'

# A binary file is never counted, whatever its name.
printf 'a\0b' >"$repo/app/logo.bin"
commit binary
check 0 'coverage: 2/2'

# Excluded paths are out of scope.
mkdir -p "$repo/app/generated"
echo gen >"$repo/app/generated/out.src"
commit generated
check 0 'coverage: 2/2'

# Code changes after the doc's last commit: stale.
echo changed >>"$repo/app/core/engine.src"
commit "code change"
check 1 'STALE      docs/architecture.md  (sources changed since its last commit: app/core/engine.src)'

# Uncommitted doc edit counts as checked now; committing it clears it too.
echo "Updated." >>"$repo/docs/architecture.md"
check 0
commit "doc update"
check 0

# Code and doc landing in one commit (a squash merge) is not stale.
echo again >>"$repo/app/core/engine.src"
echo "Again." >>"$repo/docs/architecture.md"
commit "squashed"
check 0

# A doc that covers a subset: new files elsewhere are unhomed.
sed -i 's#<!-- sources: app/ -->#<!-- sources: app/main.src -->#' "$repo/docs/architecture.md"
commit "narrow sources"
check 1 'UNHOMED    app/core/engine.src'

# An open area homes it without covering it.
sed -i 's#^open:$#open: app/core/#' "$repo/docs/content-plan.md"
commit "open area"
check 0 '1 more in open areas'

# An open area that matches nothing is orphaned.
sed -i 's#^open: app/core/$#open: app/core/ app/gone/#' "$repo/docs/content-plan.md"
check 1 "ORPHAN     docs/content-plan.md  open area 'app/gone/'"
sed -i 's#^open: app/core/ app/gone/$#open: app/core/#' "$repo/docs/content-plan.md"

# Broken link and broken @file.
echo "See [missing](nowhere.md) and @file app/nope.src." >>"$repo/docs/architecture.md"
check 1 "BROKEN     docs/architecture.md  'nowhere.md'"
check 1 "'@file app/nope.src'"
git -C "$repo" checkout -q -- docs/architecture.md

# Unfilled template placeholders are not references.
echo 'Entry points: `<where it starts, with @file references.>`' >>"$repo/docs/architecture.md"
check 0
git -C "$repo" checkout -q -- docs/architecture.md

# Links inside a fenced block are examples, not references.
printf '```\n[x](nowhere.md)\n```\n' >>"$repo/docs/architecture.md"
commit "fenced example"
check 0

# A doc the content plan doesn't name.
echo "# Stray" >"$repo/docs/stray.md"
check 1 'UNINDEXED  docs/stray.md'

printf '\n%s passed, %s failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
