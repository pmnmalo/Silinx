In detail:

- **The test rig's capture test asks the board whose trigger never comes (#12036):** it asked another by its place in the list, which
  triggers, and passed only while the simulation was slower than the second it waited; the VHDL processes on plain numbers (#10578)
  made it faster. The board is found by its serial number, as the rig finds it, and waited for by what one that triggers takes there.
