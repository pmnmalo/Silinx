In detail:

- **Change… a single device's board: its folder renamed with it again (#7917):** since format 5 (#7892) the board was read
  from the bench part already changed, so Design Properties saw no change: the folder kept its old name and the
  constraints were written there. The board and device of before are held in silinx.json until it sets the new ones. The
  MCP's tests read a project's board, device and PS as the project is read, from its bench part.
