In detail:

- **The UI tests after a device's Try it (#7820):** row-processes (#6423) counts a device's Try it's models (an FPGA's,
  its Processes row's children, #7785) as reached by the row's Try it, their choice its view's Model selector (#7785's
  decision 5; the Emulate task's models meanwhile); system-program (#5489) and system-implement (#5446) expect them
  between Try it and Simulate Node.
