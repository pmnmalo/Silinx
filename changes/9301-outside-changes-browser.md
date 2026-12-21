In short:

- **Browser edition, projects in a folder on the disk:** a file changed there by another program (an editor, Git, a sync
  client) is no longer overwritten: Silinx shows the change, or asks which version to keep when you have changes of your
  own in the editor, as the local server does.

In detail:

- **A workspace folder's files changed outside Silinx, in the browser edition (#9301):** the folder store compared a
  write with the text it kept in memory only, and the page was told of no outside change, so a save, a rename onto a new
  file and a save of `silinx.json` replaced what another program had written. The store now looks at the open project's
  folder as the local server's watcher does and tells the page ("Changed outside Silinx", "File Changed on Disk"); a write
  compares the disk's text first and is refused (412) when it is not the one its writer knew; `silinx.json` is merged, one
  that is no longer valid JSON never written over; a rename does not replace a file made meanwhile; a file is read as it is
  on the disk. In both editions, a document whose file's change is told is not saved until the change is shown or the
  question answered. The Open Project list's sorting no longer brings the browser edition's store into the start-up.
