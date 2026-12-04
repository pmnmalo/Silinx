In detail:

- **UI tests: a top drawing added only once the project's opening is done (#7074):** the wizard's opening was still
  checking the drawings when the tests' helper wrote the drawing and its HDL file, before the project listed the file:
  the check saw "its module was removed from the project". `projectSettled()` (web/js/project.js) waits for the
  openings and closings asked for, and the helper waits for it.
