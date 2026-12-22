In short:

- **In Portuguese, a process that fails or is stopped says so in Portuguese:** "O processo falhou: …",
  "Processo parado pelo utilizador.", whichever process it is.

In detail:

- **"Process failed: …" in Portuguese (#9493):** Implement Design, Synthesize, Generate Programming File, a bench's
  Implement and Program, Identify and a Zynq's PS programs still said it in English. Every process says it by one function
  now, a run's `failed()` (`web/js/console.js`), and Silinx's own reasons are translated (the step that failed, the devices
  not programmed, a PS program that did not compile or start); a tool's message stays as the tool wrote it. "Process
  stopped by the user." is said the same way (`stopped()`). Identify's failure with no reason of its own lists no entry
  in the Errors tab, as the other processes'.
