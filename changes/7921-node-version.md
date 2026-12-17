In short:

- Silinx says which Node.js it needs (22.22.3 or later on 22, or 24.15.0 or later) and refuses an older one at start,
  rather than failing at synthesis with "invalid value type 'exn'".

In detail:

- **The Node.js Silinx needs (#7921):** Yosys's WebAssembly uses the exception handling with exnref, which Node.js 22
  runs from 22.19.0 (its src/node.cc turns V8's exnref on), with its correctness fixes from 22.22.3 (nodejs/node#62783),
  and Node.js 24 from 24.15.0; Node.js 20 and 23 do not. `core/node-version.js` holds the rule; `silinx` (serve, mcp,
  every command) and the launchers (`Start Silinx.bat`, `Start Silinx.command`, `start-silinx.sh`, which checked 18)
  refuse an older one with one line naming the version needed and the one found; package.json's `engines` says
  `^22.22.3 || >=24.15.0`; the README and Getting started give it. A Yosys run without exnref says the Node.js needed
  rather than V8's message.
