In short:

- **A class's pull requests graded in one run:** `silinx classroom grade --pulls <owner>/<repository>` runs the whole exercise, its
  hidden tests too, over the students' pull requests to the teacher's repository.

In detail:

- **`silinx classroom grade --pulls` (#10154):** one submission per student, from their fork's pull request: the last one opened that was not
  closed without merging, its last commit before `--before`. The CSV, the JSON and `--similarity` are those of an organization's run.
- **`--comments` (#10154):** the report as a comment on each student's pull request, only when asked, with a hidden test's verdict and points alone.
- **The reports on GitHub (#10154):** a student's design that prints ``` no longer ends the report's block, in an issue or a comment.
