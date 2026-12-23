In short:

- **An exercise handed in as a pull request:** a class without GitHub Classroom can work on forks of the teacher's repository.
  Git ▸ Submit as Pull Request… hands a project in, and GitHub runs the exercise's visible tests on it.

In detail:

- **Submit as Pull Request… (#9241):** in the Git menu and the Collaboration tab, it submits the project's branch to the
  repository it was forked from, with a title and a message, once everything is committed and pushed. The dialog says who can
  read it. A pull request already open is said and never made twice. Where the sign-in cannot make it, the console gives GitHub's own page, filled in.
- **GitHub Checks (#9241):** a fork's checks include those of its open pull request, run in the teacher's repository.
- **The template's workflow (#9241):** the visible tests run on a pull request from a fork too, read-only and with no secret.
- **The MCP server (#9241):** `git` has the action `pull_request`: the state of a project's pull request, or its submission, only to
  a repository of `mcp.remotes`.
- **The guide (#9241):** `docs/user/en/classroom.md` has the steps of a class by pull request, for the teacher and the students, and what is
  public in it.
