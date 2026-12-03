In short:

- Trust Project no longer names Xilinx ISE: an untrusted project's notice, Trust Project's question and its line say that
  AMD Vivado, Intel Quartus Prime and programming a board or a PROM wait for the user's trust.

In detail:

- **Trust Project's words after XST (#6940):** what waits for an untrusted project's trust is one phrase now,
  `OUTSIDE_SANDBOX` in core/trust.js ("AMD Vivado, Intel Quartus Prime and programming a board or a PROM"), in the
  console's notice when it opens, Trust Project's question and its line once trusted (web/js/project.js), and the MCP's
  new_project, new_project_from_example and git clone texts (server/mcp-projects.js, server/mcp-git.js); a pull's
  failed mark says not to build it with those tools nor program a board from it (server/git.js). Xilinx ISE, no toolchain
  since #6940's first phase, is named by none. SECURITY.md's trust sections the same. Translations: the question and
  the line. Tests: trust, collab-edit, project-trust-record, mcp-transfer, mcp, mcp-settings, mcp-git, mcp-git-github,
  mcp-git-clone-exists, merge-projects, i18n-templates, the UI tests that quote the notice or the line (trust-project,
  trust-unrecorded, standalone-trust, projects, git, git-browser, git-clone-exists, git-repo-list and the collab tests,
  Portuguese in trust-project), usability project-lifecycle.
- **Tests the first two phases broke (#6940):** server's 409 test ran ISE's flow on a waiting fake Docker, which no
  implementation reaches since XST is no toolchain: it runs the Silinx toolchain's, the second request while the first
  loads; avr-compile-server's and xc16-compile-server's toolchain_info lines are found by their start, not their place
  (the Silinx toolchain's line came first).
