In short:

- **Opening a project with many drawings is quicker:** the drawings' check reads the project once, not four times for each
  drawing. The browser edition with a workspace folder gains the most.

In detail:

- **The drawings' check reads the project once (#7571):** core/drawing-sync.js checkDrawings, run as a project opens,
  as its folder changes, before a flow and by the MCP's flows, read the project and its file tree four times for each
  drawing (linkOf, nodeOfDrawing, toVhdl2008). On the local server each read was a `GET /api/projects/:p`. In the
  browser edition each read walked the whole project again and ran its open-time migration. A project with 16 drawings
  read itself 66 times per open; now 4. Within one check, the project, its file tree and its sources are read once,
  and read again after anything the check writes. Each read gets a copy of its own. The results are the same. Test:
  drawing-check-store (the reads of a check counted, one, and again after a write).
