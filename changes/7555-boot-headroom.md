In detail:

- **Room at start-up (#7555, #5093):** main measured 3651 KiB eager, over its 3650 KiB budget, once several pull requests
  that each fitted had merged. git's and Merge Contribution…'s Portuguese (their dialogs' alone) are loaded after
  start-up now, as the circuit editor's are (web/js/i18n.js lateDictionaries), and merged where they were: their labels
  but those an earlier module translated, their patterns behind those of the modules merged after them and ahead of the
  others, so every text translates as before (the merged dictionary compared with main's: the same). The eager bundle:
  3634 KiB, 16 KiB of room; the budget unchanged. Test: i18n-late (their places).
