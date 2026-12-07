In detail:

- **The UI test source-language-choices waits for a file's VHDL badge (#7654):** after Source Properties set a file's
  own VHDL standard, it read the file's badge at once, which a slow run could read before it was updated (VHDL-93 for
  VHDL-2008). It now waits for it.
