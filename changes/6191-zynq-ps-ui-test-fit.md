In detail:

- **The zynq-ps UI test under load (#6191):** its #4687 and #4688 tests clicked a System node as soon as the System
  editor existed; the editor fits its nodes to its canvas a frame later, which moves them (b2's head from (685, 196) to
  (812, 388)), so under load the click landed on the empty canvas and the node's properties never came. The file's
  System tests now open the editor through `openSystem`, which waits for its nodes to stay put across two frames before
  clicking. The app is unchanged. Checked: the file ten times in a row under `SILINX_UI_THROTTLE=6`, both interfaces.
