In detail:

- **CodeQL alert #233 (#6346):** test/mcp-fsm-dont-care.test.js built a RegExp from a drawing's path with its dots escaped
  only (`js/incomplete-sanitization`). The path is the test's own constant, so nothing could exploit it, but it now goes
  through the one RegExp escape, `escRegExp` (core/escape.js, #4772), and the next analysis closes the alert.
