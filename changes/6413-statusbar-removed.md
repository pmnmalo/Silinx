In detail:

- **The hidden status bar removed (#6413):** the ISE style interface's status bar, hidden in the Silinx interface
  (#1039), is gone from the page (`#statusbar`) with what wrote to it, shown nowhere: app.js's `status()` (the processes'
  progress, Saved, Check Syntax / Check Constraints OK, the schematics' Reading and Drawing, Loading Yosys), the
  drawings' `hdlStatus`, the device's text and the browser edition's storage (`updateStorageStatus`; the Start page's
  Where Projects Are Kept says it, in red for the browser's storage, #4957), their style rules and translations. The
  bottom task tabs placed below the console, as before. Each document's own status line stays. Tests: silinx (no status
  bar in the page, the scripts or the style sheets), app-modules; UI standalone and browser-folder-offer (the storage
  read on the Start page), projects, project-kind-step and design-only-dialogs (the device in the Design pane), editing,
  text-editor-bar, open-toolchain.
