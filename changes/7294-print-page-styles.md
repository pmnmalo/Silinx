In detail:

- **A print view's page: every `<style>` element taken out (#7294):** `writePage` (web/js/adopt-style.js) takes the
  page's `<style>` elements out until none is left, so that one whose removal joins another's halves
  (`<sty<style></style>le>`) is adopted too rather than written into the window (CodeQL's incomplete multi-character
  sanitization). Test: adopt-style.
