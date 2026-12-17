In detail:

- **dark-contrast's dialogs closed as the user closes them (#8791):** the UI test closed its dialogs by removing them from
  the page, which left the command that opened one recording; since #8390 the next menu command waits for it, and Rename…
  never came. Each dialog is now closed by its ✕, innermost first.
