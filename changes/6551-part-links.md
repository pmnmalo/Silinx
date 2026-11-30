In short:

- Circuits: a part shared by its link: ⋮ ▸ Copy Part Link in the Parts panel; the link opens Silinx on the part, which
  you add to your library or the project.

In detail:

- **A part's link, phase 5 (#6551, #6394):** `core/part-link.js`: `#part=` and the package (its text written back,
  deflate-raw, base64url), as a design's link, no server; read untrusted (the link's length capped at a design link's,
  its text inflated no more than 64 KB, the package checked as an import checks it). The Parts panel's ⋮ ▸ Copy Part
  Link (a project's part, your library's: the clipboard and the console). Opened at start-up or given to the running app
  (`web/js/part-link-open.js`, `web/js/link-hash.js`): the hash cleared, the part shown as text in a dialog (its number,
  name, behaviour, description, source, author, licence), added to your library or the open project only by the user's
  choice; a broken or refused link said in the console. MCP: `export_part` with `link` returns it, `import_part` with
  `link` imports it. SECURITY.md; docs: circuits. Tests: part-link (round trip, broken and hostile links, a zip bomb),
  mcp-parts, UI part-link (copied, given to the app, at start-up, into the project and the library, refused ones,
  Portuguese).
