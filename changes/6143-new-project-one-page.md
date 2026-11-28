In short:

- **New Project on one page:** the project's name, location and example to start from and its board, device and
  design flow are asked on one page, *Create New Project*: the wizard is Project Mode, Create New Project, Project
  Summary. It no longer asks the synthesis tool, the simulator nor the VHDL standard: the device's tool (Silinx; AMD
  Vivado on the Artix-7, Intel Quartus on an Intel board) and SSim, changed in Design Properties. The window keeps
  one size through its pages and cards.

In detail:

- **New Project's Create New Project and Project Settings pages merged (#6143):** one page (`web/js/wizards.js`), the
  name's fields first, then the device and design flow, the fields that do not apply to the mode or the board hidden as
  before (a Circuit project's and a System's none, a System its note; a processor board its board and a Pico's Python
  firmware); its Synthesis Tool, Simulator and VHDL Source Analysis Standard rows removed (the device's first tool, as
  before, shown in the summary; the standard was never used); Family, Device, Package and Speed two by two so the page fits a 1280 x 800 screen with no scrolling, one by
  one on a narrow screen; one height for every page (`new-project-wizard`), the Board card's Board Type's place kept
  while another card is chosen (`web/js/project-kind-step.js`); the name checked on its Next as before. Both interfaces; the title *Project Settings* and the three rows' labels gone from
  the translations. The MCP's `new_project` unchanged. The UI tests that went through the wizard take one page fewer;
  `test/ui/new-project-one-page.test.js` covers the page in each mode, in Portuguese, and its fit.
