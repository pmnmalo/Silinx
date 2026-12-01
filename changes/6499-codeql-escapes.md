In detail:

- **CodeQL's escaping and identity-replacement alerts #236–#238 (#6498, #6499, #6500):** the text editor's
  scrollbar marks search the selected word escaped by core/escape.js's escRegExp (web/js/editor-marks.js; the word
  is letters, digits, `_` and `$` only, so nothing could be injected before, the alert's pattern is gone); two
  tests' no-op idioms written plainly (test/part-check.test.js's `%20` address, test/skin-svg.test.js's `"/>`
  replaced by itself). The UI test editor-view checks a `$` word's marks, whole occurrences only.
