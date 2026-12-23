In short:

- **A real board in a simulated bench:** a device's Properties on the bench choose its real board in Simulate Bench: a real
  Arduino, on its USB serial port (Chrome and Edge), talks to an FPGA that is only simulated.

In detail:

- **Hardware in the loop in the interface (#9248):** In Simulate Bench (Simulated, Real board) in a device's Properties;
  the Web Serial port asked for on the click that runs the bench, opened when it is ready (`web/js/bench-real-ports.js`),
  its bytes passed to the run's worker (`core/bench-host.js`); the lag said when the run stops, a pause not counted. A
  project not trusted is refused before a port is asked for. An exercise's bench is graded with every device simulated. Tested with a simulated port, not on real hardware.
