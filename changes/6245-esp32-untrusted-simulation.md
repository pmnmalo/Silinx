In detail:

- **An untrusted project's ESP32 simulated only once trusted (#6245):** the MCP server's `simulate` of a System with
  an ESP32 node runs the node's MicroPython on this computer, in Node, where MicroPython's WebAssembly port reaches
  Node's own JavaScript (its `js` module): for a project from outside (imported, cloned, made by an assistant) it is
  refused until the user trusts the project, as compiling a node's firmware is (`untrustedMessage`, with its Trust
  Project; #2830). Tests: mcp-system-esp32 (the refusal, and a program that would write a file on this computer
  refused before it runs), processor-examples-esp32, processor-shield and system-example (their ESP32 projects trusted
  first); the board's `onHost` (core/system-doc.js), no test of its architecture's name (kind-conditions).
