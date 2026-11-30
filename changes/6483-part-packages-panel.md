In short:

- Circuits: the Parts panel's **Project parts** with **Import Part…** and **New Part…**, each part's **⋮** menu (Edit
  Part…, Export Part…, Save to Your Library, Remove…), and **Your library** (this browser's): parts of your own with
  their own behaviour, from a `.silinx-part.json`.

In detail:

- **Part packages in the circuit editor (#6483, #6394):** `web/js/circuit-part-packages.js` (loaded on first use): Import
  Part… (a file picked, over 64 KB refused unread, checked by `core/part-check.js`, into the project's `parts/` or your
  library, a part of the same id replaced once confirmed), New Part… and Edit Part… (the package's JSON, its reason
  beside it when it is refused), Export Part… (downloaded, written back from what passed), Save to Your Library, Remove…;
  your library in the page is this browser's storage (`silinx.parts.library`), checked again on every read, a part left
  out said once; a click on one copies it into the project and places it. The Parts panel (`web/js/circuit-parts-panel.js`)
  shows the project's packages apart from its KiCad parts, with their tools under their heading and a ⋮ button kept
  clear of an overlay scrollbar; the canvas draws a package's drawing as a `data:image/svg+xml` image over its body
  (`web/js/circuit-draw.js`); Part info (`core/circuit-part-info.js`, `web/js/circuit-side.js`): "Simulated by its truth
  table", its package, revision and SHA-256. The console's lines that quote a package take no button. Portuguese labels.
  Docs: circuits; SECURITY.md: the page's library. Tests: UI circuit-part-packages (hostile files refused with their
  reasons, nothing kept or run, no request out, a name that is HTML shown as text; your library; New Part…'s check; the
  ⋮ menu; Portuguese), circuit-kicad updated.
