In short:

- **Old errors and warnings no longer stay in their tabs:** a pull completed after its conflicts are resolved, a guided
  lab's step checked again and an exercise's tests run again clear what they had said before.

In detail:

- **Messages left in the Errors and Warnings tabs after a pull, a lab's step or an exercise succeeded (#9332):** each now
  writes them as a run of its own (`web/js/console.js`), dropped when it is done again: Pull from GitHub (`web/js/git.js`),
  Check Step, one run a step (`web/js/lab-view.js`), Run Visible Tests and Run All Tests, one run for the two
  (`web/js/exercise-view.js`). Tests: `test/ui/git-pull-merge.test.js`, `test/ui/labs.test.js`, `test/ui/exercise.test.js`.
