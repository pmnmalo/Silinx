In detail:

- **Merge Contribution compares a drawing's generated HDL file by its body (#6083):** a file that only gained its
  silinx-sync line (the drawings' check stamps a file made before it, #5872) is no change, not "Made again from its
  drawing"; #4206's UI test lists the traffic example's HDL file made again, the state diagram changed on both sides, and
  #2951's compares the table's HDL file's body, its silinx-sync line aside.
