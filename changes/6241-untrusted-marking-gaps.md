In detail:

- **The MCP's untrusted-content marking, its gaps closed (#6241):** `import_project`'s result is always labelled (the
  names its zip or folder chose: the files, the missing and extra ones), with no warning too, and `git_clone`'s by
  default, as the project they make (`OUTSIDE_PROJECT`, `server/mcp-util.js`: the tools with no project input that make one from outside; the
  others, `open_link`, `follow_project`, `part_libraries`, `git_repositories`, label what they hold already); a
  look-alike of the label's end line is neutralised with invisible characters in it too (zero-width, joiners, bidi
  controls, variation selectors, the soft hyphen) and with its letters' Cyrillic, Greek or full-width look-alikes; a
  tool's progress notifications (a job's last log line) are neutralised the same way. SECURITY.md: the list of
  labelled results, and `program_prom` (#4751), which it said did not exist, under the trust gate (`startProm`).
