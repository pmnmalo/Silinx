In short:

- **Portuguese:** the console's process lines are in Portuguese, every process's: `Iniciado : "Verificar Sintaxe".`
  and `Processo "Verificar Sintaxe" concluído com sucesso` (or `falhou (1 erro(s), 0 aviso(s))`); the tools' own lines
  between them stay as the tools write them.

In detail:

- **A process's header and result drawn in the interface's language (#9178, #9180):** the console drew a line in
  Portuguese only when it was the application's own; a process's `Started : "…"` and `Process "…" completed
  successfully / failed` lines, which a tool's run writes (the server's Check Syntax, ISE's, the browser's checks), stayed
  English, though #8959 had given them patterns. The console now draws every such line through the translations
  (`web/js/console.js`), its English text kept as the message's, and the patterns cover every form the processes write: a
  header with no `of`, the result `of <module>`, its counts of errors and warnings, a reason after `failed:`
  (`web/js/i18n-messages.js`). `test/web-i18n-templates.test.js` checks each form; the Portuguese UI tests of Check
  Syntax and Check Bench expect the Portuguese lines; UI-GUIDELINES says it.
