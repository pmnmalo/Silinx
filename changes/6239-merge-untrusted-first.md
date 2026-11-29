In detail:

- **Merge Contribution: the project untrusted before the merge's first write (#6239):** a merge that takes any of the
  contribution's files marks the project untrusted (`madeBy: "merge"`) before it writes, no longer after: a merge that
  stops halfway (a file that cannot be written) leaves the files it wrote in an untrusted project, where Xilinx ISE and
  programming wait for Trust Project.
