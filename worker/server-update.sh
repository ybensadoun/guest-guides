#!/bin/sh
# Run by a systemd timer on the worker's server every 5 minutes (docs/plan-worker-on-server.md, option A): pulls main and
# rebuilds the worker only when files it uses changed (not the sites, the onboarding or the docs). The old worker
# finishes its jobs before the new one starts (worker/compose.yaml, stop_grace_period).
# Since 7 Dec 2026 the new worker is built and checked before it replaces the old one: a commit that does not load never
# stops the running worker, and the owner is told once per such commit (worker/alert.mjs, update_failed).
# The repo on the server; without it there is nothing to do.
cd /opt/guest-guides || exit 1
# The commit running now, to see what the pull changes.
old=$(git rev-parse HEAD)
# Main from GitHub, fast-forward only; a failure changes nothing.
git fetch -q origin main && git merge -q --ff-only origin/main || exit 1
# Nothing the worker uses changed: done. The next run compares from this commit, so each commit is tried once.
git diff --quiet "$old" HEAD -- . ':!sites' ':!onboarding-site' ':!onboarding' ':!docs' && exit 0
# The compose command, and the new commit's short id for the message.
c="docker compose -f worker/compose.yaml"
sha=$(git rev-parse --short HEAD)
# The new image is built beside the running container, which keeps its own image until it is replaced.
if $c build -q worker; then
  # Every worker script read without running it (node --check), in a throwaway container of the new image (the tests are
  # not all in the image: .dockerignore leaves out onboarding-site). 0: all load; 3: one does not; anything else: the check
  # itself could not run.
  $c run --rm -T worker sh -c 'for f in worker/*.mjs; do node --check "$f" || exit 3; done'; rc=$?
  # All load, or the check could not run (then as before this check existed): the new worker replaces the old one.
  [ "$rc" -ne 3 ] && exec $c up -d worker
fi
# The build failed or a script does not load: the old worker keeps running, and tells the owner (errors ignored).
$c exec -T worker node worker/alert.mjs update_failed "$sha: the new worker did not pass its check, the old one keeps running" || true
