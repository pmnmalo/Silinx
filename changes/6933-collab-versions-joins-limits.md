In detail:

- **A shared project's versions and joins bounded (#6933):** the owner does an editor's Save Version and Restore
  requests at most 4 of each editor's and 20 of all editors' every 10 minutes (`core/collab-versions.js`
  `REQUEST_LIMITS`), the others answered refused ("too many requests of the versions: try again in a few minutes"),
  nothing saved for them; a version saved at an editor's request is marked so in the owner's store and, when the store
  is over its count or its bytes, the oldest of those go first, named or not, then the owner's unnamed ones
  (`core/versions.js` `pruneVersions`): an editor's versions never keep the store past its limits, nor push out the
  owner's named ones. In the browser edition, where a deletion is for good (no .trash), the project is kept as a
  version ('before Delete') before an editor's deletion is written. The owner's answers to joins, each the whole
  document, are paced by the bytes they send (`core/collab-joins.js`: 32 MB at once, then 256 KB a second; a client 3
  times in 10 s; a burst of joins of the same client one answer; a join that waits answered later, dropped when its
  client leaves); a room forwards its owner 64 joins at once, then one a second, the next refused (a follower's
  reconnect tried again, `core/collab-room.js` `joinRate`, `joinBurst`).
