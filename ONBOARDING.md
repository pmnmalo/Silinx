# Onboarding: programming Silinx with Claude Code

Silinx is an ISE-like FPGA IDE for teaching digital systems (Spartan-3E: Basys2, Nexys2; Spartan-6: Nexys3, Atlys; iCE40:
iCEBreaker; ECP5: ULX3S; Gowin: Tang Nano 9K; the 7-series, an experimental family: Basys 3, Nexys A7, Arty A7; and through
AMD Vivado only, Arty S7, Zybo Z7, #3895). It runs in
the browser (the site, the standalone `Silinx.html`) or as a local Node server, with its own open
toolchain (Yosys WebAssembly, then nextpnr's pack, place and route — the fork pmnmalo/nextpnr-spartan — and Silinx's
timing and bitgen) and, optionally, AMD Vivado and Intel Quartus Prime; Xilinx ISE 14.7 is no toolchain of the user's since
#6940, the tests' oracle only. It is Pedro Maló's project (AGPL-3.0-only), used at FCT NOVA. Its story, and where its rules come from:
[docs/HISTORY.md](docs/HISTORY.md).

**Read [CLAUDE.md](CLAUDE.md) first.** It is the project's rulebook and every session reads it at start-up.
This guide adds what a new session needs on top of it: the setup, how several Claude sessions work
together, where things are, and the lessons learnt.

## 1. Set up

```bash
git clone https://github.com/pmnmalo/Silinx.git && cd Silinx
npm ci
npm start          # prints the address to open: http://127.0.0.1:8642/#token=…
```

- **No ISE is needed** for almost everything: the browser edition and the Silinx toolchain run without it.
- **ISE (optional):** Pedro's ISE runs in a Docker image on a Mac mini on his network. Its ssh `user@host`
  goes only in your machine's local configuration (`~/.silinx/config.json` or the *ssh* mode of
  Toolchain Settings for the app; the `SILINX_ISE_HOST` environment variable for the scripts and the ISE tests). Ask Pedro for it. **Never write it
  into any file of the repository, a commit, an issue, a PR or a GitHub comment.** Its use is shared: the rule is in
  [section 3](#the-shared-ise-machine).
- **Board programming:** Chrome or Edge over WebUSB (desktop, or an Android tablet), or the server with
  adepttool (`scripts/install-adepttool.sh`) or openFPGALoader (the ECP5's, Gowin's and iCE40's boards, #2298); the MCP
  server's `program_board` too (`server/mcp-board.js`).

## 2. How we work (summary of CLAUDE.md)

1. **An issue for everything**, even a bug fixed at once. Commits and PRs say `Fixes #N`. Issues are
   public: no personal data, no hosts, no course code.
2. **A branch and a pull request for every change.** `main` is protected: no force push, a linear
   history. **CI runs at a release, and nightly on main when it changed** (#607, #3423), not on pull requests nor
   on pushes to main. A pull
   request runs the whole test file of every module it changes (`pr-tests.yml`, #637; in parts of about 20
   minutes, as many as the tests' measured time needs, #1982, at most 12 at once, #5951; a hub such as `web/js/i18n.js`
   or `app.js` selects only its own UI test, #4166; the repository-wide checks, `REPO_WIDE`, run on every one, #3461). **Open it as a draft** (`gh pr create --draft`) and mark it
   ready when it is done (`gh pr ready <N>`): a draft runs no test and its `related-tests` fails, so that the
   runners stay free for the pull requests that are ready (#4166). Pedro (or a
   session of Pedro's) merges when its check `related-tests` is green (`gh pr checks <N> --required`), with
   `gh pr merge <N> --rebase --admin` (fast-forward, no merge commits; `--admin` bypasses the code owner's
   review `main` requires, and the check too, #1888). **Contributions from outside** are issues, a proposed correction
   too: pull requests are the project's collaborators only ([CONTRIBUTING.md](CONTRIBUTING.md#contributing-from-outside), #9651),
   and Dependabot's. Run the
   same files locally first: `node scripts/related-tests.mjs origin/main HEAD`. The release's CI, the nightly and ISE runs and the CI watcher find what slipped through.
3. **Tests with every change**: unit tests (`test/*.test.js`) and UI tests (`test/ui/*.test.js`), in
   **every interface** (the Silinx one since the ISE style one was retired, #6331; another one by
   `SILINX_UI_INTERFACE=<id>`) and in Portuguese when labels change. A bug fix
   gets a regression test that fails on the old code. **Tests assert the exact warnings**, not only "no
   errors".
4. **Locally run only the tests related to your change, one process at a time.** Never the full
   suites or parallel stress runs on the developer's Mac: it gets slow, and other tests then time out
   by mistake. The full suites run at a release; a pull request runs its related tests. For load, use `SILINX_UI_THROTTLE=6` on one
   process. The design and Yosys test corpora are heavy: locally run them only filtered
   (`--filter a,b`) with `--jobs 1`.
5. **The changelog: a fragment, never an edit of CHANGELOG.md.** Add one new file,
   `changes/<issue>-<slug>.md` (`changes/490-generate-and-simulate.md`), with an optional "In short:" list
   (what users notice) and the "In detail:" list (the change, naming its issue), as in a section of
   CHANGELOG.md; [changes/README.md](changes/README.md) has the format and an example. The release
   assembles the fragments into CHANGELOG.md (`node scripts/changelog-release.mjs X`). The toolchain's package
   has its own: `packages/silinx-fpga/changes/` (and `changes/` too when the IDE's users notice the change).
6. **Releases happen only when Pedro asks.** The session that releases asks the others to hold their
   merges until the tag is pushed.
7. **Small modules and functions** (#405): a source file under 1000 lines, a function under 300, one
   module per concern. A change that would go past splits first, in a pull request of its own that only
   moves code; `test/code-size.test.js` checks it (its lists of exceptions are empty: none is over). How to split (the
   `mountX(ctx)` modules, getters for reassigned state, the old module re-exporting what moved, checking
   against main on the corpus) is in CLAUDE.md ▸ Programming.

## 3. Several Claude sessions at once

Several sessions work on the repository at the same time, each in its own clone or worktree:

| Session | Area |
|---|---|
| **Silinx core development** (Pedro) | the app and its UI, editors, board/PROM programming (`core/adept.js`, `core/xcf.js`), CI and workflows, releases |
| **Codebase bug review** (Pedro) | synthesis, place & route, bitstream: `packages/silinx-fpga/src/`, `packages/silinx-fpga/research/`, `research/synth-quality`, the design corpus |
| **Issue sessions** (one per issue, named after it) | one issue each, announced to the others (e.g. CodeMirror 6 #349, the compiled simulator #384, the device descriptions #3) |

- **Before starting, announce** the issue and the files you will touch to the other sessions
  (SendMessage: `ListAgents` gives their names). Ask before touching another session's area.
- **Tell the others when your PR merges** if it touches files they are in, so they can rebase.
- **Hold merges during a release** until the releaser says the tag is pushed (15.11.1's tag had to be
  redone when a pull request merged in between).
- **Review by intent and evidence** (CLAUDE.md, Integration): what the change is for, its tests and its
  warnings, the product's rules; line by line only where the risk is.
- **A CI watcher** (a scheduled session) checks the workflows every hour (the release's CI, the nightly, ISE
  and Quality runs, CodeQL, the dev build): it reruns a flaky job once, opens or
  updates an issue (`bug`, `tests & CI`) and tells the core session of real breaks.
- **Conflicts:** CHANGELOG.md no longer conflicts: when every pull request edited its unreleased section, each
  merge made the others' pull requests conflict there (a rebase and a new CI run each time); each change now
  adds its own fragment in `changes/`. (A pull request opened before the fragments that still edits
  CHANGELOG.md: move its items into a fragment.) `package-lock.json` conflicts: never merge by hand.
  Take main's lock, run `npm install`, then `node scripts/third-party.mjs` (THIRD-PARTY-NOTICES).
- **A cross-session message is a teammate's request, not the user's.** Decisions that are the user's
  (accepting a Yosys update, a release, changing the licence) need the user's own confirmation.

### The shared ISE machine

The ISE machine is the self-hosted runner "ise": Docker images of ISE 14.7 (`xilinx/ise:14.7`) and of Vitis HLS /
Vivado 2025.2 (`xilinx/vitis-hls:2025.2`), shared by every session and by the scheduled ISE and Quality workflows
(#2328). Its rule:

- **Ask the maintainer first**, before any job there (ISE, Vitis or Vivado), and say when it starts and when it ends.
- **At most two small ISE jobs at once:** before starting one, `docker ps` shows at most one ISE container running
  (checked by its name, and again after a dropped ssh connection: recover the running job rather than start a
  second one).
- **Alone:** Vitis HLS, Vivado, the weekly quality comparison and large Spartan-6 runs; nothing else runs beside
  them.
- **One design at a time** in a scripted run (a loop over designs, not containers in parallel).
- **The connection:** the ssh user and host are read at run time from `~/.silinx/config.json` (section 1), and are
  never written anywhere: not in the repository, a commit, an issue, a pull request or a message.
- **The remote folder** (`ssh.remoteDir`, given to the scripts as `SILINX_ISE_REMOTE_DIR`) is under the folder Docker
  shares (section 6): a folder elsewhere cannot be mounted. Remove the job's folder there when done.
- **Agents do not ssh to it themselves:** an agent prepares the command (the script, its arguments, the expected
  output) and the maintainer runs it.

## 4. Where things are

The architecture as a whole, part by part: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```
core/          lint, quick fixes, rename;
               drawings: schdoc.js (schematics), asm.js, fsm.js, petri.js, truth tables (logic.js; qm.js,
               logic-qm.js: Quine-McCluskey; expr-notation.js, cond-notation.js: the Boolean notations), circuits
               (circuit.js and circuit-*.js: simulation, check, HDL); wire-style.js (the wires' styles);
               collab-*.js (a project shared live), grade*.js (grading), gist-link.js (short links),
               project-folder.js (a project imported from its folder), project-start.js (what a new project starts
               with), project-devices.js (what a project's bench holds);
               the bench (docs/SPECIFICATION.md): bench-doc.js, bench-edit.js, system-check*.js, project-bench-model.js and
               project-device-info.js (any project's bench and devices), bench-sim.js (the scheduler) and system-sim-*.js
               (the devices' adapters: compiled, event, AVR, circuit, terminal), bench-decode.js (the cables'
               decoders), bench-emu.js (the bench's Try it's core), bench-fpga-project.js (an FPGA device as a project),
               avr-firmware.js, regmap*.js (a register map's both sides);
               hdl-to-sch.js (Convert to Schematic); synth-front.js (the toolchain's input); c-*.js (Silinx
               HLS); adept.js + xcf.js (WebUSB JTAG, FPGA and Platform Flash)
packages/silinx-hdl/   the HDL front end: VHDL and Verilog parsers, elaborator, simulator, flat Verilog (core/'s
               old paths still imported re-export it, #1710)
packages/silinx-fpga/  the Silinx toolchain: Yosys, nextpnr's pack, place and route, timing, bitstream (docs/TOOLCHAIN.md)
packages/silinx-pic24/ the PIC24's, the PIC16's, the PIC18's and the PIC32MX's emulator, and a PIC16 C compiler (MIT, on npm)
packages/silinx-cortexm/ the Cortex-M emulator, the STM32 boards' (MIT, not on npm yet, #6647)
packages/silinx-cortexa/ the Cortex-A9 emulator (MIT; for a Zynq's PS programs, not used yet, #4690)
packages/silinx-msp430/ the MSP430's emulator (MIT; the TI LaunchPads', #6648)
packages/silinx-riscv/ the RISC-V emulator (MIT; for the ESP32-C3's programs in C, no board uses it yet, #9232)
packages/silinx-avr-gcc/ avr-gcc in WebAssembly, an Arduino sketch's build (@silinx/avr-gcc on npm)
packages/silinx-msp430-gcc/ TI's msp430-gcc in WebAssembly, a LaunchPad's C build (@silinx/msp430-gcc, #6648)
packages/silinx-mips-gcc/ GCC for the PIC32MX360F512L in WebAssembly, on Silinx's own runtime and picolibc (@silinx/mips-gcc, #11103)
packages/silinx-xc16/ XC16 in WebAssembly from its GPL source, a PIC24's C build on Silinx's own runtime (@silinx/xc16, #7812)
packages/silinx-relay-cloudflare/ live sharing's relay on Cloudflare (its core/ copies kept in sync by a script)
web/js/        the Project Navigator: app.js (the shell, Design pane, processes, documents), editor.js
               (CodeMirror), sch-editor.js, asm-editor.js, fsm-editor.js, petri-editor.js, truthtable.js
               (tt-qm.js, tt-divider.js), circuit-editor.js (circuit-draw*.js, circuit-parts-panel.js,
               circuit-toolbar.js, circuit-options.js), notation.js, wire-crossings.js, collab-*.js (sharing),
               link-field.js, share-how.js, short-links.js, grade-results-view.js,
               isim.js (simulator UI), impact.js, pinplanner.js, i18n*.js (Portuguese), ui.js (menus,
               dialogs, long press), narrow.js (tablet portrait); the bench (in the circuit editor):
               bench-open.js (Check Bench), bench-sim-view.js, bench-emu-view.js, emulator-arduino.js,
               bench-worker.js, bench-implement-ui.js, regmap-editor.js
server/        the local server: projects, the ISE flow, AMD Vivado's (vivado.js), the Silinx flow, programmers, the MCP
               server (mcp*.js; the bench's: mcp-system*.js), the bench's FPGA devices implemented (bench-implement.js),
               the sharing relay (collab-relay.js), Open in VS Code (open-editor.js)
test/ui/       UI tests on headless Chrome over CDP (harness.js); Firefox / WebKit via Playwright
examples/      gates, traffic, blinky, pong, stopwatch, clock, vga, isqrt, uart, micro80, lock, selftest: the test designs
research/      synthesis quality, handwriting models; the toolchain's research is in packages/silinx-fpga/research
docs/          the user's guide (user/en, English only since #6132; its images/), the developers' documents (docs/README.md lists them)
```

## 5. Rules of the product worth knowing

- **Drawings are the base, the HDL is generated:** every schematic, ASM chart, state diagram, truth
  table, Petri net and circuit has its HDL file (`[Schematic] [VHDL-93]` badges in the Design pane); a design and
  simulation project shows no HDL at all (#3891). A drawing's
  HDL is regenerated from it, and edits to the HDL flow back where supported. Convert to Schematic
  works for any HDL module.
- **The examples are the test designs.** Each runs on every Silinx-toolchain board (on the iCEBreaker and the
  ULX3S, the ports with no pin warned; on the Tang Nano 9K every port on a header pin; the Basys 3 and the Nexys A7) and builds with ISE with no warnings (but micro80's XST warnings on the light8080 core, #2544, and selftest's Xst:2677 on `mode_3` on the Spartan-3E and Spartan-3A, XST's trim of its one-hot mode register, #8431). A new feature should be exercised by an example where it fits.
- **ISE is the oracle:** Silinx's `.bit` must be byte-identical to ISE's bitgen for the same routed design (nextpnr's, as XDL),
  with ISE's DRC clean. For language questions, XST's Spartan-3E behaviour is the reference.
- **One interface** (Silinx; the ISE style one retired, #6331, the registry kept for another), **light and dark themes**, **Portuguese**, **touch
  screens** (long press opens the right-click menus) and **narrow screens** (a tablet in portrait: the
  side panel docked beside the document, foldable).
- **The interface's rules** (toolbars, read-only views, side panels, the Design pane's badges):
  [docs/UI-GUIDELINES.md](docs/UI-GUIDELINES.md).
- **Never commit Xilinx files:** not ISE, its Docker image, or ISE's raw outputs (`.bit`, `.ncd`,
  `.xdl`, logs).
- **Yosys updates** come from Dependabot with a comparison table. They are never merged on green alone:
  the synthesis owner reviews the table and Pedro decides. **nextpnr updates** the same: `nextpnr-update.yml`'s
  table, then `npm run check:open-flow` after merging.

## 6. Lessons learnt (things that bit us)

- **A worktree runs `npm ci` of its own.** Node looks for a package in the `node_modules` of every folder above
  the script's, so a worktree under `.claude/worktrees/` with none of its own runs on the main checkout's, which may
  be far behind: #2949's "regression" of the design corpus was nextpnr 0.15.0 measured against 1.1.0's expectations.
  `test/designs-corpus/run.mjs` says so (`scripts/installed-packages.mjs`) and refuses `--update` then.
- **Intermittent UI tests are usually real races in the app.** The usual causes:
  - a DOM rebuilt between a press and its release (a click lost);
  - a view refit after the user started dragging;
  - an `async` step not awaited, so "opened" was reported too early;
  - a close running during an open.

  Fix the cause and add a regression test. Do not just raise timeouts.
- **Windows:** import modules by URL (`pathToFileURL`), not by path. File renames can hit EPERM, so retry.
- **WebUSB is slow per transfer** (about 1 ms). Batch JTAG work into few commands. JTAG ISC operations
  only start in Run-Test/Idle.
- **Yosys 0.70** colours its log and splits lines; `packages/silinx-fpga/src/synth-open-yosys.js` `lineStream` handles it.
- **The ISE tests and the quality comparison** run on the self-hosted runner (the Mac mini).
  - They run only on code from `main`, never a PR's.
  - The runner refuses every other job before its first step, and is on line only in the two workflows'
    window (#482, `scripts/ise-runner/`: a job-started hook and a launchd daemon, installed on the Mac mini
    with `sudo sh scripts/ise-runner/install.sh --system <its user> <the runner's folder>`, again after
    those scripts change; `--system` is the mode to use: without it the hook and the runner's `.env`
    belong to the user the jobs run as, #1442). A run by hand outside the window: `sudo /Library/Silinx-runner/window.sh open`
    there first (it reads the runner's folder and daemon from the window's plist, #5606), or it waits for the evening.
  - After a run that looks wrong (a job that should not have run there, a design that is not ours),
    clear the runner user's `silinx-cache` folder (the quality comparison's design corpus, under that
    user's home: it persists from run to run, and the next run fetches it anew) and the runner's `_work`
    folder, and run `install.sh --system` again.
  - The runner runs as a standard user of its own, with no keys or tokens, its folder in
    `/Users/Shared/silinx-ise/runner`; it reaches the Docker Desktop of the Mac mini's user through its
    socket (`install.sh --docker-acl`). Docker Desktop shares only `/Users/Shared/silinx-ise`, so that no
    container can mount that user's home: ISE work over ssh goes there too (`ssh.remoteDir`
    `/Users/Shared/silinx-ise/build` in `~/.silinx/config.json`), and a folder elsewhere cannot be mounted.
  - The weekly comparison pushes its results to the branch `quality-results`, to be merged by hand: the Spartan-3E's
    against ISE (docs/QUALITY.md) and the 7-series' examples against Vivado (docs/TOOLCHAIN.md's table, #3834).
  - GitHub starts scheduled runs hours late (the nightly's 21:17 UTC has started at 23:37 and at 08:13):
    look for the night's results in the morning, not at the cron's time.
- **CI's macOS unit parts on a Mac of the project's own** (#11442, `scripts/ci-mac/`; not the ISE machine):
  - The repository's variable `CI_MAC_PARTS` (Settings ▸ Secrets and variables ▸ Actions ▸ Variables) says how many of the
    parts go there, the first ones; empty, none, and that is how it is turned off: no commit, from the next run.
  - On the Mac, `mac.sh` keeps two virtual machines waiting, each for one job, then deleted and cloned anew: `mac.sh status`
    says what runs, `stop` ends it, `install` starts it again, at each login too. After a change of `guest.sh` or
    `job-started.sh`, copy the folder there and run `mac.sh image`.
  - The machines' network goes through Softnet, Tart's filter, on the Mac: without it `mac.sh` starts none and says so in its
    log, and CI runs on GitHub's machines. The Mac's administrator installs the release `mac.sh` pins, by hand, at
    `/usr/local/bin/softnet`, owner root, group staff, mode 4750.
  - After a restart of the Mac (macOS's automatic updates make them too) its user logs in, since its disk is encrypted and
    allows no automatic login; until then a run that starts uses GitHub's machines.
    A restart in the middle of a run is the stop described last here: the run ends red or cancelled, and Re-run failed jobs,
    once it is over, needs neither the Mac nor its login.
  - GitHub gives no job to a runner about a month behind its latest: `pins.yml`'s issue says when `guest.sh`'s is. Until it
    is updated CI runs on GitHub's machines, with a warning in the `parts` job.
  - When the Mac stops in the middle of a part, GitHub fails that part some minutes later; the parts it had not taken are
    cancelled with the run once the rest is over (`mac-watch`). Re-run failed jobs then runs them on GitHub: only a
    run's first attempt uses the Mac.
- **The workflows' building blocks:** `.github/actions/setup` (Node.js 22 and `npm ci`, after the job's
  checkout), `scheduled-changes.yml` (whether main changed since a scheduled workflow's last successful
  run) and `failure-report.yml` (a scheduled job's failure as an issue), called by the nightly, ISE and
  Quality workflows (scheduled-changes by CodeQL too).
- **Reports from outside** (#9616): `external-reports.yml` gives an issue opened by somebody outside (neither the owner nor a
  bot) the label `external` and assigns it to Pedro; so does a comment from outside on an issue or a pull request not
  assigned to Pedro yet. GitHub Mobile pushes the assignment: Profile ▸ the gear ▸ Notifications (Android: Configure
  Notifications), the toggle for assignments on, and Working Hours not in the way. Later replies are not among the events
  it pushes: they reach the inbox, and the email with **email** on under "Participating" in GitHub's notification
  settings. To try it: Actions ▸ External reports ▸ Run workflow, with an issue's number. Discussions cannot be assigned:
  the repository's Watch ▸ Custom ▸ Discussions.
- **Before pushing,** `node scripts/check-private-data.mjs` checks that no private data goes into the
  repository; the release's CI scans the history too (`--history`: the tagged commit's, never the other
  branches, #555), so a harmless match in an old
  commit goes to the script's `ALLOW` list with its reason. A pull request's own commits are scanned by its check
  (`--commits`), so a message that names a computer or a folder fails it before any release (#6918). Names of one's own
  never to be published (not the copyright's) can be checked too, as salted hashes in `~/.silinx/config.json`:
  `"privateData": { "salt": "<random>", "names": [] }`, the hashes from `node scripts/check-private-data.mjs --hash-name`
  (one name a line on its input, never on the command line).
- **The security checks** (#498, [SECURITY.md](SECURITY.md)): CodeQL (`.github/workflows/codeql.yml`)
  analyses the JavaScript (not test/'s: test-only code, never in the app, #7789) nightly on main when its code changed, and at every release (a tag `v*`), its findings under Security ▸ Code scanning; Dependabot's
  alerts report a dependency with a known vulnerability (licences are tracked by `scripts/third-party.mjs`).
  Secret scanning, push protection and Dependabot's alerts are the repository's settings, on.

## 7. Talking with Pedro

Pedro writes mostly in Portuguese: answer in his language. Keep reports short and say plainly what was
verified and what was not (e.g. "not tested on a real board").
