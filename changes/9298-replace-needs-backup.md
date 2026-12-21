In short:

- **An import never replaces a project it could not back up:** in the browser's storage, the project is kept and the
  reason said.

In detail:

- **No backup, nothing deleted (#9298):** an import that replaces a project deleted it even when its backup had failed;
  with no `.trash` folder (the browser's storage), an import that then failed left nothing. It now stops before deleting.
