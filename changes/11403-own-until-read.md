In short:

- **File Changed on Disk:** a text this page wrote before, put back by another program after it changed the file, is asked about
  as any change of its, never written over.

In detail:

- **The page's last write is its own until it reads something else there (#11403):** a text read in a file, with no write of the
  page's own on its way, that is not the one it wrote last is another program's, and the earlier one the page's no longer
  (`ownTexts`, `core/text-tag.js`); the project's files read at once too. The bench read while the project's save writes it is
  the page's own. In the browser edition too.
