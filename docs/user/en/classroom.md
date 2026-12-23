# Grading with GitHub Classroom

[User's guide](README.md) · [Teaching with Silinx](teaching.md) · English

A Silinx exercise ([GRADING.md](grading.md)) can be a GitHub Classroom assignment (#3193).

- **Each student** gets a repository made from the assignment's template. On each push, GitHub runs the exercise's
  visible tests and shows the verdicts in the run's summary.
- **The teacher** runs all the tests, the hidden ones too, over every student's repository at the deadline, from
  their own machine or a private repository of theirs. The result is a CSV, and optionally an issue in each student's
  repository with that student's report.

The hidden tests never go in the students' repositories. Whatever runs there, a student can read or change: the
template has the student's copy of the exercise only, with its visible tests and no reference.

## 1. The template repository

Make the template from the exercise and the project the students start from (`exercises/counter4` is an example):

```bash
silinx classroom template exercises/counter4/counter4.exercise.json exercises/counter4/starter counter4-template
```

Leave out the starter project, and the template's starter is made from the statement: a `silinx.json` of the Basys2 and the
top module with the statement's ports and an empty body, in VHDL (`--language verilog` for Verilog). In Silinx, the
Exercise document's ⋮ menu makes the same template as a zip (**Classroom Template…**, the starter in the language chosen,
on the project's board and device), and **Export Student Copy** saves the student's copy alone. The MCP server's `grade`
tool does both (`template`, `student_copy`).

The folder `counter4-template` then holds:

- the starter project (its `silinx.json` and sources);
- `counter4.exercise.json`, the student's copy of the exercise (`silinx grade --student-copy`);
- the files its visible tests read, such as `tests/count.vec`;
- a `README.md` for the students, in English and Portuguese;
- `.github/workflows/silinx-grade.yml`. On each push, and on each pull request from a fork
  ([below](#5-without-github-classroom-by-pull-request)), it installs a release of Silinx (the version in
  `SILINX_VERSION`, the zip checked against the release's `SHA256SUMS`), then runs
  `silinx grade counter4.exercise.json . --visible`. The report goes in the job's summary, each verdict is an annotation of the
  commit's check (`--annotations`), and the job fails while a visible test is not Accepted. The workflow uses no secret and reads the repository only.
  For a processor board's program, the board's compiler is downloaded by the first push and kept in the repository's cache
  for the next ones.

Push the folder as a repository of the course's organization, and mark it a template (Settings ▸ Template repository).
With the GitHub CLI:

```bash
cd counter4-template && git init -b main && git add -A && git commit -m "counter4" && gh repo create my-course/counter4-template --private --source . --push
gh repo edit my-course/counter4-template --template
```

## 2. The assignment

In GitHub Classroom, create an assignment with the template repository as its starter code. Its repository prefix is
the assignment's name, here `counter4`: the students' repositories are then `counter4-<student>`. Classroom's own
autograding is not needed: Silinx's workflow is the check.

## 3. What the students see

- Each student accepts the assignment, gets a repository, and opens it in Silinx, where **Project ▸ Exercise…** runs the visible
  tests in the page.
- Each push runs the workflow. The Actions tab, or the commit's check, shows the verdict of each visible test, and for a
  Wrong Answer, the cycle, the signal, the expected and obtained values and the cycles around it.
- In Silinx, after a push, **GitHub Checks** (the Collaboration tab, or Git ▸ GitHub Checks) says the same verdicts in
  the console, with the first difference of each Wrong Answer (the MCP's `git` `checks` too); the Collaboration tab keeps
  the result (passed, failed, running). A private assignment's repository needs the sign-in: Sign in with
  GitHub… with the private repositories in the browser edition, `GH_TOKEN` for a server. A fine-grained personal access
  token cannot read GitHub's Checks (GitHub gives those tokens no such permission): with Actions and Commit statuses
  read-only, GitHub Checks says each job's result, not the tests' verdicts; a classic token (or the sign-in's code) gives
  them all.
- The hidden tests' verdicts come at the deadline, from the teacher.

## 4. The teacher's run at the deadline

On the teacher's machine, where the GitHub CLI is signed in with access to the organization (`gh auth login`), run the
whole exercise, the teacher's own with its hidden tests, over every repository of the assignment:

```bash
silinx classroom grade exercises/counter4/counter4.exercise.json --org my-course --assignment counter4 --out runs/counter4 --before 2026-12-01T23:59 --csv grades.csv
silinx classroom grade exercises/counter4/counter4.exercise.json --org my-course --assignment counter4 --out runs/counter4-issues --issues --quiet
```

- The organization's repositories named `<assignment>-<student>` are cloned into `--out/<student>`. `--before` takes
  each repository's last commit before the deadline; a repository with none is graded as having no submission.
- Each repository is cloned with no hooks and no symbolic links (one is a plain file). None of the students' workflows
  runs, nothing is pushed, and each submission is graded in a process of its own within the exercise's limits.
- `grades.csv` has one row per student: the points, the overall verdict, then each test's verdict and points. `--json`
  writes the full results.
- `--issues` opens an issue in each student's repository with their report: a visible test's details, and for a hidden
  test its verdict and points only.
- `--json grades.json` can be opened in Silinx, from the Exercise document's ⋮ menu (**Class Results…**): one row per
  student, one per test (the class's weakest first), and Export CSV ([GRADING.md](grading.md)).
- `--similarity` also compares the submissions with each other and lists the pairs to look at, a hint and never a verdict
  ([grading.md](grading.md#similar-submissions)). Give it the starter project with `--starter`. It is for the teacher: no issue
  has it. Keep the JSON and `grades.similarity.csv` to yourself.

The same run can be a workflow of a private repository of the teacher's, holding the exercise with its hidden tests.
It is triggered by hand, runs `silinx classroom grade` with a token that may read the organization's repositories (a
secret of that private repository, as `GH_TOKEN`), and keeps the CSV as an artifact. The token is never given to the
students' repositories.

## 5. Without GitHub Classroom: by pull request

A small class can do without an organization and an assignment: each student works on a fork of the teacher's repository
and hands it in as a pull request. For graded work, prefer Classroom's private repositories, because a pull request is not private:

> **Whoever can read the teacher's repository can read every student's pull request**, its code included, from the moment it
> is made: in a public repository, anyone; in a private one, every student who was given access to it.

What the teacher does:

- Push the template's folder as a repository, as in step 1 (it need not be marked a template). The students need read access only.
- A private repository can be forked only where its settings allow it (Settings ▸ General ▸ Allow forking), and in an
  organization, where the organization's settings do too.
- In a public repository, GitHub runs no workflow on a new contributor's first pull request until the teacher approves it: open the
  pull request on GitHub and approve its run. In a private one, it runs none on a fork's pull request until the teacher ticks
  Run workflows from fork pull requests. Both are in Settings ▸ Actions ▸ General.
- Read the submissions in the repository's Pull requests tab. Do not merge them: the starter project would become a student's.
- The check is a help to the student, not the grade: its workflow and its visible tests are in the student's copy, where they can
  be changed. The grade is [the teacher's own run](#the-teachers-run-over-the-pull-requests), with the hidden tests.

What each student does:

1. On github.com, open the teacher's repository and press **Fork**.
2. In Silinx, open the fork, not the teacher's repository, with **Open from GitHub Repository…**.
3. Do the exercise, then **Commit…** and **Push to GitHub** (**Commit and Push…** in the browser edition).
4. **Submit as Pull Request…** (the Collaboration tab, or Git ▸ Submit as Pull Request…): give it a title and, if you want, a
   message. The dialog says which repository it goes to and who can read it. The console gives the pull request's address.
5. **GitHub Checks** says the visible tests' verdicts, those of the pull request too.

A later push updates the pull request: there is nothing to submit again, and Submit as Pull Request… only says which one is open.
Silinx makes the pull request with your sign-in: *Sign in with GitHub…* in the browser edition, `GH_TOKEN` for Silinx on your
computer. With none, or with a token that may not (a fine-grained token cannot act on a repository of another account), the
console gives GitHub's own page for it, filled in, and you press Create pull request there.

### The teacher's run over the pull requests

As in step 4, on the teacher's machine, with the repository in place of the organization and the assignment:

```bash
silinx classroom grade exercises/counter4/counter4.exercise.json --pulls teacher/counter4 --out runs/counter4-pulls --before 2026-12-01T23:59 --csv grades.csv
silinx classroom grade exercises/counter4/counter4.exercise.json --pulls teacher/counter4 --out runs/counter4-comments --before 2026-12-01T23:59 --comments --quiet
```

- There is one submission per student, named by the GitHub account that opened the pull request. A student who opened none is
  not in the results: compare them with your class list. A pull request from the repository's own branch is not graded.
- **A student with several pull requests:** the last one opened counts, open or merged. One closed without merging counts only when
  the student has no other. The run says which one counts, and which do not.
- `--before` takes the pull request's last commit before the deadline. One opened after the deadline does not count, whatever
  the dates of its commits. A date alone is the end of that day. A student with nothing in time is graded as having no submission.
- A commit's date comes from the student's computer, which can be set wrong. When it matters, look at the pull request's page.
- The pull requests are read as the repositories are in step 4: no hooks, no symbolic links, none of the students' workflows run,
  nothing pushed, each graded in a process of its own. `--csv`, `--json` and `--similarity` are the same.
- Nothing is written on GitHub unless you give `--comments`: each student's report is then a comment on their pull request, with
  a visible test's details, and a hidden test's verdict and points only. **Everyone who can read the repository can read the
  comment, the student's points included.** Each run with `--comments` adds a comment.
