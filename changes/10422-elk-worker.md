In detail:

- **elkjs's worker not minified left out of the release zip (part of #10422):** `elk-worker.js`, generated code the app
  never loads (it loads `elk-worker.min.js`), stays in the npm package only. The zip goes from 58,409,300 to 57,650,315
  bytes (55.7 to 55.0 MB), unzipped from 169.6 to 164.9 MB.
