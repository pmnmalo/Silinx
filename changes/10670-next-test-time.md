In short:

- **Grading on a busy computer:** a right submission no longer gets Time Limit Exceeded for what is not its tests' time: compiling
  it, or a test stopped just before.

In detail:

- Compiling a submission has the exercise's time limit; it had its first test's own, so that a short one there (3 s) could give the
  whole submission Time Limit Exceeded on a slow computer (#10670).
- A grading process killed at a test's time limit counts against that test alone: what the process had said before it is kept,
  and a test it was starting then runs in the new process, where it was given Time Limit Exceeded; a process that ends badly
  between two tests is put on neither (#10670).
- The new process makes the submission ready again in a time of its own, no test's; when that alone does not end, the tests left
  are Grading Errors (`making the submission ready again took more than 20 s`), in Portuguese too (#10670).
