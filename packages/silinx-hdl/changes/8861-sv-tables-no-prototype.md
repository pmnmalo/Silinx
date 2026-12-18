In detail:

- **The SystemVerilog test benches' tables have no prototype (#8861):** a covergroup's `option.toString = 3` is refused
  as an unsupported option, as any other unknown name (it was taken as one), and a mailbox's `mb.constructor(1)` says
  `mailbox has no method 'constructor'` (an internal error before). The tables the classes, constraints, covergroups and
  mailboxes read with a computed key (`BIN`, `REL`, `OPTIONS`, `TYPE_OPTIONS`, `METHODS`, `SAME`, `CLASS_ONLY`) are
  made with `__proto__: null`, as #3560's check asks of the front ends' tables. Tests: proto-names,
  lang-verilog-sv-cover, lang-verilog-sv-mailbox.
