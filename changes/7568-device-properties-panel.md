In short:

- A device's Properties… (its row's menu in the Design pane) shows the bench's Properties panel even when it is folded,
  and opens it over the canvas on a narrow window.

In detail:

- **A device's Properties… shows the panel (#7568):** it opened the bench's Circuit editor and selected the device, its
  properties in a folded panel (nothing seemed to happen) or, on a narrow window, behind the closed ☰ Properties. The
  Circuit editor's `showProperties()` unfolds its Properties panel and, on a narrow window, opens it over the canvas
  (web/js/narrow.js showSidePanel); Properties… calls it after selecting the device. Test: the UI test
  device-properties-panel (folded, then a narrow window), which fails before.
