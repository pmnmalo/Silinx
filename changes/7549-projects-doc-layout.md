In detail:

- **The user's guide on a project's folder (#7549):** docs/user/en/projects.md (and getting-started.md's workspace
  folder, features.md's Module Wizard) still described a project as `src/`, `sim/` and `constraints/`; they say its
  layout now: `silinx.json` and its bench `bench.circ.json` at the root, a folder per device (`basys2/src/`,
  `basys2/sim/`, `basys2/constraints/`; a multi-device project's `fpga/`, `pico/`…), a Circuit project's `src/`, the
  Library `lib/`, and `build/`.
