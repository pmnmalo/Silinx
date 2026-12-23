In short:

- **Commit to GitHub from a workspace folder, in the browser edition:** pictures and other binary files are no longer
  damaged in the repository. One committed damaged before shows as changed: commit it again to repair it.

In detail:

- **The browser edition's Git carries a file's bytes (#10085):** with the projects in a workspace folder, a commit sent
  each file as its text, so a picture arrived damaged on GitHub and a source in Latin-1 in UTF-8. A file that is not UTF-8
  text is now compared, committed, cloned, pulled and merged as its bytes. A Latin-1 source changed on both sides is still
  merged by its lines, and stays in Latin-1. A repository's pictures, left on GitHub before, now come with a clone, and
  with the next pull that brings commits. The browser's own storage, which keeps text only, is as before.
