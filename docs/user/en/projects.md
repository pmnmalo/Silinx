# Projects: versions, git and sharing a project's files

[User's guide](README.md)

A Silinx project is a folder. At its root: its `silinx.json` (the project's settings) and its bench, `bench.circ.json`
(what the project holds: a breadboard and its parts, the boards, the cables between them). Each device on the bench has
a folder of its own, named after it: a Basys2 alone on the bench keeps its sources in `basys2/src/`, its test
benches in `basys2/sim/` and its constraints in `basys2/constraints/`; the boards of a bench of several devices keep theirs in
`fpga/`, `pico/`… A project with no device on its bench keeps its drawings in `src/`, the bench's own; a board placed on it gets its folder at once
(`basys2/`, its constraints file named there), the drawings staying in `src/`, the bench's own, until a module is moved
into the board with its **Move to**. The modules the devices share are in the project's
**Library**, `lib/` (its test benches in `lib/sim/`; see [the Design pane](designing.md#the-design-pane)), and `build/`
holds what the tools made, the bitstream among them. This page says where projects are kept, how they go from one
computer to another, and how their history is kept: by Silinx's own versions, or by git and GitHub.

## Where projects live

- **In the browser**, at first: the projects are kept in this browser, on this computer. Clearing the browser's data
  deletes them, so keep a copy: a project kept only in the browser and not backed up for 7 days is said once in the
  console when it opens, with **Export Project (.zip)** and **Store Project in a GitHub Repository…** beside it.
- **In a folder of your disk** (Chrome and Edge): *File ▸ Open Workspace Folder…* (also on the Start page) and a
  folder chosen, for instance a new `Silinx-projects` in your Documents. Each project is then an ordinary folder in
  it, which can be zipped and handed in. *File ▸ Copy Browser Projects to the Folder* copies the projects you had in
  the browser; *File ▸ Use Browser Storage* goes back to the browser. Firefox and Safari cannot open a folder: there
  the projects stay in the browser.
- **With Silinx running on your computer** (the local server), in `Silinx-projects` in your user folder at first, as
  ordinary folders: copied, backed up or zipped as any other. *Change Folder…* in Open Project picks another folder of
  your disk (one of yours, not a system folder nor your home folder itself); Silinx remembers it the next time it
  starts. When Silinx was started with `SILINX_WORKSPACE`, the folder is that one and is changed there.

The Start page's **Where Projects Are Kept** (the Start page is shown while no project is open: *File ▸ Close Project* brings it back) says where the projects are kept: in the
browser, the browser's storage or the folder, with *Reopen <folder>*, *Open Workspace Folder…*, *Copy Browser Projects
to the Folder* and *Use Browser Storage*; with Silinx running on your computer, the workspace folder, its path, and
*Change Folder…*: a folder browser of your disk (*Up*, *Home*, a folder's name to go into it, or its path typed and
Enter), *Choose This Folder* making it the workspace folder. *File ▸ Open Project…* lists the projects of that place.
In the browser, a refresh for which the browser asks for its permission to the folder again leaves the project closed until
you give it: the middle of the window says which project waits, and its *Reopen <project>* button asks for the permission
and opens the project where it was.
*File ▸ Rename Project…* renames a project and its folder (a git
repository's too, its GitHub repository kept).

## Export and import

*File ▸ Export Project (.zip)…* first asks the software the zip goes to: **Silinx** saves the whole project (its
drawings included), **Xilinx ISE** a zip that opens in Xilinx ISE 14.7. **LibreLane (chip)** and **Tiny Tapeout (chip)** make [a project for a chip](verifying.md#a-project-for-a-chip) of one
module. *File ▸ Import Project…* takes the first two back:
a Silinx project's zip or its folder (the one with its `silinx.json`), or an ISE project, its folder, its `.xise` or a
zip, its schematics too. Its **Project:** row has one **Choose…** button, for the project's **Folder…** or its **.zip /
.xise file(s)…**; you can also drop the folder or the zip on that row. There is no format to pick: Silinx finds it in
the files and says what it found ("Xilinx ISE project: traffic.xise"); a folder with both a `silinx.json` and a `.xise`
is imported as the Silinx project. An AMD Vivado (`.xpr`) or Intel Quartus (`.qpf`, `.qsf`) project is not imported yet,
and a folder or zip with no project file is refused, the console saying why. The project's name is made from what you
chose, unless you typed one. An imported project came from outside: it runs AMD Vivado or Intel Quartus Prime and programs a board only once you press
**Trust Project** in the console.

## The project's versions

Silinx keeps versions of the project as you work, to go back to when something went wrong: each one the whole project,
its files and its settings, at a time (a picture
or another file that is not text too, up to 8 MB; one it cannot keep is said, and a restore leaves it alone).

- **By hand**: **Save Version…**, in the menu of the project's row in the Design pane (right-click the project's
  name), keeps one now, with a name if you give it one ("before the lab", "handed
  in"). A version with a name is never dropped.
- **On their own**: one as the project is saved, once it is quiet (at most one every ten minutes, and none when
  nothing changed), and one just before each command that replaces or removes files: Remove from Project, Delete, a
  conversion, an import, Merge Contribution, a git pull or merge. These are kept all for an hour, then
  one an hour for a day, one a day for a month.

**Versions…**, in the same menu, lists them, the newest first: when each was made, its author, what made it, its name and how
many files it added, changed and removed. The one selected shows its files that differ from now: **Open** opens a file
as the version had it, read only; **Compare** shows it beside the project now (a drawing by its objects, any other file
by its lines); **Restore** puts that one file back. **Restore Project** puts the whole version back; the project as it
was is first kept as a version, so a restore can be undone too.

The versions follow a project that is renamed, and go with one that is deleted: a new project of the old name starts with
none. In the browser edition, the console warns when the browser's storage refuses to delete them (#10557).

**A source's history**: **Versions…** in the menu of a source's row (a module in the Design pane, any file on the Files
page) lists only the versions that changed that file, the newest first, each saying whether it added, changed or
removed it, with **Open**, **Compare** (with the file now) and **Restore** (that file alone, the project kept as a
version first). A module drawn as a schematic, a state machine or another drawing shows its drawing's history: its HDL
is made from it.

![The versions of a project, kept by hand](../../images/versions.webp)

The versions stay on this computer: in the browser's storage, or in a hidden folder of the project with the local
server. They are not in an exported zip, and they are not commits: for a history kept elsewhere and shared, use git.

## Merging a copy back (Merge Contribution…)

A teacher hands out a project; each student or group works on a copy, at home. *Project ▸ Merge Contribution…* brings
a copy back into the project, from its folder or from its zip: **Choose…** picks either (Folder… or .zip file…), or
drop it on the Contribution row; Silinx checks it is a Silinx project and says so. A copy remembers where it came from, so the merge is
three-way: what only one side changed is taken, a drawing both changed is merged by its objects (a state each side
added: both kept), and a text file by its lines, the same lines chosen in the **merge view** (Mine, Theirs, Both, or
written by hand), never with conflict markers. *Project ▸ Undo Merge* puts the project back as it was. Detail:
[merging a group's work](features.md#merging-a-groups-work-merge-contribution).

## A project on GitHub

The side panel's **Collaboration** tab gathers git's commands (the same are in the menus, and in the project's
right-click menu in the Design pane, under Git):

- **Open from GitHub Repository…** opens a project from a repository, a GitHub Classroom assignment's too;
  **Store Project in a GitHub Repository…** makes a repository of a project.
- **Commit…**, **Push to GitHub** and **Pull from GitHub** send the project and bring the others' changes in. A
  drawing changed on both sides is merged by its objects, a text file by its lines; the conflicts are chosen in the
  merge view.
- **New Branch…**, **Switch Branch…** and **Merge Branch…**: a branch per person of a group, another one's branch
  merged into yours.
- **Changes…** lists the files changed since the last commit (the Design pane marks them too), **History…** the
  commits, a file opened as it was in one; **Compare** shows a drawing's two versions side by side: a commit's and the
  one before, or, with two commits ticked, any two.
- **Submit as Pull Request…** hands your fork of a teacher's repository in to it, as a pull request
  ([by pull request](classroom.md#5-without-github-classroom-by-pull-request)).
- The last push's **GitHub Checks**: what GitHub's workflows said of it, a Classroom test's verdict among them.

When the project's git status cannot be read, Silinx reads it again by itself, and the Git commands are disabled until
it answers; the console says so, once, only if the failure lasts.

With Silinx on your computer, git signs in with its own credentials (`gh auth login`, Git Credential Manager or an SSH
key): Silinx never asks for a password. In the browser edition there is no git, so the same commands go through
GitHub's API: *Sign in with GitHub…* first (a public repository opens without it), and **Commit and Push…** in one
step. Detail: [a project on GitHub](features.md#a-project-on-github-git-a-github-classroom-assignment), and
[GitHub Classroom](classroom.md).

## Editing in VS Code

With Silinx running on your computer, a project's text files open in VS Code (or VSCodium, Cursor): **Open in VS
Code** in a source's right-click menu in the Design pane, or in its tab's menu, at the cursor's line; **Open Folder in
VS Code** in the project's menu. What is saved there shows in Silinx at once. A drawing's HDL is not offered: the
drawing makes it. It is not in the browser edition. Detail: [editing in VS Code](features.md#editing-in-vs-code).

## For an AI assistant

The MCP server does the same ([Silinx for an AI assistant](ai-mcp.md)): `export_project` and `import_project`,
`versions` (`save`, `list`, `diff`, `restore`), `contribution` (`preview`, `merge`, `undo`) and `git` (clone, commit,
push, pull, branches, checks…).
