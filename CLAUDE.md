# Working on Silinx

Silinx is an ISE-like FPGA IDE for teaching digital systems (Spartan-3E boards: Basys2,
Nexys2; also the Spartan-6, iCE40, ECP5, Gowin and 7-series boards, and design and simulation projects with no FPGA).
It runs in the browser or as a local server, with its own open toolchain (Yosys WASM, pack, place, route, bitgen) and
optionally Xilinx ISE 14.7 and AMD Vivado. These are the project's rules for
anyone changing it, people and AI agents alike. The README and docs/ describe the product;
[ONBOARDING.md](ONBOARDING.md) adds the setup, how several Claude sessions work together, a map of
the code and the lessons learnt.

## Development

- **Every bug, feature or to-do is a GitHub issue** (labels: bug / enhancement / documentation, plus
  an area label), even when it is fixed at once. The fixing commit says `Fixes #N`. Issues are
  public: no personal data, no hosts or addresses, no course projects' code.
- **Every change ships with its own tests**:
  - core logic: unit tests in `test/*.test.js` (node:test), covering normal cases, edge cases and
    error paths; compare computed results against an independent reference where possible;
  - anything visible in the app: a UI test in `test/ui/*.test.js`, which must pass in every interface of
    `INTERFACES` (`web/js/silinx.js`; the Silinx one alone since the ISE style one was retired, #6331; another run
    with `SILINX_UI_INTERFACE=<id>`), and in Portuguese when it adds labels;
  - generated HDL: compiled, elaborated and simulated, in VHDL and in Verilog;
  - a bug fix: a regression test that fails on the old code.
