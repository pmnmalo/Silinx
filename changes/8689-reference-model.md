In short:

- **Reference models (MCP):** a test bench's expected values from a function in C or Python called once per vector
  (`expected: "model"`), with a latency in cycles; a seed that finds a bug kept as a directed test (`directed: true`).

In detail:

- **A test bench's reference model (#8689):** core/refmodel.js (`modelExpected`: a C function run by Silinx HLS's
  interpreter, its inputs by value and outputs by pointer or its value, or a Python one by MicroPython returning a dict;
  its state kept between the vectors; a latency; its errors with the vector). The MCP's `test_bench_wizard` takes
  `expected: "model"`, `model`, `model_function`, `latency`, and `directed` (a seed's vectors as a test bench of their
  own, `tb_<module>_seed<S>`). Written in docs/SPECIFICATION.md and the user guide (verifying.md).
