#!/bin/sh
# The job-started hook of the Mac's CI runners (#11442, as the ISE runner's, #482): the runner runs it before every job it
# is given (ACTIONS_RUNNER_HOOK_JOB_STARTED), and a failing hook fails the job before any of its steps. The repository is
# public: only its ci.yml, by a version tag v* or by main's schedule, and the probe ci.yml starts on main, run here; never a
# pull request's, whatever its own copy of a workflow says. GITHUB_* are set by the runner, a workflow cannot change them.
# The repository by its ID, which its renames keep (#2624).
REPO_ID=1407836659
REPO="${GITHUB_REPOSITORY:-}"
refuse() {
  echo "Silinx CI Mac: refused, $1 (only repository $REPO_ID's ci.yml, by a tag v* or main's schedule, and its probe run here)" >&2
  exit 1
}
[ "${GITHUB_REPOSITORY_ID:-}" = "$REPO_ID" ] && [ -n "$REPO" ] || refuse "repository '${GITHUB_REPOSITORY:-}' (ID '${GITHUB_REPOSITORY_ID:-}')"
WF="$REPO/.github/workflows"
case "${GITHUB_EVENT_NAME:-} ${GITHUB_REF:-} ${GITHUB_WORKFLOW_REF:-}" in
  "schedule refs/heads/main $WF/ci.yml@refs/heads/main") ;;
  "workflow_dispatch refs/heads/main $WF/ci-mac-probe.yml@refs/heads/main") ;;
  "push refs/tags/v"[0-9]*" $WF/ci.yml@$GITHUB_REF") ;;
  *) refuse "'${GITHUB_WORKFLOW_REF:-}' by '${GITHUB_EVENT_NAME:-}' on '${GITHUB_REF:-}'" ;;
esac
echo "Silinx CI Mac: ${GITHUB_WORKFLOW_REF} (${GITHUB_EVENT_NAME}) allowed"
