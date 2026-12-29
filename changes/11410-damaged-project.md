In short:

- **A damaged project** no longer hides the others: Open Project lists every project, the damaged one with what is wrong.

In detail:

- **A damaged bench or list of files is its own project's trouble (#11410):** a bench with a part that is `null` made the
  whole list of projects fail (an internal error), and its project could not be opened nor written. The part is now passed
  over. A `silinx.json` whose `files` or `excluded` is no list was an internal error at its sources or at the next write:
  the project is now listed as damaged, with why, and its text is never written over.
