In detail:

- **Contributions from outside are issues (#9651):** bug reports, ideas and proposed corrections, described or linked in
  the issue; only the project's collaborators (and Dependabot) open pull requests. CONTRIBUTING.md, ONBOARDING.md,
  SECURITY.md and the history say so. `external-reports.yml` no longer runs on `pull_request_target`, which GitHub blocks on a
  public repository by default: every run of it failed at its start; a comment from outside on a pull request is still
  noticed. A test keeps that event out of every workflow.
