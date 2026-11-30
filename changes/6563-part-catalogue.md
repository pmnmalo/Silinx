In short:

- Circuits: Parts Catalogue… in the Parts panel, Silinx's online catalogue of parts: search it, then add a part to the
  project or your library.

In detail:

- **The online catalogue of part packages (#6563, #6394):** a repository of its own, pmnmalo/silinx-parts (its parts
  and an index of their sizes and SHA-256), pinned by Silinx at a commit and its index's SHA-256
  (`core/part-catalogue.js` CATALOGUE_PIN, followed by pins.yml); the index read only when its bytes are the pinned
  ones, a part's file only when they are its index's, then read as any package. The Parts panel's **Parts Catalogue…**
  (`web/js/part-catalogue-dialog.js`: its parts searched, the one picked shown, added to the project or saved to your
  library as Import Part… does), the MCP's `part_libraries` with `packages` and `import_part` with `catalogue_part`
  (fetched by the server from its allowed hosts, kept for offline use: `server/kicad-libraries.js` pinnedFile).
  `scripts/part-catalogue.mjs` builds and checks the catalogue's index for its CI (each part read, its tests run) and
  moves the pin (`--pin <commit>`, the tests' copy too). `core/part-check.js` checkIdentity: a part's identity checked
  as before, for the index too. Docs: circuits; SECURITY.md. Tests: part-catalogue, mcp-part-catalogue, UI
  circuit-part-catalogue (Portuguese), circuit-part-packages.
