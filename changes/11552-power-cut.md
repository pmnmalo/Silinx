In short:

- **A power cut no longer loses the trust in your projects:** cut just after New Project, a clone, a project's rename or deletion, or a
  change of the settings, the computer could come back with every project untrusted, the new one's files empty, or the settings at their defaults.
- **Damaged settings are kept, and said:** when Silinx's settings, or a record of its own, cannot be read, the console says so and the damaged
  file is kept beside the new one.

In detail:

- **Files flushed to the disk before they are counted on (#11552):** the configuration folder's records (the trusted projects, the renames
  under way), the settings, the parts library and the records of the GitHub clones are flushed, then renamed into place; the settings
  were written in place. A new project's and a clone's files are flushed before their folder is moved into place. The folder is flushed after
  the rename, on macOS and Linux. Checked by imitated cuts, not by a real one.
- **A damaged file of the configuration folder (#11552)** is kept as `<file>.damaged-<time>` before a new one is written, never replaced in
  silence; the console says it as a project opens.
