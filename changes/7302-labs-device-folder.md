In detail:
- The guided labs work in a project whose files are in its device's folder: a lab's file and drawing checks find `src/…` and `constraints/…` there (`basys2/src/…`), and New Source's guided lab goes to the project's `labs/` folder, not the device's (Fixes #7302, Fixes #7299).