- **Every change keeps the specification current** (#7841): every change to the product's behaviour, and every decision
  of the maintainer on how it behaves, is written in the specification in the same pull request: `docs/PROJECT.md` (the
  project model, the Design pane, the modules' places and moves), `docs/SPECIFICATION.md` (benches, their devices, cables, the
  devices' interfaces), `docs/CIRCUITS.md` (circuits: the reference it points to, `docs/user/en/circuits-reference.md`),
  `docs/DRAWINGS.md` (the drawing editors: schematics and symbols, state diagrams, ASM charts, truth tables, Boolean algebra,
  Petri nets, and what is written by hand)
  and `docs/UI-GUIDELINES.md` (the interface's rules). The specification says what the product does now: a decision
  that changes an earlier one replaces its text, never stacks a contradiction under it. The rest of the user guide
  (`docs/user/`) follows it, but is not the specification.
- **Tests assert the warnings too**: the exact expected warnings of every flow (Check Syntax,
  simulation, synthesis, implementation, ISE), or an explicit "no warnings", never only "no errors".
- **The examples are the test designs**: gates-fpga, traffic-fpga, blinky-fpga, pong-fpga,
  stopwatch-fpga, clock-fpga, vga-fpga, isqrt-fpga, uart-fpga, micro80-fpga, lock-fpga, selftest-fpga (`examples/`, in that order; the
  FPGA boards' named with -fpga, as the processor boards' with their board's suffix, #6180). Each must run on every device of the Silinx toolchain
  (Basys2-100/250, Nexys2-500/1200 and the Spartan-6's Nexys3, Atlys, Mimas V2, EDGE Spartan 6: `TARGETS` in
  `test/examples-lib.mjs`, the latter `S6_TARGETS`; the iCE40's, ECP5's, Gowin's, GateMate's, MachXO's and 7-series' boards:
  `ICE40_TARGETS`, `ECP5_TARGETS`, `GOWIN_TARGETS`, `GATEMATE_TARGETS`, `MACHXO_TARGETS`, `XC7_TARGETS`, the Zynq-7000's
  `ZYNQ_TARGETS`; Vivado's: `VIVADO_TARGETS`; the Intel boards' with Quartus, `INTEL_TARGETS`, and the Cyclone V's with the
  Silinx toolchain, `MISTRAL_TARGETS`)
  and build with ISE with no warnings (but micro80-fpga: XST's warnings on the light8080 core's unused parts, the core kept as it is, #2544;
  and selftest-fpga on the Spartan-3E and Spartan-3A: XST's Xst:2677 on `mode_3`, the fourth state of the one-hot state machine it
  makes of the mode register, trimmed whatever the register's attributes say, #8431; and isqrt-fpga, micro80-fpga and
  selftest-fpga on the Atlys: Place:838, its switch SW7 at 1.8 V and the others at 3.3 V, as the board has them, #10539).
  The simulation-only examples
  (`-sim`, or `-chip` for a chip's, `SIM_ORDER`: isqrt-sim, #9116, reaction-chip, #11130) are simulated only: their test benches pass in VHDL and in Verilog, no warnings. A new
  source style or
  feature should be exercised by an example where it fits.
- **ISE is the oracle** for the open toolchain: byte-identical `.bit` and a clean DRC
  (`npm run check:open-flow`). For language questions XST's Spartan-3E behaviour is the reference.

## Programming

- Write code that reads like the code around it: its comment density, naming and idiom.
- Shell output: print only what is needed (the summary, the failures: `tail`, `grep`, `--quiet`); never whole logs,
  test runs or JSON, which ride along on every later call of the session (#1849).
- **Small modules and functions** (#405): a source file (`core/`, `web/js/`, `server/`, `scripts/`, the packages'
  `src/`) stays under
  1000 lines and a function under 300; one module per concern (an editor's panel, its drawing, its tools; a
  compiler's expressions, its statements). A change that would take a file or a function past the limit splits it
  first, in a pull request of its own. `test/code-size.test.js` enforces it: a file or a function over the limit fails
  (its lists of exceptions, `BIG_FILES` and `BIG_FUNCTIONS`, are empty since every one was split, and they stay so).
- **Splitting** (the way #405 did it):
  - move code as it is, in a pull request that changes no behaviour (no fixes or renames mixed in);
  - a section of a mount function becomes `mountX(ctx)` in a module of its own, called where the code was, so the
    mount order stays; state the mount function reassigns is read through getters (`doc()`, `sel()`), or through one
    `state()` read on entry by synchronous code that changes none of it, and written through setters
    (`setDoc`, `set({ … })`); what is defined later in the mount is passed lazily (`(...a) => f(...a)`);
  - the old module keeps exporting what moved (`export { … } from './new.js'`), and the importers stay as they
    are: check it by importing the old module and testing every name it exported before (importers in `server/`
    and `web/` are easy to miss);
  - two modules may import each other only if neither reads the other's names at load time (only inside
    functions); shared helpers go in a small module of their own rather than into a cycle;
  - the new module gets its own test (mounted alone, or on real designs), and core moves are checked against
    main's module on the repository's corpus (every HDL file, schematic, chart) with the same output;
  - a module that holds interface labels (`text: '…'`) has them translated: `test/web-i18n.test.js` scans every
    `web/js` file (the git-tracked ones, for its unused translations: add the new file before running it).
- **The interface's rules** are in [docs/UI-GUIDELINES.md](docs/UI-GUIDELINES.md): read them before changing an editor or a
  view. Among them: no bar above an editor's or viewer's toolbar (its name is the tab's), a read-only notice at the right
  end of the toolbar, no Undo / Redo / Print in a document's toolbar (the main toolbar's), every side panel foldable
  and, on a narrow screen, over the canvas behind a `☰` button of the toolbar, every message (information, warning,
  error) in the console, never in the editor's or viewer's window, no hint line, and one status line, its last line
  (the Schematic editor's: a drawing's counts, the Board Emulator's time and rate). A board is drawn as faithful to the
  real one as it can be (#5636): its PCB's colour, every part where it is, as it is turned, in proportion, with its
  silkscreen's names.
- Every label of the interface has a Portuguese translation in `web/js/i18n.js` (anchored patterns,
  `^…$`); `test/web-i18n.test.js` checks it.
- **What the interface does, the MCP server does too** (#2674): every action of the interface is a tool of the MCP
  server (`server/mcp*.js`, `silinx mcp`), or part of one, that does it through the same functions, with the same
  checks and messages; a new feature or a changed one ships with its MCP tool and that tool's tests
  (`test/mcp*.test.js`), in the same pull request. Logic the tool needs that lives in `web/js/` moves to `core/` or
  `server/` first (a move, as below). What stays out (#8960): the view alone (zoom, layout, theme, language, tabs), the
  open editor's own editing (its result written by `write_file` or a drawing's tool) and what is the user's only, each
  with its reason in `core/mcp-parity.js` (`EXCEPTIONS`) and listed in `docs/user/en/ai-mcp.md`: trusting a project
  (#2830), Toolchain Settings, who the user is, the reports sent on GitHub, the update check, signing in to GitHub, Undo /
  Redo of a project command (#8615) and where the browser edition keeps its projects; a new exception goes in all three.
  A file the user picks in the interface is one of the MCP's exchange folder (`SILINX_MCP_FOLDER`).
- The Design pane shows one row per module: its drawing (schematic, ASM, FSM, truth table, Petri
  net, circuit) is the base; on a device its file in the device's target language is always generated from it, an empty
  drawing's too, from the moment it is created, in every target language (an FPGA's VHDL-93, VHDL-2008, Verilog or
  SystemVerilog, a processor's C, C++ or MicroPython / CircuitPython, #7839, #7192); on the bench a drawing has no
  target language, no file and no language badge: it runs by its own engine, its HDL made in memory where a flow reads
  it (#8219); the badges show the drawing first, its target language last (`[VHDL-93]` / `[VHDL-2008]`, the project's
  VHDL standard, #6147; `[Verilog]` / `[SystemVerilog]`; `[C]` / `[C++]` / `[MicroPython]`), #8965.
- Never commit Xilinx files: ISE itself, its Docker image, or ISE's raw outputs (`.bit`, `.ncd`,
  `.xdl`, `.xdlrc`, logs). The routing graphs in `packages/silinx-fpga/devices/` are shipped for the supported
  boards only.
- Licence: AGPL-3.0-only with the elkjs permission (NOTICE). Keep NOTICE and THIRD-PARTY-NOTICES in
  sync when dependencies change. Copyright lines: "Copyright 2026 Pedro Maló".

## Integration

- Work is done on branches (agent worktrees under `.claude/worktrees/`), rebased on `origin/main`.
- **Tests while working, locally**: only the tests related to the change (the files it touches and
  their neighbours), a few at a time; no full suites and no parallel stress runs on the developer's
  machine. To check a fix against load, use `SILINX_UI_THROTTLE` on one or two processes.
- **CI runs at a release, and nightly on `main` when it changed** (#607, #3423): not on pull requests nor on pushes
  to `main`; a failed job of the nightly run is an issue, fixed in the next change. Push the branch and
  open a pull request as a draft (`gh pr create --draft`, its description saying `Fixes #N`), and mark it ready
  (`gh pr ready <N>`) when it is done: a draft runs no test and fails `related-tests`, so it cannot merge (#4166).
  A pull request runs the whole test
  file of every module it changes (`.github/workflows/pr-tests.yml`, `scripts/related-tests.mjs`, #637: the
  unit test files that import a changed file, directly or through a test helper; for a module no test imports, those of its importers, up to the modules tests import, #3544; a changed test; the UI test
  of a changed page script; for a data file (the bit database, a device description, an example), the tests of
  the modules that read it and of their importers, #772; for an MCP tool's module (`server/mcp*.js`), the
  `test/mcp*.test.js` that call one of its tools by name, #5951, and the other unit tests that call one through a helper (`ok('x', …)`), #8675; for a module those tool modules import, at any depth (`core/device-change-apply.js`), the same tests of their tools, when they are at most 50 (more, a module the whole server imports: the nightly's), #7918; for a board or device description (`core/boards*.js`,
  `core/devices*.js`), the MCP tests that call `list_devices` and its boards' own `test/mcp-<id>.test.js`, #6905; for a board's description or drawing (`core/circuit-boards.js`,
  `web/js/circuit-draw-board*.js`, `web/js/emulator-*.js`), the UI tests that draw every board and an emulator's board's own UI
  test, #8382; and always
  the repository-wide tests, `REPO_WIDE`,
  #3461: the fast checks that scan the whole repository, code size, translations, unused exports, colours, the MCP
  tools' size, docs, workflows, pins…, seconds each);
  a hub (`HUBS` in the script, #4166: web/js's modules imported by 15 page scripts or more, `i18n.js`, `app.js`,
  `ui.js`, `drawings.js`…) selects only its own UI test, not those of its importers nor those that name it, which
  are the nightly's (its unit tests as any module's); at most 12 parts of a pull request run at once
  (`max-parallel`, #4166, #5951). `main` requires its check, `related-tests`. Before pushing, run the same files
  locally: `node scripts/related-tests.mjs origin/main HEAD`.
- **Merging is the maintainer's** (#1872): the maintainer, or a session the maintainer runs, merges a pull request
  when `related-tests` is green, into `main` (rebased, fast-forward, no merge commit; rebase the branch first if
  `main` moved): `gh pr checks <N> --required` green first, then `gh pr merge <N> --rebase --admin` (#1888: the
  admin's bypass of the code owner's review, which skips the check too). A pull request's own copy of the workflows and of
  the scripts that choose its tests runs its check (`.github/**`, `scripts/related-tests.mjs`, `scripts/test-shard.mjs`):
  one that changes them is merged only after their diff is read, the check green or not (#6919). Only the project's collaborators, and Dependabot, open pull requests (the repository's
  setting, #9651): a contribution from outside is an issue, a proposed correction too
  ([CONTRIBUTING.md](CONTRIBUTING.md#contributing-from-outside)). A break found later (by the
  release's CI, the nightly or ISE runs, the CI watcher) becomes an issue, fixed in the next change.
- **Reviewing** another session's pull request: its intent and its evidence, not every line. Does it do
  what its issue asks and nothing more; do its tests prove it (a regression test, the warnings asserted);
  does it keep the rules above; is the specification updated (what it changes or decides written there, an
  earlier text it changes replaced); is its changelog fragment right. Read the lines closely only where the
  risk is: the project lifecycle, the board and PROM programming, the bitstream, security, the workflows.
- **During a release** nothing merges to `main` until the releaser says the tag is pushed: a merge in
  between moves `main` under the release commit and the tag has to be redone.
- **Dependencies** (`.github/dependabot.yml`): Dependabot's weekly pull requests are merged as any other.
  A **"yosys update" pull request is never merged on green alone**: the maintainer (or the session) reviews
  the comparison `yosys-update.yml` writes (the open synthesis's size and speed with the new Yosys and
  the base's, Yosys's test designs against their expectations), and the user decides. After merging, the
  quality comparison against ISE is run by hand (Actions ▸ Quality ▸ Run workflow) and reviewed. A
  **"nextpnr update" pull request** (a nextpnr package: Dependabot's, or a release of the fork pinned by hand) is
  reviewed the same way, on the comparison `nextpnr-update.yml` writes (the examples' size, period and run time on a
  board of each family with the new nextpnr and the base's), then `npm run check:open-flow` after merging. The
  sources pinned outside npm are checked monthly (`pins.yml`: one issue lists what is behind). A new source pinned outside
  npm (a repository's tag or commit, a download's SHA-256, a tool's image) is declared next to the code that uses it, a
  module's `export const PINNED` or a file's `# pinned: {…}` comment (`scripts/check-pins.mjs`'s header), so `pins.yml`
  follows it (#5649).
- **`main` is protected** (repository rulesets): no deletion and no force push, for anyone; a linear
  history, rebase merging only; a pull request's `related-tests` check and a code owner's approving review
  (`.github/CODEOWNERS`, #1888) required to merge, which the admin bypasses. Only the admin
  creates, moves or deletes a `v*` tag (a tag ruleset: a workflow's token cannot make a release). The weekly quality
  comparison cannot push to `main`: it pushes its results to the branch `quality-results`, which a
  maintainer merges.
- **CI** (`.github/workflows/ci.yml`) runs everything when a version tag `v*` is pushed, every night on `main` when
  `main` changed since its last run (after the Nightly, #3423; it publishes nothing), and by hand
  (Actions ▸ CI ▸ Run workflow): the unit tests on Linux, macOS and Windows (the toolchain's heaviest, `HEAVY` in
  `scripts/test-shard.mjs`, on Linux only, #3124), the UI tests in each
  interface (the Silinx one), Firefox / WebKit, the operating systems' smoke tests, WebKit memory, the standalone build,
  the release zip; the tags' runs one at a time. The unit tests run in parts of about the same time (eight on Linux,
  Windows and macOS, #5314, #6456, #7118, #7870), and the UI tests in seven parts (#7149, #8470)
  per interface, one file at a time (`scripts/test-shard.mjs`, `--ui` for the UI tests, by
  `test/timings.json`; refresh it after a release with `node scripts/update-test-timings.mjs <run id>`). A test file
  takes at most 15 minutes (its tests run one after another and set its part's time): a longer one is split. The
  development build and the site's `dev/` are published after every push to `main` (no tests).
  The security checks
  (#498, `SECURITY.md`): CodeQL analyses the JavaScript (`codeql.yml`, a workflow of its own, nightly
  on main when its code changed, and at a release; each open alert becomes an issue, #2021), Dependabot's alerts report a dependency with a known vulnerability, and CI scans the
  tagged commit's history for
  private data (`scripts/check-private-data.mjs --history`, HEAD's history only, #555; a harmless match goes to its `ALLOW` list with its reason).
  The ISE tests (nightly; the Vivado tests in Wednesday's run, #9222) and the quality comparison against
  XST (weekly) run on a self-hosted runner, only when their inputs changed.
- **The changelog**: every change adds its own fragment, `changes/<issue>-<slug>.md`, and never edits
  CHANGELOG.md (whose edits made every pull request conflict): an optional "In short:" list (what users
  notice) and the "In detail:" list (the change, with its issue number). The format is in
  [changes/README.md](changes/README.md); `test/changelog-fragments.test.js` checks it. A change to the
  toolchain's package adds its fragment to `packages/silinx-fpga/changes/` (its own changelog and versions, #1681:
  [its README](packages/silinx-fpga/changes/README.md)), and one to `changes/` too when the IDE's users notice it.
- **Releases**, only when asked:
  1. `node scripts/changelog-release.mjs X`: the fragments assembled into CHANGELOG.md's `## X` section and
     deleted; edit the section if needed (an introduction, a shorter "In short:");
  2. `npm version X --no-git-tag-version`, then `node scripts/sync-version.mjs` (it refuses a version with no
     section or with fragments left);
  3. commit `core/version.js`, `package.json`, `package-lock.json`, the CHANGELOG and the deleted fragments;
  4. tag `vX` and push; the tag starts CI, and the Release workflow publishes the release once that run has
     passed (it does not run the tests itself; the commit must be on `main`).

  The toolchain's package, `silinx-fpga`, has releases of its own (#1681): `node scripts/changelog-release.mjs X
  --package silinx-fpga`, `npm version X -w silinx-fpga --no-git-tag-version`, `node scripts/sync-version.mjs --package
  silinx-fpga`, a commit, then the tag `silinx-fpga-vX`: it starts CI, and `silinx-fpga-release.yml` publishes it on
  npm once that run has passed. The PIC24 emulator's package, `silinx-pic24`, the same way (#5509): `node
  scripts/changelog-release.mjs X --package silinx-pic24`, `npm version X -w silinx-pic24 --no-git-tag-version`, `node
  scripts/sync-version.mjs --package silinx-pic24`, a commit, then the tag `silinx-pic24-vX`: it starts CI, and
  `silinx-pic24-release.yml` publishes it on npm once that run has passed. Arduino's toolchain in WebAssembly,
  `@silinx/avr-gcc`, the same way (#5934): `node scripts/changelog-release.mjs X --package silinx-avr-gcc`, `npm version X
  -w @silinx/avr-gcc --no-git-tag-version`, `node scripts/sync-version.mjs --package silinx-avr-gcc`, a commit, then the
  tag `silinx-avr-gcc-vX`: `silinx-avr-gcc.yml` builds it, checks it against Arduino's native toolchain and publishes it;
  then `core/avr-gcc-pin.js`'s version, URL, integrity and SHA-256 follow it.

  The Pages site serves the latest release at the root and `main` under `dev/`.
