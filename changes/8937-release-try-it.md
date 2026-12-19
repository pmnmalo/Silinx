In short:

- **Try it in a release:** a single FPGA or processor project's Try it runs in a release again, no longer refused as "a
  bench of several devices".

In detail:

- **A release's Try it of a single device (#8937):** Try it runs on the bench's scheduler (#7785, #8051), whose runs
  were refused outside the development build; now only a System of several devices, or one with an instrument (a
  terminal, a broker), is refused (`core/bench-alone.js` benchRunsHere), in the page's Try it and the MCP's `try_it`
  and `simulate` alike.
