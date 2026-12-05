In detail:

- **The server's test of a page's style hashes compares the CSP's directive as text (#7295):** test/server-api.test.js
  no longer builds a RegExp of the hashes with an escape that left backslashes out (CodeQL's incomplete sanitization):
  the `style-src` directive of asm-demo.html's policy is split out and compared whole.
