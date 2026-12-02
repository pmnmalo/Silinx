In short:

- **Help & Feedback:** Settings ▸ Help & Feedback says where to report a bug, ask for a feature, ask a question, send
  feedback or report a security problem, and opens the page on GitHub; a bug report's form comes with the Silinx
  version, the edition, the browser and the system filled in, if you agree (never a project, a file or your name).

In detail:

- **Settings ▸ Help & Feedback (#6938):** *Report a Bug…*, *Request a Feature…*, *Ask a Question…*, *Send
  Feedback…* and *Report a Security Problem…*, in the header's Settings and in the Help menu (the command palette);
  each a dialog saying where it leads (a public issue, GitHub Discussions' Q&A or General, the private security
  advisory of SECURITY.md) before its page opens in a new tab, a blocked tab's address said in the console
  (`core/feedback.js`, `web/js/feedback-dialog.js`, loaded on first use). The bug report form is prefilled, with a
  check box, with the version, the edition (local server, browser, single file) and the browser and the system by name
  and major version only. Issue forms for a bug report and a feature request, with the question's and the security
  report's links (`.github/ISSUE_TEMPLATE/`). The MCP server: an exception (core/mcp-parity.js), the pages written and
  sent by the user on GitHub. The user's guide (FAQ, Features) and CONTRIBUTING.md point to the menu.
