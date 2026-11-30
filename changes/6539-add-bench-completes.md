In short:

- **Add Bench on a new Board project:** an Arduino's, a Pico's or an ESP32's new Board project opens on its bench with
  its board alone on it; its board's Add Bench puts the half breadboard and its supply around the board there.

In detail:

- **Add Bench completes a bench that holds its board alone (#6539):** a new Board project's System moves onto
  `bench/bench.circ.json` when it opens (#6494), and Add Bench then refused it ("has a bench already"). It now completes
  that bench: its half breadboard and supply, the board's part below them, with its node's settings kept. Only the bench
  is written, never a System document over it (core/processor-shield.js `bareBench`, `addShield`). The MCP's
  `edit_system` `add_bench` does the same on a bench-only project. test/ui/processor-shield passes again.
