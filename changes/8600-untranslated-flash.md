In short:

- In Portuguese, the Schematic editor's moved-connections, net-name and I/O-marker messages, the ASM chart's case box's and the Part editor's "Trying it" are translated.

In detail:

- **Untranslated messages (#8600):** five texts had no Portuguese translation, and `test/web-i18n.test.js` did not scan
  the Schematic and ASM editors' `flash('…')`; its label scan reads them now, and the Part editor's status item is in its
  list of audited texts.
