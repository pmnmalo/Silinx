In short:

- **The Start tab only while no project is open**: opening a project hides the Start tab and its page (the Design page in
  front); closing it brings them back. The Start page's Project Commands are New Project…, Open Project… and Import
  Project…; Export Project and Close Project are the toolbar's and the File menu's. Where the projects are kept stays on
  the Start page.

In detail:

- **The Start tab hidden with a project open, again (#8936):** the maintainer's decision brings back what #8874 did and
  #8918 undid: with a project open the side panel has no Start tab, the Start page asked for (a command, a kept view) is
  the Design page, and a project opened from the Start page shows the tab last chosen or Design; Close Project (and a
  change of where the projects are kept, which closes it) shows the Start tab and page again. The Start page's Project
  Commands drop Export Project (.zip)… and Close Project again (#8840's, brought back by #8918), which need an open
  project. *Where Projects Are Kept* stays on the Start page (#8918). The specification (UI-GUIDELINES) and the user
  guide say it; the UI tests of the Start tab and its commands as #8874 and #8892 had them, the Start tab's own test the
  regression test.
