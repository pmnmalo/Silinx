In short:

- **The synthesis's refusals in Portuguese:** in the Portuguese interface, why the Silinx toolchain cannot synthesize a
  design is said in Portuguese, in the console and in the Errors tab.

In detail:

- **The synthesis's refusals in Portuguese (#9654):** every reason the Silinx toolchain's synthesis refuses a design with
  ("a process with waits cannot be synthesized (line 4)") has its Portuguese, its names, numbers and keywords kept; the
  console's line that carries it (`ERROR:Silinx - synthesis failed: …`), its entry of the Errors tab, the process's result
  and a bench's device's line are drawn in the interface's language, Yosys's own errors as it wrote them. A new refusal
  with no translation fails a test.
