In short:

- **Your own skins:** View ▸ Skin ▸ Import Skin… adds a skin from its file: colours and small drawings for the
  window's frame. It is checked before it is kept in this browser. Export Skin… saves one, and Remove Skin… removes
  it.

In detail:

- **The user's own skins (#6347):** core/skin-store.js keeps them in the browser's preferences (silinx.skins, at most
  20).
  - A skin's file goes through core/skin-check.js and core/skin-svg.js, the checks Silinx's own skins pass.
  - What is kept is the manifest written back from what passed, never the file's text. It is checked again each time
    it is read, and one that no longer passes is left out with a warning in the console.
  - web/js/skins-user.js has the Import, Export and Remove dialogs. A file over 64 KB is refused unread. The names are
    shown as text.
  - The console lines that quote a file's or a skin's text get no button from it.
  - View ▸ Skin lists the user's skins under Silinx's, their names not translated. They are view settings with no MCP
    tool (core/mcp-parity.js).
  - Tests: a corpus of hostile files refused with their reasons (unit and UI); the store's limits and replacement;
    kept skins changed outside Silinx; export and import back; no request to another host; the Portuguese labels.
  - SECURITY.md: "A skin from outside".
