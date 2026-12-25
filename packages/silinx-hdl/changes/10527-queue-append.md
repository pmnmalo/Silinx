In detail:

- **SystemVerilog: a write just after a queue's last element, `q[$+1] = x`, appends it (#10527)**, as IEEE 1800-2017 7.10.1 says. It changed nothing, with no message. One
  further out still changes nothing, and a dynamic array does not grow.
