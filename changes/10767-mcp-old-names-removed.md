In short:

- **The MCP server's old names `node`, `nodes` and `system`, kept beside the new ones since 16.0.0, are gone:** a client that
  still uses them takes `device`, `devices`, `deviceDetails`, `benchModel` and `bench`. In 16.1 two answers
  keep theirs: a new project's with a processor board (`node`, `system`) and `set_top`'s (`system`).

In detail:

- **The MCP's old names removed (#10767):** `program_board`'s and `serial_terminal`'s argument `node` is `device` (`node` is
  refused, as any unknown argument), and so is `node` in their results; `program_board`'s `nodes` is `devices`;
  `project_info`'s `nodes` is `deviceDetails` and its `system` is `benchModel`; `new_project`'s `system`, for a project
  started `multi`, is `bench`. Not every old name is gone: the answers of `new_project` and `new_project_from_example` for a
  processor board keep `node` and `system`, and `set_top`'s keeps `system`, having no new names beside them yet (#10872).
  The other tools' `node` (`run_process`, `set_top`, `new_source`…) is no old name and stays. Projects and files saved with
  16.0.x open as before.
