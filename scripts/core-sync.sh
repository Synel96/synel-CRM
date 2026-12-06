#!/usr/bin/env bash
# A „gyári” CRM (synel-CRM) frissítéseinek behúzása egy ügyfélrepóba.
# A .github/workflows/core-sync.yml futtatja óránként; kézzel is futtatható.
#
# Kimenet (GITHUB_OUTPUT, ha van): result=up-to-date | merged | conflict
#   up-to-date – nincs új frissítés
#   merged     – behúzva, commitolva (a push és az ellenőrzés a hívó dolga)
#   conflict   – ütközés: semmi nem változott, kézzel kell behúzni
set -euo pipefail

CORE_URL="${CORE_URL:-https://github.com/Synel96/synel-CRM.git}"
CORE_BRANCH="${CORE_BRANCH:-main}"

out() {
  echo "result=$1"
  if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "result=$1" >> "$GITHUB_OUTPUT"; fi
}

git fetch --quiet "$CORE_URL" "$CORE_BRANCH"
core=$(git rev-parse FETCH_HEAD)

if git merge-base --is-ancestor "$core" HEAD; then
  out up-to-date
  exit 0
fi

if git merge --no-edit -m "Merge synel-CRM mag (automatikus frissítés)" "$core" > /dev/null; then
  out merged
else
  git merge --abort
  out conflict
fi
