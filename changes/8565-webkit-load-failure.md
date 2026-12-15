In detail:

- **The UI tests take WebKit's other words for a refused module load for a load failure (#8565):** a module script's
  load from the test's local server refused, which WebKit logs as `Cannot load … due to access control checks.` and
  as an uncaught `: Importing a module script failed.` (app's reload test on the bench's Try it, CI's WebKit job), is
  the browser's failed load (#4428) as its other forms are: dropped at a reload, run once more after the page's load.
