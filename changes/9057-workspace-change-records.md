In detail:

- **The workspace folder's checks (#9057, #9058):** a project already in the folder chosen, with no trust record, waits
  for Trust Project; Silinx's records of the projects are of their real folders; a hidden folder, an
  application's data and a Windows network folder are chosen in the interface only (Change Folder…). Tests: `test/workspace-folder-records.test.js`.
