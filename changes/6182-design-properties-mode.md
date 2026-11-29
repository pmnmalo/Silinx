In short:

- **Design Properties' Project Mode:** Circuit, Board or System, as New Project asks it, in place of the old Project
  Kind's four choices; another mode chosen there changes the project as Project ▸ Change Mode… does, what it does said
  as it is chosen.

In detail:

- **Project Mode in Design Properties (#6182):** `web/js/mode-change-ui.js` (`modeField`): New Project's three modes
  (`core/project-mode.js` MODES: their labels and words), the project's chosen; another one's plan from
  `core/mode-change.js`, as Change Mode… and the MCP's `set_design_properties` `mode`: going down, what is lost (an FPGA
  project's HDL of its own included, it stays on the disk); going up, what is done, Circuit → Board's board the dialog's;
  a refusal disables OK; the console's lines as Change Mode…'s. The Project Kind field, its profiles (Embedded / SoC:
  the MCP's `profile` alone now) and its helpers (`web/js/project-kind-ui.js`) removed; no *Project Kind* left in the
  interface, the translations, the MCP's descriptions (`set_design_properties`) or the docs. A System's node refusal
  names Change Mode… (`core/project-profile.js` nodeKindRefusal). UI tests: `design-properties-mode` (both interfaces,
  Portuguese, the warnings), `design-only`, `system-new-project`, `board-top`, `undo`; two Circuit summaries' tests left
  stale by #6176 fixed (`design-only`, `project-kind-step`).
