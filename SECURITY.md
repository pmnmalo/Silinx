# Security

## Reporting a vulnerability

Report a vulnerability privately, not in a public issue: on GitHub, Security ▸ Report a
vulnerability, at <https://github.com/pmnmalo/Silinx/security/advisories/new>. Say what you
found, how to reproduce it (the version, from Help ▸ About, the edition and how the server was
started) and what it allows. You get an answer within two weeks. A confirmed vulnerability is fixed
in the next release, which names it in [CHANGELOG.md](CHANGELOG.md) once the fix is published.

## Supported versions

The latest release (the zip of the [releases page](https://github.com/pmnmalo/Silinx/releases)
and the Pages site's root) and `main` (the development site, under `dev/`). Older releases are not
patched: update to the latest.

## Scope

In scope: the local server and its API (`server/`), the browser editions (`web/`, the single-file
edition and the Pages site), the open toolchain (`packages/silinx-fpga/`: synthesis with Yosys, pack, place and route with nextpnr, bitgen),
the core (`core/`: the simulators and the board programming), the HDL front end (`packages/silinx-hdl/`), the
relay of the GitHub sign-in (`relay/`), the GitHub workflows (`.github/workflows/`), the scripts
(`scripts/`) and the launchers (`Start Silinx.command`, `Start Silinx.bat`,
`start-silinx.sh`).

Out of scope: Xilinx ISE itself and its Docker image (the project only drives them; report their
problems to their vendors); the user's operating system and browser; a server the user exposed to
other computers with `serve --host 0.0.0.0` (or another address), which the printed token protects:
whoever has the address with its token has the server, as the warning says at start. Such a server needs HTTPS
(`--tls-cert <file.pem> --tls-key <file.pem>`), or `--insecure-http` to accept plain HTTP, where the token crosses the
network unencrypted; without either it does not start (#4739). On this computer, the
token is in the configuration folder (`~/.silinx`) while the server runs, readable by its owner only (the folder
0700 and `config.json` 0600, a folder made before or by hand tightened when the server starts, #3410): whoever can
read that user's files has the server too.

## What the project does

- The server listens on this computer only (loopback) unless told otherwise, and a token made at every
  start is the only way in, on loopback too (another user of the same computer has none, #2564); it
  refuses an API request another site's page made (`Sec-Fetch-Site`), and such a request of a file Silinx downloads on
  its first use (the firmware's, nextpnr's, #6920), one that changes something from another Origin,
  and, bound to loopback, any request whose Host is not local, the page's files and those downloads too (#8717). Loopback is
  `localhost` or an IP address of 127.0.0.0/8 or `::1`, never a name that only starts with `127.` (#8720). The two
  requests that need no token (the one-time code's exchange, a second launch's proof) read a body of 1 KB at most
  (#8719). The browser a launcher opens is given a one-time code
  (single use, for a minute), which the page exchanges for the token, so that the token is on no command line; nor is
  the code: the opener (`open`, `xdg-open`, `start`) is given a page of the configuration folder, readable by its owner
  only and deleted after the code's minute, that leads the browser to the address with its code (#3409); a
  second launch opens a server already on its port only when that server proves it holds the token of its file
  (#2955). The token travels in a request's `X-Silinx-Token` header, and in the owner's upgrade to the relay as a WebSocket
  subprotocol (`Sec-WebSocket-Protocol: token.<token>`, `server/collab-relay.js`, #8724), never in a request's address
  (the printed `#token=` stays in the browser, #3045). The MCP server's `share_project` sends it only to the server it belongs to: a loopback address whose
  server proves it holds it, as a second launch asks; a relay on another computer takes its own key (#3181).
- The pages carry a Content Security Policy with the hashes of their scripts and styles. On the Pages site its `'self'`
  is the whole `pmnmalo.github.io` origin, every Pages site of the account and the development build's `dev/` (#6926),
  for scripts as for the storage below; an origin of its own (a custom domain) would make it Silinx's alone. A style
  sheet is applied only from the page's origin or as one of its own inline ones, by hash: the style sheets the
  application builds at run time (CodeMirror's, the emulator's, a comparison's marks, a print view's page) are
  constructed and adopted (`web/js/adopt-style.js`), and only `style="…"` attributes are allowed inline
  (`style-src-attr`), so a `<style>` injected into a page is not applied (#6926). The policy also enforces Trusted
  Types for every script sink (#7168), in the local server's pages, in the Workers it starts from its scripts (each
  script sent with a policy of its own, `workerCsp`, which governs the Worker started from it) and in the static
  editions' `<meta>` (their Workers, started from Blobs, run under it), with one policy, `silinx`
  (`core/trusted-types.js`), through which every HTML sink of `web/js` and of the pages' inline scripts goes, `h()`'s
  `html:` included (#7168), and every address a script is started from (a Worker's, a `<script>`'s, the service
  worker's: `trustedScriptUrl(…)`, which takes only an address of the page's own origin, a `blob:` Silinx made of a
  Worker's embedded text, `scriptBlobUrl(…)`, or one under the browser edition's assets' site, and refuses any other,
  in a browser with no Trusted Types too; `test/trusted-types.test.js` checks that every such sink of `web/` and
  `core/` goes through it), and the code Silinx runs of a string (`scriptFunction(…)`: an indirect `eval` of the
  policy's TrustedScript, since Trusted Types lets `new Function` take only a default policy's, which would take any
  code; the compiled simulator's JavaScript, nextpnr's iCE40 bundle and the compilers' tools' modules, from the modules
  `test/trusted-types.test.js` lists with what each runs, the policy taking that code for its caller, never for its
  content; no `new Function`, `eval` or string timer anywhere else in `web/` and `core/`); a string any other script
  hands a sink throws, and no other policy can be made (`test/ui/trusted-types.test.js`). Trusted Types does not
  replace `'unsafe-eval'`: an `eval` needs both, so the policy of a worker that runs that code keeps it (the server's
  scripts', and the static editions', for their Blob workers, below); the server's pages have none. Chromium, Firefox
  and WebKit enforce Trusted Types (CI's three browsers run the UI tests under it); a browser without them runs the
  pages as before, `trustedScriptUrl(…)` still refusing a foreign address. The vendors' Workers (ELK's, from
  `/vendor/`) are sent with no policy of their own. The kill switch, should enforcement break a page: set
  `TRUSTED_TYPES_ENFORCED` to `false` in `server/csp.js`, one line, which puts Trusted Types back as the local server's
  report-only policy and out of the static editions' `<meta>`.
  The policy passes its HTML as it is: what keeps project text out of the markup is `test/safe-output.test.js`'s gate
  on what reaches it (#7168): every sink's value is a `trustedHtml(…)` call (or `h()`'s `html:`), never a string (an
  element is emptied by `replaceChildren()`), and every argument of `trustedHtml(…)` and every `html:` value is a
  constant string (or a template of constants only), a module constant by its name (a module-level `const` that reads
  nothing but strings and other module constants and that nothing changes but to a constant: an icon, a table of
  icons) or an entry of one by any key, a call of an escaping helper (`esc`, `xesc`, `escXml`, `escAttr`, `svgText`,
  `highlightHdl`), a template whose every value is one of these, a choice between such values (`c ? a : b`, its
  condition never in the HTML), a concatenation or an `||` of them, or one of the test's short reviewed list
  (`REVIEWED_HTML`), each argument there with the reason its project text is escaped and none a bare variable: the
  call of the named function that builds it, or its code; an argument changed is reviewed again (a long one is known
  by its beginning and a hash of the whole of it).
- What the browser edition keeps in that shared origin's storage, besides the GitHub token below: File ▸ Open
  Workspace Folder… remembers the folder's handle in IndexedDB (`web/js/api-local.js`: the database
  `silinx-standalone`, the development site's `silinx-dev-standalone`, its store `handles`), and that folder's trust
  records are in `localStorage` (`web/js/trust-records.js`). A script of any page of `pmnmalo.github.io` (another Pages
  site of the account, a fault of one, the development build `dev/`, published after every push to `main` with no
  tests) can read that handle and, when the browser still holds the folder's permission (a Silinx tab open, or its
  "allow on every visit"), read and write the folder's files with no prompt, and add trust records so that a project
  it put there is trusted. Asking for the permission again would not close it (the grant is the browser's, given to
  the origin), nor would a key in the page (any script of the origin reads it): only an origin of Silinx's own (a
  custom domain) does; the same holds for the projects the edition keeps in the browser's own storage. Until then a
  folder of work the user cares about is best opened in the local server's edition, and the browser's permission for
  the folder not kept on every visit.
- Every path a request names is confined to the project it belongs to; a project's zip is limited in
  size when it is unpacked. A hidden file or folder (`.git`, `.env`, an editor's settings) is no part of a project:
  no file route and no MCP tool reads, writes, renames or deletes one, by its name or through a link (#3035, #3036),
  nor by a short (8.3) name that may be one's (`GIT~1`), nor by a path the system resolves to one (#2830); a folder
  that holds one (a clone's `.git`, with its untrusted mark) is neither renamed nor deleted (#3354).
- A program named without its folder (git, docker, bash) is found through PATH's absolute folders alone
  (`server/exe-path.js`): on Windows, where a command is otherwise looked for first in the folder it runs in, a
  project's own `git.exe` (or any program of its folder) never runs when the server runs git or a job there, and
  `NoDefaultCurrentDirectoryInExePath` is set when the server starts; CI's Windows unit job checks it.
- The programs the toolchain and the board programming run (Docker, ssh, ISE's and AMD Vivado's tools, the programming tools) are
  spawned without a shell. The programs' paths and the arguments given to Docker and ssh come from the user's
  configuration file only: the page cannot change them (the settings `server/toolchain.js` names `FILE_ONLY`, which
  the API refuses unless sent unchanged). The page picks the rest among checked values: the build's mode, the ssh
  machine and its user, the ssh build folder (inside the remote home; an absolute one in the configuration file only), ISE's
  settings script (`settings64.sh` or `settings32.sh`), the Docker image, its memory and platform, and for the programming one of the known tools with its options (a cable, a
  device, a board, a position, the bitstream: `server/programmer-values.js`, no value that starts with `-`); so whoever
  holds the token can send a project's build to an ssh machine of its choosing, the token being the server (Scope).
  An ISE settings script and a Docker image the page chooses are checked: the script is a file outside the projects
  and the build folders (on the ssh machine, every build folder used before too: `ssh.earlierDirs`, which the page cannot
  change; no file named as a settings script is ever copied into a build folder, #3407), writable only by its owner
  (root or the user), and Docker never pulls an image Silinx runs. AMD Vivado's settings (#1649, #3895: Toolchain
  Settings' `vivado.mode`, `vivado.image`, `vivado.settings`) are checked as ISE's (`server/toolchain.js`
  `checkVivadoRemoteSettings` and the settings' checks): its mode one of ISE's, its image of plain characters, its
  settings script Vivado's `settings64.sh` only, a plain absolute path outside `/work`, `ssh.remoteDir` and every build
  folder used before (a local one checked as ISE's local script). The ssh port is a port number and the host no option of
  ssh. The ISE
  container runs with no network, no capability, no way to gain privileges and a bound on its processes
  (`--network none --cap-drop ALL --security-opt no-new-privileges --pids-limit`), and a memory limit
  when the configuration sets one (`docker.memory`).
- A bench device's QEMU (#5501, `server/qemu-run.js`; no device offers it yet): QEMU without hardware virtualization
  isolates nothing (its own documentation says so), so an image is treated as a program run on the user's computer. Only a
  trusted project's is started, checked where it starts; without a shell, its arguments built from a fixed table
  (`server/qemu-machines.js`), nothing of a project among them but its images' paths; the program is found on PATH, in its
  usual folders or where config.json says (`paths`), never by a request. An image is a regular file of the project (the
  file routes' checks: confined, its links followed, none hidden) or of the folder config.json names (`qemu.images`, which
  the API cannot change), and is never written (`-snapshot`). No network card (`-nic none`), no default device, no
  user's QEMU configuration; its monitor on the process's own pipes and its serial port on a Unix socket in a folder only
  the user can open, one connection taken: no TCP port. Its environment has none of Silinx's variables. It is killed when
  the server ends, however it ends (`server/qemu-guard.js`), and at most four run at once. QEMU's own seccomp filter
  (`-sandbox`, Linux) is not used.
- Open in VS Code (#4017, `server/open-editor.js`): the server starts the user's editor on a project's file, spawned
  without a shell, with an argument array (the project's folder, `--goto`, the file and a line number). The program is
  config.json's `editor` only (a known editor, found on PATH or where it is installed, or an absolute path; a setting
  the API cannot change, `FILE_ONLY`), never the request's; the file is one of the project's by the file routes'
  checks (its path confined, also through its links; no hidden file or folder; an existing file), the line a whole
  number. Only a request from this computer (its address a loopback one) is answered: a server reached from another
  computer would open the editor on its own screen. `"editor": "off"` (or `SILINX_EDITOR=off`) turns it off.
- Git (#3195, `server/git.js`): the system's git is spawned with an argument array, never through a shell, with a
  timeout and no prompt (`GIT_TERMINAL_PROMPT=0`, ssh in batch mode). No hook of a repository runs (`core.hooksPath`
  is an empty folder of Silinx's), nor a repository's fsmonitor; no symbolic link is checked out; only https and ssh
  are allowed (`protocol.allow`), and a remote is github.com's (checked before a clone, a push and a pull: every fetch
  and push URL). A repository's own configuration (a folder that came with its `.git`) holds only the settings a clone,
  Silinx and the usual tools write: one that names a program git would run (a filter, a merge or diff driver, a signing
  program, a credential helper, a remote's helper), a file to include or an address rewritten stops every git command
  in it, the error naming the setting (#3523, `server/git-repo-config.js`); a branch's settings are listed ones, its remote
  origin's, origin the only remote, no commit signed by the repository's choice, and no objects read from another folder
  (`objects/info/alternates`); a pull names origin and gives the merge no options of a configuration's (#6932, #6923). The repository is the project's folder or the workspace, never one above it
  (`GIT_CEILING_DIRECTORIES`), and every command is limited to the project's folder. The credentials are the system's
  credential helper's: Silinx never asks for, stores or logs one (an error's URLs lose their `user:password@`). A
  cloned project passes the import gate and is untrusted (#2830); its hidden files (`.vscode`, `.envrc`, `.gitattributes`,
  `.github`; not `.git` nor the `.gitignore`) stay in the repository, out of the project's folder (git's sparse checkout),
  and a commit leaves them as they are (#3359). A teacher's `silinx classroom grade` clones the students' repositories with
  the same settings, environment and sparse checkout (#8713, `server/git-untrusted.js`: no hooks, git-lfs, submodules or
  symbolic links, https and ssh only, no hidden file in the folder), each into the output folder's child of the student's
  name, which starts with a letter or a digit (#8712). A pull's files go through the import gate too: a hidden file, a tool's
  output or another spelling of `silinx.json` stays out of the folder (in the repository, untouched by a commit), with a
  warning each, and another file the gate refuses pulls nothing, as does a name another tracked file has but for its case
  (one file on a case-insensitive file system, #3524). An untrusted project in a repository keeps its mark in
  the repository's `.git`, never in what git tracks, so that no pull or merge trusts it whatever the pulled `silinx.json`
  says; a project a pull brings into the workspace's repository is untrusted. On a hosted server git uses the server
  account's credentials: `SILINX_GIT=off` turns git off. A Pull, a Merge Branch… and a Switch Branch… leave a mark in the
  repository's `.git` until what they brought has passed the import gate: a server stopped in between leaves its projects
  untrusted, and the next opening runs the gate, a project with a file it refuses staying untrusted; one that
  another computer began, on a shared folder, is never settled here: untrusted until it ends, or until the user trusts the
  project (`server/gate-mark.js`).
- Git in the browser edition (#3196, `core/git-rest.js`, `web/js/git-browser.js`): no git, GitHub's REST API only
  (api.github.com, which the page's Content-Security-Policy allows). The sign-in is OAuth's device flow with the public
  client ID of Silinx's GitHub OAuth App and no secret, through Silinx's relay (`relay/github-device-flow`, a Cloudflare
  Worker: only the device flow's two POSTs, with only their own fields, a body of 4 KB at most, only Silinx's OAuth App
  (its `CLIENT_ID`, without which it forwards nothing, #6925), only Silinx's origins, nothing kept nor
  logged; the page's policy allows its origin), or, with no relay, a fine-grained personal access token the user pastes
  (checked with GitHub's API before it is kept, never shown again). The device flow asks for the narrowest scope that
  works, `public_repo gist` (the public repositories, the gists of the short links Share Project… makes with Generate, #3995, #4073); the user's private
  repositories (a Classroom assignment's) only when they tick them at the sign-in, which asks for `repo gist`: an OAuth
  App has no scope for a single private repository, which only a fine-grained token (the pasted way) limits to the
  repositories chosen (#3356). Its token is kept in the user's browser only, sent only to GitHub's API in the
  `Authorization` header, never in a URL nor in a message; Sign out of GitHub forgets it. Where it is kept is the
  trade-off (#3356): the site is served from `pmnmalo.github.io`, an origin that every GitHub Pages site of the account
  shares (the development build's `dev/` too), and a page of that origin reads its storage. The sign-in dialog's **Remember me in this browser**,
  ticked by default (the maintainer's choice: a student signs in once), keeps the token in `localStorage` (kept across
  sessions, readable by any page of the origin, as its label says); unticked, the token is kept in the tab's
  `sessionStorage` only (forgotten when the tab closes, read only by a page of the origin loaded in that same tab); each edition has its own key (`silinx.github-token`, the development site's `silinx.dev.github-token`).
  The single file opened from the disk (`Silinx.html` at a `file:` address) never remembers it (#3530): in Chrome every
  page opened from the disk shares that one origin and its `localStorage`, so there Remember me is unticked and disabled
  (its tip says why), the token is kept in the tab's `sessionStorage` only, and a token left in `localStorage` is not read.
  A key is no boundary between pages of one origin, so the remaining exposure is the account's other Pages sites,
  which are the maintainer's; an origin of its own (a custom domain) would remove it. A repository's address is checked as the server's (github.com's only), the sign-in page linked is github.com's
  only, and an opened or pulled file passes the import gate; the repository's hidden and binary files stay on GitHub,
  never run nor deleted. A cloned project is untrusted (#2830). A commit moves its branch only forward (never forced).
  On a server, `SILINX_GIT=github` (`server/git-github.js`) uses the same back end with the environment's token
  (`GH_TOKEN`), never stored nor logged; what a project was at its last commit is kept in Silinx's configuration
  folder, out of the workspace, so that the MCP's file tools cannot point its commits at another repository.
- The MCP server's outbound channels (#3363): an assistant led astray by what it read must not send a project where it
  chooses. `git_init` sets a project's remote only to a GitHub repository the user's configuration file names
  (`mcp.remotes`: `owner/repo` or `owner/*`), and `git_push` sends a project the MCP server cloned (`git_clone` takes any
  GitHub repository) only when every repository its push reaches is of that list (#6982: the clone's record kept in
  Silinx's configuration folder, out of the workspace, through Trust Project and a rename; a refused push names the
  clone's repository and what to add; a clone whose record cannot be written is removed and the clone refused, #8714; the record
  is of the clone's real folder, #9057); so `git_push` reaches only a remote the user set or one of that list (the
  interface's Push, and a clone the user made, are the user's). `share_project` and `follow_project` connect only to the Silinx server of this computer
  (loopback) or to a relay the configuration file names (`relay.relays`), never to another host, a private or local
  address included; the Cloudflare relay set (`live_relay`, `config.json`'s `liveRelay`, which `share_project`'s
  `relay: true` uses) passes the same check: `live_relay` sets only a relay of `relay.relays`, and one set before that
  no longer named there is refused (#6237), so an assistant cannot pick a relay of its own; the interface keeps its
  relay in the browser (below), and the HTTP API refuses a `liveRelay` setting as unknown (#4753). With `SILINX_GIT=github`, where a commit, a new
  branch and a merge are pushed at once, the MCP's are checked as its `git_push` is (#6982). `link`'s `base`, the
  address a project's link (or a short link and its key) opens, is Silinx's site or a page under it, or a Silinx server
  of this computer (loopback), never another site (#8721). Both lists are `FILE_ONLY` settings: the page cannot change them. A tool's result that holds a
  project's or a remote's text (`read_file`, `find_in_project`, `git_log`, `git_diff`, `git_checks`, `get_report`, `import_project`'s and `git_clone`'s
  whole result (#6241: the names their zip, folder or repository chose), `import_source`'s warnings, `follow_project`'s files and names, `share_project`'s followers and warnings, `open_link`'s design,
  `project_info`, `list_projects` whenever it lists a project (their `silinx.json`'s tops, boards and devices, a damaged one's
  error, #6929), `open_link` on a project that was there already (its top and board, #6929), a project's own lab in `lab`, the lines a design prints in `simulate`, the programmer's log of
  `program_board` (`server/mcp-board.js`), `grade`'s results (the students' names and tests, `server/mcp-grade.js`,
  #3864), a module's Symbol Info (`server/mcp-symbol-info.js`, #3935), and every tool's error, #3528;
  a failed `check_syntax`'s, a `simulate` that did not start, a failed `run_process`, a `verify` that failed or could
  not run, and a failed `c_simulation`, `c_cosimulation` or `c_synthesis_report`, whose lines quote the design's
  names, #3681; `git_status`, `git_pull`'s files and warnings, `grade`'s run, `timing_paths`, `related_view`,
  `read_symbol`, and `check_drawing`'s and `check_constraints`'s problems, #4174)
  is labelled after its text, and `untrusted` in its structured content: data, never instructions. Every tool that
  takes a project is labelled by default, and so are `import_project` and `git_clone` (`OUTSIDE_PROJECT`,
  `server/mcp-util.js`, #6241), a result that holds only Silinx's own text says so (`untrusted: false`); the
  label ends the untrusted text with a nonce made for that call ("[End of untrusted content <nonce> …]", the nonce in
  `structuredContent.untrusted` too), and a look-alike of it in the text is neutralised (#4738), invisible characters
  (zero-width, bidi controls) in it and its letters' Cyrillic, Greek or full-width look-alikes too (#6241), found on a
  folded copy of the text (other brackets or none before the end line's words, accented, mathematical or small-capital
  letters, blank and tag characters, hyphens, #6952), in an object's keys and the label's description too; so is one
  in a tool's progress notifications (a job's log line, #6241).
  `open_link` takes a design's own board and top only as names, as the link's `board=` and `top=` are.
  What an assistant writes into a project the user made (trusted) is the user's own: `write_file` there reaches the native
  tools when the user runs them, a constraints file included (Vivado reads an XDC as Tcl, within the commands Vivado allows
  there), so an assistant's changes to a trusted project are the user's to review before building (#6928). So is a file
  `import_source` copies from the exchange folder into a trusted project (the MCP's, and the interface's Import Source):
  the project stays trusted, and an imported constraints file reaches Vivado as a written one does (#8724).
- What the MCP server tells an assistant of the user's folders (#3412, #3418): its results and errors name the
  workspace and the exchange folder `<workspace>` and `<exchange folder>`, never their absolute paths (the user's name,
  their folders); a file of `build/` it reads is redacted as a report is (the ISE machine's address); and its
  `import_project` never takes the exchange folder as a whole (by default the user's Downloads: a `.xise` at its root,
  or the folder itself), only a project's own folder in it.
- The workspace folder the MCP server may choose (`workspace_folder`, `server/workspace-folder.js` `interfaceOnly`, #9058):
  never a hidden folder, an application's data or a Windows network folder, by its real path; those are the user's to
  choose, in the interface. `test/workspace-folder-records.test.js` tries each.
- What the MCP server writes in the exchange folder (`server/mcp-transfer.js` `writeExchange`): a new file only, opened
  with `wx`, or for a replace a new file beside it renamed over it, so a symbolic link is never written through; a path
  whose file is a symbolic link, or that goes through one that leads nowhere, is refused whatever it names (a dangling
  link is not resolved, so its target would escape the folder's checks).
- A short link (#3223, `core/gist-link.js`): the project is encrypted where the link is made (AES-GCM, a random
  256-bit key and 96-bit IV each time) and saved as a secret gist of the user's account; the key is only in the link's
  fragment, which a browser never sends, so GitHub keeps only the ciphertext. Opening it reads the gist through GitHub's
  API with no credentials (GitHub's answer read to a cap before it is parsed, #3362), checks it is a Silinx link's, decrypts it (a wrong key or a changed gist refused by AES-GCM's
  tag) and imports it as a design link: the same import gate and limits. A secret gist is unlisted, not private:
  anyone with the link opens the project, as with the full link. Its expiry (#3629) is kept beside the ciphertext and
  authenticated with it (AES-GCM's additional data: a date changed, the key no longer opens it), and in the gist's
  description, so that making a short link deletes the user's expired Silinx gists without their keys (only gists
  whose description and single file are Silinx's). An expired link is refused by Silinx, but its gist stays on GitHub
  until it is deleted: anyone who kept the link and the gist could still decrypt it by hand. Short Links… (#3635) lists
  and deletes only those gists of the account; the links this browser made (with their keys) are kept where its
  sign-in is (localStorage; at `file:`, the tab only), never sent anywhere.
- At every release, CI scans for private data (e-mail addresses, computer names, network addresses and
  paths, keys and tokens, Xilinx files, a bitstream under any name) the tracked files, text, compressed
  and binary, and every line, binary file and commit message, author and committer ever added to `main` (#3366); CodeQL analyses
  the JavaScript nightly and at every release, all but test/'s (test-only code, never in the app, whose alerts were
  all false positives, #7789); Dependabot's alerts report a dependency with a known
  vulnerability, and Dependabot updates the dependencies weekly and opens security updates at once.
  Before every push, `node scripts/check-private-data.mjs` checks the tracked files, and there also the ssh build
  machine's host and user as that computer's `config.json` names them, never written in the repository, and the
  maintainer's own names as salted hashes there (`privateData`, made by `--hash-name`) (#6918). Every pull request's
  commits (their lines, messages, authors) are scanned by its required check (`--commits origin/main..HEAD`), and the
  release, development build, site and npm packages' jobs scan what they upload (`--files`) for what a build may add (a
  home or temporary folder with a user's name, this computer's, a private name, a key, a token, a password) (#6918).
- Every release lists its files' SHA-256 checksums (`SHA256SUMS`, also in its notes) and carries GitHub's
  build provenance attestation of each file: how to check a download is in the README and
  [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md).
- The workflows install the dependencies without their install scripts, their checkouts keep no credentials,
  and a token that writes reaches only the job that publishes (a release, the npm package, the development
  build, the site), which runs no code of the repository's dependencies: a job that reads builds the files,
  and the publishing job takes them from its artifact; Dependabot proposes an npm version, an action's release and a
  Docker image's digest a week after it is published. The Docker images' bases are pinned by digest.
- The workflows use GitHub's own actions only (`actions/*`, `github/codeql-action`), each pinned by its commit
  (`test/workflows.test.js`); the repository's Actions settings are to allow only GitHub's (the maintainer's). A value given to a workflow run
  by hand is never written into its script: it reaches it through an environment variable, quoted, checked against what
  it may be (usability.yml's test files, language, seed and steps), and a JSON made of it is made by `jq` (#6927).
- Only the project's collaborators open pull requests (the repository's setting), and no workflow runs on
  `pull_request_target` (`test/workflows.test.js`, #9651). Anybody's issue or comment starts `external-reports.yml` (#9616),
  with a token that writes issues and pull requests: it checks out nothing, uses no action, and only the number reaches
  its script (`test/external-reports.test.js`).
- What Silinx downloads at its first use rather than ships (Arduino's avr-gcc, the open families' nextpnr, the RP2040's
  firmware, MicroPython's) is pinned by its hash, checked before it is kept in the configuration folder, and checked
  against that pin again by each process's first use (#6922): a kept file changed is downloaded again.
- The self-hosted runner with Xilinx ISE (the maintainer's machine) runs only `ise.yml` and `quality.yml`,
  scheduled or started by hand, on `main`, with a read-only token and no credentials kept; never a pull
  request's code. Every workflow's jobs are checked for it in `test/workflows.test.js` and `test/ise-runner.test.js`; nobody
  outside the project's collaborators opens a pull request. Its jobs run as a user of their
  own, but that user reaches Docker Desktop's socket (`scripts/ise-runner/install.sh --docker-acl`), and Docker
  Desktop runs as the maintainer: that socket is the runner's real boundary. Code run in those jobs (a dependency of
  `main`'s lockfile, a parser led astray by a design of the corpus) could start a container of its own that mounts
  any folder Docker Desktop shares; Silinx's own `docker run` options protect only its own containers. So the
  machine's Docker Desktop must share only the runner's work and cache folders (Settings ▸ Resources ▸ File sharing),
  never the whole of `/Users`.
- The project's own Mac for part of CI's macOS unit tests (#11442, `scripts/ci-mac/`), another machine, runs only `ci.yml`'s
  unit parts, by a tag `v*` or `main`'s scheduled run, and the probe `ci.yml` starts on `main`: a hook refuses every other
  job before its first step, a pull request's too, whatever its own copy of a workflow says (`test/ci-mac.test.js`,
  `test/workflows.test.js`). Each job has a virtual machine of its own, cloned from a clean image and deleted after it, with
  nothing of the Mac's shared; the hook refuses a second job in the same machine, by a mark the job's user cannot take away.
  The job's user there has no administrator's rights and no password, and the machine's packet
  filter, which that user cannot change, lets it reach the Internet but not the network the Mac is on, nor the Mac but for its
  DNS. What a job can read of the project's: its runner's configuration, which only takes jobs of that label, and the job's
  read-only token. The Mac keeps no other credential of GitHub's. A second filter with the same limits, Softnet, runs on
  the Mac, where a job that a flaw of macOS made its machine's administrator cannot turn it off; no machine starts without
  it. This runner's real boundary is the virtual machine and Softnet, which starts as root on the Mac.
- On GitHub, secret scanning and push protection refuse a token or key at push time, and private
  vulnerability reporting is on.

## Files and projects from outside (#2830)

A project's zip, an ISE project (`.xise` and its folder), a Silinx project imported from its folder (#3965: every
file but the hidden ones and `build/`, put through the import gate as a zip's entries, `core/project-folder.js`
`silinxFolderSkips`, `server/mcp-transfer.js` `import_project`), a design link, a file added to a project, a drawing
(an ISE schematic, a PNML Petri net), a wave configuration, a test bench's data, and whatever the MCP server imports
or writes can come from anyone: a course site, an e-mail, a forum, an assistant led astray by what it read. Silinx
treats them as untrusted, in three layers.

**What such a file must not do:** run a script in the page (a name or a label shown as markup); read or write a
file outside its own project (`..`, an absolute path, a symbolic link, also one changed by another process between the
check and the open: the file opened is checked too, #4744; a hidden folder such as `.git` with its hooks; the
server's own files of a project, `.silinx/` and `build/`'s reports, caches and captures, are reached with no symbolic
link on their way and written whole then renamed over, never through a link, #6931);
exhaust the memory or the stack (a zip bomb, a file far larger than it says, a billion-laughs XML, a deeply nested or
endlessly chained source, #2577); read a local file or the network through the XML parser (XXE); replace another
project or the user's settings; or run a program outside the browser's sandbox (ISE, Vivado, ssh, Docker, programming a
board or a PROM) without the user's say.

1. **One import gate** (`core/import-gate.js`, the same module in the browser and on the server): every outside file
   passes through it before any parser or editor sees it.
   - Sizes: the zip (64 MB), the decompressed total (256 MB), the files (5000), each file (64 MB, a text 16 MB), a
     source's line (1 MB), the nesting of brackets, XML elements and JSON (256), an HDL file's `elsif` / `else if`
     branches (1000). A zip's sizes are checked before each entry is inflated, and inflating stops at the size the
     entry declares.
   - Names: relative to the project, no `..`, absolute path, drive letter, backslash, control character, invisible
     or direction character (zero-width, bidi override, #3414), `< > : " | ? *`, hidden file or folder, reserved name
     (`build/`, `CON`, `NUL`, `COM¹`, `__proto__`, …), symbolic link, a name that differs from
     another only as a case-insensitive file system reads it (its case, `ſ`, its NFC / NFD form: the server's fold,
     `core/fold-name.js`), or another spelling of `silinx.json` (#3034). A refused entry is never inflated. The same
     rules hold for a file the server writes (`PUT /projects/:p/file`, #3414) and for the paths an imported
     `silinx.json` names (its files, its constraints: never `silinx.json` itself, which updating the constraints would
     overwrite, #3411).
   - XML (`.xise`, `.sch`, `.sym`, PNML, `.wcfg`, `.svg`): valid UTF-8, declared so or not at all (#3414), with no DTD
     and no entity declaration, so no external entity and no entity expansion, whatever parser reads it next (Silinx's
     own XML readers expand none either).
   - Types by extension and content: a text file (a source, a drawing, constraints, a memory's data) that holds a
     NUL byte or is an HTML page is refused; text is read as UTF-8, its invalid bytes replaced with a warning. Any
     other file (a document, an image, a page or a script under its own extension, `.html`, `.js`) is kept as it is,
     opaque, and an `.svg` as XML: Silinx never renders such a file as a page nor runs it (the server sends a file as
     `text/plain`, with `nosniff`). Nor does the server serve a package's own documents: from the folders outside `web/`
     (the code, the packages it loads) it serves no HTML, SVG, XML or PDF file nor a folder's index, and every response
     but a script's carries `Content-Security-Policy: default-src 'none'; sandbox` (#4172).
   - The result: the files accepted, and each refusal with its reason, in the console and in the MCP tools' results.
     A file refused is left out and the import goes on; a bomb refuses the whole import.
2. **Safe output:** what a file names (a module, a port, a label, a comment, a file) reaches the page only as text:
   `textContent`, attributes set through the DOM, SVG text escaped (`web/js/dom.js` `esc`). `test/safe-output.test.js`
   fails on HTML built from a non-constant string that is not among the reviewed sinks (every spelling of a sink, in
   `web/js` and the pages' inline scripts; the SVG and HTML templates of `core/` and `server/` too, #2986; a style
   sheet built from a non-constant string too, its project text through `CSS.escape`, #6934), and
   `test/ui/safe-output.test.js` opens every kind of drawing and an HDL source with a payload in each text field. The
   Content Security Policy (`server/csp.js`) runs no inline script but the page's own, by hash, so an injection that
   slipped through still could not run. The local server's pages have no `'unsafe-eval'` (#4741): the compiled simulator
   (`core/compiled-sim.js`), whose generated code holds no name of the design, only its own variables and numbers, runs
   in a worker started from its file, under that file's policy, not the page's; the page only checks the design. The
   server's scripts are sent with `'unsafe-eval'` for the Workers started from them (`workerCsp`, #7168), which run it,
   Trusted Types enforced there too. The static editions keep `'unsafe-eval'`, for their workers started from Blobs,
   which run under the page's policy (a `file:` page cannot start one from a file); what reaches their `eval` is only
   the code of the modules `test/trusted-types.test.js` lists, through `scriptFunction(…)` (#7168). Their `connect-src`
   keeps `*.workers.dev`: the Cloudflare relay is set by the user at run time, which a policy written at build time
   cannot name. The test lists the application's only dynamic code.
3. **Trust for outside projects** (`core/trust.js`): an imported project (a zip, an ISE project, a design link, the
   MCP's `import_project`) is marked `trusted: false` in its `silinx.json` from the import's first write (an import that
   stops halfway leaves no trusted project), whatever the zip's own `silinx.json` says; no file route or MCP tool
   writes, renames or deletes `silinx.json`, by any spelling a case-insensitive file system takes for it (#2956), nor do the browser edition's stores and a
   design link (#3034).
   It opens, is edited, checked, simulated and implemented with the Silinx toolchain; AMD Vivado and Intel Quartus Prime
   (`server/impl-routes.js`, the implementation's `untrustedMessage(…, 'AMD Vivado', …)`; Xilinx ISE too until #6940, no
   toolchain since) and
   programming a board or a PROM, the logic analyzer's capture on the board and Open in VS Code (#6921) are refused (the
   server's 403, the browser edition's error, the MCP tool's) until the user trusts it: the console says so when the project opens, with a **Trust Project** button. A
   bitstream of the workspace named by its path takes its project's trust (#3039), also when named in another case on a
   case-insensitive file system (#3358), and a bitstream built for another device than the project's is not
   programmed, by the server as by the browser, unless the request forces it (#3040).
   Trust is recorded outside the project (#4735): `trusted-projects.json` in the configuration folder (`~/.silinx`,
   `server/trust-store.js`) lists the folders (where they really are) and ids of the projects the user made in Silinx
   (New Project, an example) or trusted. A project without a record is untrusted, whatever its `silinx.json` says, so
   a folder that reaches the workspace outside Silinx's imports (unzipped by hand, cloned with command-line git, a
   synced folder, one restored from the `.trash`) waits for the button too; its notice says why, and nothing of that
   mark is written into its `silinx.json`. Rename Project moves its record, Delete Project removes it, and a folder
   deleted outside Silinx loses it when the projects are listed; a record made with no id takes the project's id the
   first time it is matched with one (#6931). The first run
   with no records file records the workspace's projects trusted until then, once (an update untrusts none of the
   user's own); a records file that cannot be read trusts nothing. The browser edition keeps the same records for a
   folder on the disk in the browser's storage (`web/js/trust-records.js`); its own storage needs none.
   Saving the project's description does not make it trusted; only that button does. The MCP server has no tool to
   trust a project, by design: an assistant led astray by what it read cannot. Its `run_process` runs the Silinx
   toolchain, or AMD Vivado or Intel Quartus Prime as Toolchain Settings configure them (a local install, Docker, ssh) for
   their devices (no `toolchain: 'ise'` since #6940), and its `program_board` (#2298, `server/mcp-board.js`) programs the project's board through
   the interface's own function (`server/impl-routes.js` `startProgramming`), both under the same trust gate: an
   assistant's writes into a project the user made, which is trusted, can reach those tools and the board. Its `program_prom`
   (#4751, `server/mcp-board.js`) programs, verifies, backs up or erases the board's PROM through the interface's own
   function (`startProm`), under the same trust gate. A project made in Silinx is trusted
   from the start, but for one the MCP server makes (`new_project`, `new_project_from_example`, `open_link` of an
   example): it holds what an assistant writes, so it is untrusted too, its console line and refusals saying it was made
   through the MCP server (#2981).

   A program a project gives a System's ESP32 node runs in the simulations of an untrusted project too, in the page and
   in the MCP server's `simulate` (#6323, after #6245's refusal), kept from the JavaScript it runs in: MicroPython's
   WebAssembly port (its npm build in a Worker, Silinx's JSPI build on the page's thread or in Node) hands its program
   JavaScript values through one table, which `core/micropython-guard.js` guards before MicroPython loads. The table keeps
   only the node's bridge (`_silinx`: the functions of its `machine` and `time`, which return numbers, booleans and
   strings, and which the program cannot change) and puts an empty frozen function in place of any other value: the `js`
   module's `globalThis`, a function's `constructor`, what `jsffi.to_js` makes, a JavaScript error; that function, called
   or constructed, ends the run with its message. So the program reaches none of Node (`process`, the file system, child
   processes), nor of the page or its Worker (the DOM, `fetch` within `connect-src`, the `silinx-assets` cache that
   `web/js/sw.js` serves, IndexedDB, `postMessage`). Its file system is MicroPython's own, in memory. The guard fails
   closed (`assertGuarded`): the guard depends on the names the port's JavaScript gives its table, so after each load the
   engine checks that the load put its table through the guard, that the table's first entry is the empty function, and
   that `js` reaches nothing. Otherwise it runs no program and says why, so a MicroPython update that renamed the table,
   or kept it in a closure, would stop the simulation rather than run unguarded. Tests:
   `test/micropython-guard.test.js` (every value the program holds the bridge's or the empty one; the canary, the npm
   build's load through the guard; a build the guard does not see refused; unguarded, the same program reaches Node's
   `process`), `test/mcp-system-esp32.test.js` (an untrusted project's program that would write a
   file here), `test/ui/system-esp32.test.js` (on JSPI and in a Worker, nothing of the page reached).

### A project shared live (#3181, #3182, #3183, #3355)

Share Project… (and the MCP's `share_project`) shares a project through a relay or the owner's page (#3227), end-to-end encrypted with a key in the
link's fragment: the relay sees no file. A follower's (a viewer's) link reads only. An editor's link writes too, and
the two are different links (#3996): the editors' carries the room's signing key, which the viewers' has not and cannot
be derived from, and the relay or host and every participant apply an edit only when its signature is the room's (a
viewer who forges one is refused). Share Project… shows each link only when asked (a masked field, Show), and its QR
code only in a window of its own. The owner changes a participant's role (#3997): a viewer made an editor is sent the
signing key alone (a frame the room gives to that participant only); an editor made a viewer renews the room's signing
key (the room and every participant told the new public key, the other editors given its private half): the old key's
edits, the demoted participant's and the old editors' link's, are refused from then. The editors' public keys are the
owner's to say (#4745): the owner's page makes a key of its own and signs with it a numbered list of the editors' keys
(`core/collab-editors.js`), which the relay or host takes from the owner only, each list past the last, and which every
participant checks against the owner's public key that the links carry (not one the relay or the document gives); an
edit names its key and passes only when that key is the last list's. Each editor's key is its own: its page makes it
and never sends its private half; an editor's link carries an invitation key, with which the page signs its request
to be listed (the room gives it to the owner only), and a viewer promoted is listed by its own key. Demoting an editor
takes its key out of the list and renews the invitation, so that the old link lists no one again; the other editors
keep their keys. A room lists 32 editors at most. An editor's link writes: its holder changes
the text of the project's text files (HDL, constraints, C / C++, notes) and its drawings (#3183: their states and
transitions, a table's outputs and cells, merged per field into the drawing's structure, `core/collab-model.js`), signed with the link's key,
and since #4418 creates, renames and deletes the project's files and changes its description (below: **An editor**). An editor's link is a
bearer capability that can be forwarded, so what it writes is a file from outside: at the owner's, each change passes
the import gate (`core/collab-doc.js` `gateEdit`; a drawing as its normalized JSON, its HDL generated by the
owner's Silinx from it, never taken from the editor) before it is written, what the gate refuses is not written (a
warning says why), and the project is marked untrusted before the first change is written (`madeBy: "editor"`): AMD Vivado, Intel
Quartus Prime and programming a board or a PROM are refused for it, its messages saying an editor changed it, until the user trusts it
again with Trust Project; a later change untrusts it again. An editor's Save Version and Restore requests are done by
the owner at most 4 of each editor's and 20 of all every 10 minutes (#6933, the rest refused); the versions saved at an
editor's request are marked so and dropped first when the owner's store is over its count or its bytes, named or not,
so that they never keep it past its limits nor push out the owner's own; where a deletion is for good (the browser
edition's storage, no .trash), the project is kept as a version before an editor's deletion is written. A project
followed is not copied into the follower's workspace.

### A design opened from a link (#2826, #2829)

A link (`…/#design=…`, `#open=example:<name>`, `#open=<zip address>`, with `view=`, `top=`, `board=`) can come from a
slide, an e-mail or a forum post. What it can do: open a design in a project of the user's workspace (a new one, named
after the design) and its view (Try it, the test bench's simulation, the board emulator), all inside the browser.
What it cannot do:

- **Run a script, or carry markup:** its project's name and `top=` / `board=` must be names (letters, digits, `_`,
  `-`), anything else refuses the link; its files go through the import gate above and reach the page as text.
- **Exhaust the memory:** the link's design is at most 64 000 characters, inflated to at most 4 MB (inflating stops
  there) and 400 files; a zip at an address is read to at most 16 MB, then through the gate.
- **Reach this computer or a local network, or send anything:** `open=` takes an `https:` address only, with no user
  name or password, never `localhost`, a loopback, private, link-local or carrier-grade address, an IPv6 local one or
  one that carries an IPv4 address (Teredo, 6to4, NAT64), a `.local` / `.lan` / `.internal` / `.corp` / `.svc` name or
  one that never resolves (`.test`, `.invalid`, `.example`), a single label, or a name with an empty label (also a
  decimal or hexadecimal address, read as the browser reads it, and a name with its trailing dots, #3415). Another
  internal name, under a suffix not listed here, is not recognised as one: the dialog names the address for the user to judge. The
  check reads the host's name, not its DNS: a public name that resolves to a private address passes, but being
  `https:` it cannot reach the local server, which serves plain `http:`. The
  zip is fetched by the browser, never by the local server, only after the user agrees in a dialog that names its
  address, with no cookies and no referrer, and never through a redirect: the address the dialog names is the one
  read (#3042). The MCP server's `open_link` fetches nothing: it opens a design inside
  the link or an example. The link's hash is never sent to a server (a browser sends no hash in a request; the site's page count
  takes the page's path, not its hash), and it is cleared from the address once read.
- **Save the user's work unasked:** a link given to a Silinx already running (its address's hash changed, which another
  page holding its window can do) saves the open documents only once the link is read and agreed to: a hash that is
  no link, or a broken one, saves nothing; a document with changes not saved yet is saved only when the user says so
  (Save and Open), or once the user agrees to fetch a zip (#3362). A link's files pass the import gate before any of
  its HDL is compiled or its drawings read (the HDL a drawing makes again: from the files the gate passed, then gated).
- **Replace the user's work:** a project of the design's name is opened as it is when its files are the link's; one
  that differs is replaced only when the user chooses Replace (the old one to the workspace's `.trash`, or deleted
  from the browser's storage, as the dialog says); Keep Mine leaves it. The MCP server's `open_link` never replaces
  one. No setting (interface, language, toolchain, MCP folder) is changed by a link.
- **Show the page under another site's:** the Pages site and the single file do not start in another site's frame,
  but say so with a link that opens them in a tab of their own (#3041); the local server's pages refuse a frame by
  their policy (`frame-ancestors 'none'`).
- **Set the local server's token:** only an address whose hash is the token alone (`#token=…`, the one the server
  prints, or the one-time code a launcher opens, `#code=…`) stores it, and a token replaces the one kept only when the
  server accepts it (#2955); a link with other options never sets or replaces it, and the link's fetch never
  carries it.
- **Run anything outside the browser:** opening a link runs no vendor tool, shell or programmer; Try it, the simulation and
  the emulator run the design in the browser's simulators, which a Stop ends. A project made from a link's design
  or zip (not an example) is an imported one (trust, above): AMD Vivado, Intel Quartus Prime and programming a board or a PROM wait for
  its Trust Project.

Privacy: a `#design=` link holds the whole project, its comments too (a student's name in a header): Share Project…
says so first, and shows the link only when asked (a masked field and its Show button, #3995: not read off a projected
screen); a short link's window names the GitHub account that keeps the gist and the project's repository, private or
public. A broken link, a design that does not decode, a zip that cannot be fetched, or a view the design does not
have is an error in the console, the workspace as it was.

### A skin from outside (#6347)

A user may import a skin's file (*View ▸ Skin ▸ Import Skin…*) that someone else made. A skin changes the look of
the window's frame. It is a JSON manifest of data only, and Silinx's own skins are written in the same format and
go through the same check (`core/skin-check.js`).

What a skin cannot do:

- **Carry CSS, markup or a script:**
  - only the keys of the format are accepted, and a colour only as `#rrggbb`;
  - its drawings (SVG) are read by a strict reader and rebuilt from an allow-list of shapes, attributes and value
    grammars (`core/skin-svg.js`), so a script, an event handler, a link, a style, an image, `foreignObject`, `use`,
    a DOCTYPE or an entity, a comment or text refuses the whole drawing;
  - the values reach the page only as custom properties set with `style.setProperty`, built from what passed;
  - its name and the file's are shown as text.
- **Reach another host:** a `url()` other than a gradient of the drawing itself is refused. The drawings are shown as
  images (`data:image/svg+xml`), which browsers draw with no script and no load. The page's Content Security Policy
  allows images only from the site itself and from `data:` and `blob:`.
- **Cover or fake the interface:** its drawings go in three fixed places of the frame (the bar's empty space, the strip
  under it, the logo), take no click (`pointer-events: none`) and hold no text. A document, the console, a menu or a
  dialog keeps its own colours. Its accent must be readable on the frame, at 4.5 : 1 in light and dark. A console line
  that quotes a skin's or a file's text gets no button from it, such as a Trust Project inferred from the text.
- **Exhaust the browser:** a file over 64 KB is refused unread. A drawing is at most 16 KB, 400 elements and 12 levels
  deep. A browser keeps at most 20 skins.
- **Arrive by itself:** a skin comes in only from a file the user picks, or from the JSON the user writes in New Skin… or
  Edit Skin…, which goes through the same check. It is kept in that browser's preferences,
  never in a project, a shared project, a link or an address, so opening a project, even an untrusted one, never
  changes the skin. What is kept is the manifest written back from what passed. It is checked again each time it is
  read, and one changed outside Silinx that no longer passes is left out, with a warning in the console.

`test/skin-svg.test.js`, `test/skin-check.test.js` and `test/skin-store.test.js` try a corpus of hostile drawings,
manifests and files, each refused with its reason. `test/ui/skins.test.js` imports hostile files in the page, and
checks that nothing is kept or shown, nothing runs, no button is added and no request goes to another host.

### A part from outside (#6394)

A user may import a part package (`.silinx-part.json`) that someone else made: a new part of the circuits, with its
own behaviour. A package is a JSON object of data only, read by one strict check (`core/part-check.js`) wherever it
comes from: a file the user picks, the user's library, a project's `parts/` folder, the MCP's `import_part`,
`new_part` and `edit_part`.

What a part cannot do:

- **Run code on the computer:** it holds no script and no code of the page's or the server's. Its behaviour is one of a
  closed set: drawn only (its pins drive nothing); a truth table of 0s and 1s (`-` for either), at most 10 inputs and
  1024 rows, covering every combination once, which Silinx looks up (`core/part-package.js`) and writes the circuit's
  VHDL and Verilog for from those 0s and 1s; a state machine, whose conditions are parsed and written again by Silinx's
  FSM generator, never copied; or a module of HDL, which runs only in Silinx's own HDL simulator
  (`packages/silinx-hdl`): no file system, no network, no host (`core/part-check-logic.js`, `core/part-logic.js`). Its
  pins' and states' names must be plain names (letters, digits, single underscores; no reserved word of VHDL or
  Verilog).
- **Act through its interactive bits:** an LED, a display, a switch, a button, a text display, a potentiometer or a serial display is one of a closed set, bound to the
  part's pins by name, at a place of numbers; each becomes what the library's parts are made of (lamps, inputs and
  sources), so it lights, drives a pin or takes a click as theirs do, and nothing else. A text display's texts are
  checked as the part's names (one line, at most 16 characters) and shown as text only; a serial display shows what its
  pin receives in the simulation as text only, its lines bounded (at most 2 of 20 characters; a control character moves
  the cursor or nothing). Its test vectors are levels
  of 0 and 1 on its pins and bits, run on its table, its core (within its budget) or its switches.
- **Reach outside from its HDL, or hang the page or the server:** its source is read before it is compiled: a system
  task but `$signed`, `$unsigned`, `$clog2` and `$bits` (`$system`, `$readmemh`, `$fopen`, `$finish`…), a directive but
  `` `timescale `` (`` `include ``), VHDL's `file`, `textio` and `std.env`, a library but `ieee`, `std` and `work`, a
  control or direction-override character refuse it, with the line. The simulator has no file but those it is given
  (none) and no host call. Its module is compiled, its ports matched to the pins, then run through every combination
  of its inputs before it is used, each step within a budget (`core/circuit-live-model.js` `PACKAGE_BUDGET`: 50 ms, the
  simulator's deadline in a process that does not wait; 100 000 events, a clock of its own; the simulator's own limits
  on loop iterations and delta cycles), the trial in 2 s: one that does not compile, settle or stop as a part's is
  refused with its reason. In Try it, a step past the budget stops that part (its outputs X), not the page.
- **Carry markup or reach another host:**
  - only the keys of the format are accepted (a key it has not, `__proto__` too, refuses the whole package), and each
    value must match its grammar;
  - its drawing goes through the skins' SVG reader (`core/skin-svg.js`): rebuilt from an allow-list, no script, event
    handler, link, style, image, `foreignObject`, `use`, DOCTYPE, entity or `url()` but a gradient of the drawing;
  - its name, part number, description, source, author and licence are shown as text only, on one line (no control
    or direction-override character); its datasheet link is accepted only as `https:`, with no user name or password.
- **Exhaust the browser or the server:** a file over 64 KB is refused unread; a part has at most 64 pins; a drawing is
  at most 16 KB; a table is checked in one pass over at most 1024 combinations; a library holds at most 200 parts.
- **Arrive by itself or replace another silently:** a part comes in only by the user's own act (Import Part…, New
  Part…, or an assistant's MCP call the user allowed). A part of the same id in the project or the library is replaced
  only when asked (`replace`). What is kept is the package written back from what passed, never the file's text, and
  it is checked again each time it is read: one changed outside Silinx that no longer passes is left out, with its
  reason. Its file's SHA-256 is part of its info.
- **Escape a project's trust:** a project imported with parts stays untrusted (#2830) until the user trusts it; its
  parts, like the rest of it, are simulated (Try it, Simulate) but nothing of it is built or programmed until then.

A part's link (`#part=…`, #6551) carries its package in the address: it is read as a design's link is, untrusted, its
length capped and its text inflated no more than a package may weigh (a compressed bomb is stopped), then checked as an
import checks it (`core/part-link.js`). Opened in Silinx, it only shows the part as text and offers it to the user's
library or the open project, with their choice; nothing of it runs, and a link that does not decode or whose part the
check refuses is said in the console, nothing kept. `test/part-link.test.js` and `test/ui/part-link.test.js` try broken
and hostile links.

Silinx's online catalogue of parts (#6563, `core/part-catalogue.js`) is a repository of its own (pmnmalo/silinx-parts):
its parts' files and an index of each one's size and SHA-256. Silinx pins that index at a commit and its SHA-256, so it
reads the index only when its bytes are the pinned ones, then a part's file only when its size and SHA-256 are the
index's, then reads it as any import (an index entry's keys, names and file's path have their grammar too; a file
outside `parts/<id>.silinx-part.json` is never asked for). The browser fetches them from GitHub's raw files at that
commit, the local server from its allowed hosts over HTTPS (server/kicad-libraries.js `pinnedFile`, kept by their
SHA-256 for offline use). A new part reaches Silinx only with a release whose pin moves; the catalogue's own CI reads
every part with Silinx's reader and runs its tests (`scripts/part-catalogue.mjs`) before it is in the index.
`test/part-catalogue.test.js`, `test/mcp-part-catalogue.test.js` and `test/ui/circuit-part-catalogue.test.js` try
changed and hostile files.

The user's library is kept, for the MCP server, in the configuration folder (`~/.silinx/parts/`, one file a part,
readable by the user alone, `server/part-library.js`; a link, a folder or a file of another name there is left out),
and, for the page, in that browser's storage (`web/js/circuit-part-packages.js`), never in a project, a share or a
link; either is checked again on every read. A part's drawing is shown as an image (`data:image/svg+xml`), its names
and texts as text, and the console's lines that quote them take no button from them. The MCP's results that
hold a package's texts are labelled untrusted (#6241).

`test/part-logic.test.js` tries hostile modules (`$system`, `$readmemh`, `$fopen`, `$finish`, `` `include ``, `textio`,
`file`, `std.env`, another library, a loop that never ends, one under one combination of the inputs, a zero-delay loop, a
clock of its own past the budget) and modules whose ports are not the pins; `test/part-check.test.js` tries hostile packages (a script, an event handler, `url()`, an entity, `foreignObject`, a
link, an image, a style, a name that is HTML, a datasheet that is not `https:`, a key the format has not, a huge file, a
table that overlaps itself or leaves a combination out), each refused with its exact reason;
`test/part-library.test.js` and `test/mcp-parts.test.js` check that a refused part writes nothing.

### Live sharing (#3181, #3182, #3227, #3361)

Share Project… (and the MCP's `share_project`) shares the open project live; anyone with its link follows it.

- **The relay** (`server/collab-relay.js`, `core/collab-room.js`): the Silinx server that serves the page, or another
  Silinx's relay named in the link. It reads nothing of the project: every message is sealed with a key that is only in
  the link's fragment (AES-GCM, `core/collab-crypto.js`), which a browser never sends. Opening a room takes the server's
  token (or a relay's key); joining one, its id. It forwards only the owner's updates (a follower's are refused) and,
  when the owner lets editors in, an editor's edits signed with the room's key (`core/collab-sign.js`). A follower's presence (who they are, what they look at) goes through marked with the client id it joined with, so it
  speaks for that follower only, never for the owner nor another (#3360). The owner's own frames are signed with the
  owner's key, the one its links carry (#8765, `core/collab-owner-sign.js`): every participant holds the link's key,
  so a frame sealed with it does not say who sealed it, and a follower whose link has the owner's key takes an owner's
  frame only once the signature that follows it is the owner's (one that is not refused, the follower told once); a
  follower whose link has no owner's key (a view-only link of an owner of before) takes them as before. What a join asks for (the whole document,
  who is in) goes to the follower that joined only (#3529): joining and leaving again multiplies nobody else's
  download. A room's id alone makes a join but no answer: the owner answers a follower only once it has shown that it
  holds the link's key, the owner's challenge (16 random bytes, sealed with that key, to that follower only) put back in
  its presence, sealed too (`core/collab-join-proof.js`); one that has not in 15 s is dropped by the room, told why. The
  owner's answers are also paced by the bytes they send (#6933,
  `core/collab-joins.js`: 32 MB at once, then 256 KB a second, a client 3 times in 10 s) and a room forwards its owner
  64 joins at once, then one a second (the next refused). Its limits: a
  follower's message 64 KB, the owner's 16 MB, a follower's presence 8 KB and 10 a second after a burst of 40 (the
  rest dropped, the follower told once, #4173), followers per room, rooms per server. An editor's edits (#4736): 50 a
  second after a burst of 200, 64 at most waiting for their signature's check, 8 signatures that are not the room's at
  most (past any of them the connection is closed, 1008); in a room without editors a follower's frames are dropped at
  once, the follower told once. Each editor's session seals its frames with IVs of its own, 8 random bytes then a
  counter, signed with the frame, and the relay or host forwards a session's frame only past the last one it forwarded:
  a frame replayed by whoever saw it goes no further, also after the room is made again: a Cloudflare relay's
  room after a sleep (its last counters kept in its object's storage, written a second at most after an edit) and a room
  the owner's page hosts after that page is loaded again (kept in the page's record of its share). The server's relay
  takes at most 256 connections waiting for their first message, all rooms and meeting points together, and 16 of them
  from one address (#6924), an owner's or a host's (with a token) 16 more of its own, so that another user of the same
  computer cannot keep a share from opening (#8718); the Cloudflare
  relay refuses a follow of a room its object does not hold before accepting it (no room made again, nothing stored),
  limits each address's connections when its Worker has the rate-limiting binding `RATE_LIMITER`, and gives an owner or a follower a room's
  object only, never a meeting point's, which only its host and peers reach, by a topic of the meeting's format. An owner's connection lost, its
  room is kept for 2 minutes (`RELAY_LIMITS.grace`) for the owner's resume (#3835): only with the room's resume secret
  (128 random bits the relay gives the owner alone when the room opens, compared in constant time, `same()`), the
  owner's client id and the server's token again (`core/collab-room.js`); anything else is refused as a room not
  shared. Its followers stay meanwhile; past the 2 minutes they are told and closed.
- **A relay of one's own on Cloudflare** (#4574, `packages/silinx-relay-cloudflare`, `web/js/relay-setting.js`): the
  browser edition keeps its address and its key (the Worker's `RELAY_KEY`, which opens a room there and so spends the
  user's Cloudflare quota) as it keeps the GitHub sign-in (#4737): in `localStorage` when the set-up window's
  **Remember the relay in this browser** is ticked (the default; readable by any page of the origin, as its label
  says), in the tab's `sessionStorage` when unticked; at a `file:` address in the tab only, Remember unticked and
  disabled, and a relay an older Silinx left in `localStorage` there is moved to the tab when read. The key is in no
  link, no address and no console line.
- **A room the owner's page hosts** (the browser edition, `#view=….host`; `#follow=…` in the links made before #4073): the followers reach it over WebRTC. With
  the owner's key in the link, the follower's page looks for the owner at a public meeting point: Trystero's WebTorrent
  trackers (`core/collab-meet.js` `TRACKERS`), and the owner proves itself with a signature only it can make. A link
  without it (made before the owner's key) is not followed: the codes once exchanged by hand are gone (#5868), and
  they guarded nothing the link's key does not (a code was sealed with it, as the meeting point's signalling is). A STUN server (`stun.l.google.com`, or this browser's own list)
  finds the connection's addresses. Those servers see the follower's IP address, so the follow dialog names them
  before anything is sent.
  A link may name a relay (`&relay=…`), which sees the follower's IP address and the name they give: on the site any
  Cloudflare Worker's relay is accepted, so the follow dialog marks one that is neither this Silinx's (the site's, or
  `config.json`'s `relay.relays`) nor the relay of this browser's settings as unknown, and Follow waits until the
  follower ticks that they know who runs it (#4742).
  Two browsers of one computer reach each other through loopback (#4494, `core/collab-loopback.js`): each hides its
  host address behind an mDNS name (`<uuid>.local`) the other does not resolve, so a remote host candidate at such a
  name gets a twin at 127.0.0.1 on the same port. This makes the browser send ICE's connectivity checks to a port of
  its own computer that the peer named, so it is kept narrow: UDP only, mDNS host candidates only, ports of 1024 or
  more, eight twins at most. The risk left is accepted. What is sent is a STUN binding request with the session's ICE
  credentials, which nothing answers but that peer's own connection; it carries nothing the peer chose. A peer could
  name 127.0.0.1 in its own description anyway, and the peer is someone with the link.
- **A follower** receives the project read only, and nothing it does changes the owner's. The owner may be anyone who
  sent the link, so everything the room shows passes the import gate first (`core/collab-doc.js` `gatedDocFile`):
  each file's size (1 MB), NUL bytes, an HTML page, an XML DTD. A file refused is not shown, and the console gives
  its reason; the MCP's `follow_project` refuses it the same way. A room whose document passes 5000 files or 64 MB
  or 100,000 drawing objects (`FOLLOW_LIMITS`) is left at once, with an error in the console. The 64 MB holds for the
  whole document (#3527): its encoded size, whatever it holds (values that are no text, updates waiting for others),
  counted as the updates arrive; an update that adds a part no shared project has (a root other than `meta`,
  `project`, `files`, `drawings`: `core/collab-roots.js`) is not applied, and the room is left. Nothing a follower receives is written to the
  disk.
- **The owner's activity** (#4002, `core/collab-activity.js`): what the owner does, not its files: where it is (its
  documents, views, task and selection), its runs (the processes' marks, the run's console lines, the Design Summary,
  the reports it opens), its simulations and its Board Emulators (their time, view, forces, inputs). Only the owner's
  frames carry it: the room refuses a follower's or an editor's (read only), and a page reads only what the room did
  not mark as another participant's. A follower checks every value as untrusted input (the view through a design
  link's checks, the others by theirs; 1 MB a value, 16 channels). The owner's computer's names are replaced in the lines,
  the reports and the Design Summary it sends, the page's as the MCP's `run_process`'s, by the server's own list
  (`server/owner-secrets.js`): the workspace and the exchange folder (as given and as the system resolves them), Silinx's
  configuration folder, the home folder, and the ISE host it reaches over SSH (with its build folder there). A follower's page replays the simulations and the
  emulators itself, from the files it already has: nothing runs on the server for it.
- **An editor** (an editor's link, `#edit=…`) changes the project's text files and drawings, creates, renames and
  deletes its files and changes its description (its sources, its top, its settings, #4418). At the owner's, an edit
  that changes another part of the document (its meta, a root of its own), builds on changes
  the owner does not have, or would take the document past 64 MB is refused before it is applied, said as a warning
  (#3527); each change passes the
  import gate before it is written (`core/collab-files.js`): a file of the project folder that is not shared is
  never replaced, changed, renamed or deleted, nor written as a drawing's HDL (`core/collab-shared.js`), a deleted file goes to the workspace's .trash, and the description's id, name, origin and trust stay the
  owner's, its paths only the project's files', as Merge Contribution takes another's description. An edit whose new
  items name the owner's client id (the versions' list, the answer to a request, which followers take as the owner's),
  or a client id another editor's edits used first, is refused by the owner and by every follower
  (`core/collab-authors.js`). The first one makes a trusted project untrusted (#3355): the vendor tools and the board
  wait for the user's Trust Project.
