In detail:

- **The ISE style layout's tests removed (#6435):** what the UI tests and their helpers kept of the retired ISE style
  layout: the harness's setView without the Design pane's view radios, leftTab without the narrow screen's drawer
  button, its comments on that interface; the usability tests' project model without the ISE style's Design pane (the
  Simulation view's rows, the flow's files, a bench not simulated), its test with it, and the keyboard's menu bar by
  F10 out of its description; the checks of the parts no longer in the code (the menu bar's absence in a11y, app,
  tasks and silinx, the status bar's in tasks and text-editor-bar) and a test's branch for SILINX_UI_INTERFACE=ise
  (system-emu-worker). The checks that the parts do not come back (silinx's #6411, #6412, #6413, #6333, web-narrow's)
  kept. No change of the app.
