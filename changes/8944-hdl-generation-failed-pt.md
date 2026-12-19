In short:

- **Portuguese:** a schematic's Check says "A geração do HDL falhou: …" when its HDL cannot be made.

In detail:

- **"HDL generation failed: …" translated (#8944):** the Schematic editor's Check line (`web/js/sch-check.js`), a
  template literal the label scan does not read, has its Portuguese pattern (`web/js/i18n-schematic.js`).
