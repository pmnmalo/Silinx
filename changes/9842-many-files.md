In short:

- **Projects of many files:** Check Syntax and, for an assistant, the project's information take a time that grows with
  the number of files, not with its square: with 2000 files, a few seconds at most.

In detail:

- **A project's sources read in one pass (#9842):** the local server lists each folder once for the whole reading
  and resolves the project's folder once, instead of again for every file; `project_info` and `check_syntax` read each
  source once in a call, not five times and twice. With 2000 files in one folder, `project_info` lists 90 folders instead
  of 30 116 and opens 2 014 files instead of 10 022. Every file is still checked on its own (a hidden one, a link out of
  the project, the file once open), and nothing is kept between two calls.
