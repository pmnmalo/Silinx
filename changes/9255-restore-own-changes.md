In short:

- **A version restored says its own line alone:** Restore Project, and a file's Restore, no longer say "Changed outside
  Silinx: …" of the files the restore itself wrote or removed.

In detail:

- **A restore's writes are the page's own (#9255):** the local server told the page that restored a version its writes as
  another program's: the console said "Changed outside Silinx: … (deleted)", "… reloaded" and "… closed". The restore's
  request holds the project as a save's does (`server/server.js` `KNOWN`), so another program's change made meanwhile is
  still told as one, and the project's other tabs are told "Changed in another tab: …". The restore's answer lists every
  file it touched (`changes`: the renamed ones, `silinx.json` and a drawing's HDL made again too), which the page's open
  documents are read again by, those of a removed file closed; an editor's restore done at a shared project's owner the
  same; both editions.
- **In Portuguese too (#9255):** the console's lines of the files changed outside Silinx, in another tab or by the owner of
  a project followed ("Alterado fora do Silinx: …"), and the question on a document edited while its version is restored.
  Tests: `test/server-versions.test.js`, `test/versions.test.js`, `test/i18n-disk-changes.test.js`; UI
  `test/ui/versions.test.js`.
