In short:

- **Read-only views without their path:** a file as a version or a commit had it, a translation and a compare show
  only their read-only notice in the toolbar; a compare's counts are in its status line.

In detail:

- **Read-only views' toolbars and a compare's status line (#8603):** a file as a version or a commit had it and a
  translation no longer repeat the file's path or name in their toolbar (the tab's tooltip has it); the text compare's
  toolbar is its read-only notice alone, its two sides' names the heads of their columns and "N line(s) changed" in its
  status line, which it did not have; the drawing compare's "N added, N removed, N moved or changed" left the newer
  side's notice for the compare's status line, its last line (docs/UI-GUIDELINES.md).
