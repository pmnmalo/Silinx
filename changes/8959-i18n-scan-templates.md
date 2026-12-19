In short:

- Portuguese: the Undo / Redo question, Program PROM's question, the constraints of another board, Set Top Module's
  question, Update Constraints' question, the schematic's "Placing …", a check's Started / Process lines and four
  reasons of the server (Identify, Arduino's upload, a project not found) are translated.

In detail:

- **The i18n test scans more forms (#8959):** `test/web-i18n.test.js` also reads an element's `text: '…'` (but one
  marked `data-no-i18n`) and its `'aria-label'`; Virtual, Bin, Hex and Dec are the same in Portuguese. The new
  `test/web-i18n-templates.test.js` reads every message or label of `web/js` built as a template literal (toasts,
  console lines, dialogs, labels, titles), fills its holes with sample values (a ternary's strings, a constant's value,
  a name, a number) and checks that it is translated; the templates the samples miss are on a reviewed list, each with
  the values that reach its translation or the reason it has none (a board's silkscreen, XST's diagnostic form, the
  same words in Portuguese, a note's key, an element marked `data-no-i18n`). The ten it found untranslated are
  translated, and so are the four reasons of `server/` that the conformance audit found English inside a translated
  console line (`no Identify sign for the board …`, `the Silinx toolchain made no bitstream of the identifying
  design`, `its upload needs arduino-cli on the local server: …`, `project '…' not found`), the Identify line now
  translating its reason. The rest of `server/`'s reasons are listed on the issue as a follow-up.
