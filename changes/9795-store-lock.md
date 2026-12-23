In short:

- **Two changes at once:** two files of a project saved, renamed or deleted at the same time in the browser edition, in two
  tabs too, no longer lose one's place in the project; two New Projects of one name at once are never both made.

In detail:

- **The browser edition's operations on a project one at a time (#9795, #9796):** a file written, renamed or deleted, a
  project saved, trusted, renamed or deleted, runs whole before the next one on that project, in the page and, by the
  browser's Web Locks, in its other tabs, as under the local server's project lock. Two at once lost an entry of
  `silinx.json`; two saves over one revision were both taken in the browser's storage, the first one lost, and the
  workspace folder's refusal named the bench's file.
- **New Project under its name's lock in the local server (#9797):** two at once were both made, one over the other; the
  second is refused, "project 'n' already exists".
