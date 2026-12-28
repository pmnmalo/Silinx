In short:

- **A rename or a deletion cut short is finished:** when Silinx stops while it renames, moves or deletes a file, a folder or a project, the
  project's next opening finishes it, or takes it back, and the console says so.

In detail:

- **A file's change noted (#11406):** a file or a folder renamed, moved or deleted when the server stopped left the project naming files
  that were not there. The change is noted in the project's hidden folder before it starts, and finished when the project next opens.
- **A project's rename noted (#11407):** Rename Project stopped halfway left a trusted project untrusted, or, for a change of case, out of
  the list. It is noted in the configuration folder and finished, the project's own trust record with it, when the projects are next listed.
