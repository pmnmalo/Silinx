In short:

- **A damaged project in the browser edition:** a project whose `silinx.json` cannot be read (a merge's marks in it, for
  example) is now listed as damaged, with why, instead of missing from Open Project; it can be deleted.

In detail:

- **A damaged `silinx.json` said in a workspace folder of the browser edition (#9800):** the project was not listed and was
  "not found", though its files were there, and one that was a JSON list was opened as a project. It is listed as damaged and
  its opening says why, in the local server's words (`core/project-json.js`: `readDescription`, `damagedMessage`, used by
  both). In the browser's storage a damaged entry is listed too, and can be deleted; neither is copied into a folder, nor
  recorded as trusted.
- **A folder that is no project never deleted as one (#9801):** in a workspace folder of the browser edition, deleting a
  name whose folder has no `silinx.json` moved that folder to the `.trash`; now it is refused, as in the local server. A new
  project that cannot be written whole there leaves no folder with its name.
