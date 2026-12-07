In detail:
- A drawing's signal renamed (#7644) checks its new name with the project's identifier rule (core/ident.js isName, VHDL's __ and last _ after it) and builds its patterns with the project's RegExp escape (core/escape.js escRegExp) in core/signal-rename.js, core/port-rename-hdl.js and core/rename-signal-project.js, no copies of their own (#7663: test/ident-escape.test.js, #3545, #4772).
