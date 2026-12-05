In short:
- Implement in… and dragging a module onto an FPGA's row of a multi-device bench put the module in that FPGA's Modules: its source stays where it is, so that several devices can use it.

In detail:
- **The module listed, not moved (part of #7197, step 2 of the maintainer's shared modules):** Implement in… a multi-device project's FPGA adds the module to its Modules, its source and its drawing's language as they are (`core/implement-in-apply.js`; a microcontroller still gets the file in its folder until its code is made in its own language); the Design pane's Modules dropped on an FPGA's row of the Hierarchy do the same, a microcontroller refusing it, a single device's row saying it is its own (`core/module-drop.js` listModule, `web/js/design-modules.js`). Portuguese. Docs: circuits-reference.md, designing.md. Tests: implement-in, module-drop, UI design-modules.
