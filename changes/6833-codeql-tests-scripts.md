In detail:

- **CodeQL's eight alerts of the tests and the scripts (#6826, #6827, #6828, #6829, #6830, #6831, #6832, #6833):** the
  XST corpus's VHDL shaper read a target's selectors one index group at a time (`(\.\w+|\([^;]*?\))*`), which
  backtracked exponentially on a read followed by many `)(` (#6833, js/redos): one span of indexes and slices now, its
  fields before and after it, the same targets (test/designs-corpus/xst-vhdl.mjs). The optimality-gaps review's LaTeX
  put a URL's backslash into `\href` and `\url` as it was, the start of a TeX command (#6831, #6832,
  js/incomplete-sanitization): percent-encoded now, as a browser sends it (scripts/optimality-gaps.mjs). Four tests
  built a regular expression from a file's name or an identifier with escapes of their own, a few characters each
  (#6826–#6830): core/escape.js's `escRegExp` now (project-zip, url-pathname, UI pico-debugger and try-python). Tests:
  designs-corpus-xst (a read followed by 40 `)(` at once; a target's fields and indexes still a write), optimality-gaps
  (a link's backslash).
