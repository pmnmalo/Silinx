In short:

- **Live sharing:** the owner is no longer asked "File Changed on Disk" for what the sharing itself wrote, and "Load from Disk"
  loads the file as it is when it is answered, so that no line written meanwhile is lost.

In detail:

- **File Changed on Disk asked for another program's change only (#11393):** a save that finds the file changed waits for the
  page's own writes of it on their way, 10 s at most, and reads it again when one ended meanwhile (`readSettled`, `core/text-tag.js`); refused
  because of them, it is tried again after the last. A change told when the disk has what the live sharing wrote last is not
  asked about. The browser edition the same way.
- **Load from Disk loads the disk's text at the answer (#11393):** it loaded the one read before the question, in the owner's
  editor and, in a project shared live, in everyone's.
- **A line just typed kept when its file is told changed (#11392):** the file read before a save of the page's own that ended
  meanwhile is read again, in any project, and no longer put over what the save wrote.
