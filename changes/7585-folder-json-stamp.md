In detail:

- **A workspace folder's silinx.json read again only when it changed (#7585):** after #7578 a workspace folder's
  project read again read only its changed files, but still its silinx.json at every read (four as a project opens), and
  every project's silinx.json at every list of the projects (the Open Project dialog, the start page). Now silinx.json
  is read through the same date-and-size stamp, one per project for the read and the list, dropped when Silinx writes it
  and when the project is deleted or renamed. Silinx's own save and another program's edit are seen as before. Test:
  project-store (silinx.json's reads counted: none for four reads and two lists, one after a save, one after an edit).
