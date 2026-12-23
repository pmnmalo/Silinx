In detail:

- **Two UI tests click a side panel's tab once it is there:** a bench's Build All after a reload (#7988) waits for the
  page to be shown, hidden while the last project reopens, and the browser edition's Try it for the new project's tabs;
  CI's runs clicked a moment too early.
