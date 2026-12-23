In short:

- In the browser, a refresh that needs the browser's permission to the workspace folder again says which project was open and
  reopens it, where it was, with one button.

In detail:

- **A refresh with the projects in a workspace folder no longer looks as if the project had been closed (#9997):** when the
  browser asks for its permission to the folder again, answers late or does not answer, the work area says which project was
  open, in which folder and why it is not open now, with a *Reopen <project>* button: it asks for the permission and reopens
  the project where it was. What could leave an empty Start page with no reason is now said in the console: a folder that
  cannot be listed, a project no longer in it, a folder the browser no longer remembers. A project whose `silinx.json` the
  disk does not give is listed, with why, as a damaged one. The start-up's lines about the folder's permission are
  in Portuguese too.
