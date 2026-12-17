In short:

- The main toolbar has Import Project and Export Project between Open Project and Close Project; Share Project is in the File menu.
- The Start page's Project Commands end with Close Project.
- The Simulation tab lists the test benches, each with its unit under test under it, as the simulator does.
- Bringing a document to the front brings its tab of the side panel forward: a test bench's Simulation, a drawing's or a design source's Design, the Design Summary's or iMPACT's Implementation.

In detail:

- **Navigation and the hierarchy (#8840):** the main toolbar's Import Project and Export Project buttons (new icons), its Share Project button removed (File ▸ Share Project… stays); the Start page's Close Project, last, off with no project; the single device's Simulation tab the list of its test benches, each with its instances, `uut : <module>` first (`core/sim-hierarchy.js` `simBenches`, in place of the design's hierarchy with each test bench under the module it tests, #8650), the MCP's `project_info` `simulationTree` now `{ benches: [{ name, uut, children }] }`; the document brought to the front choosing the side panel's Design, Simulation or Implementation tab (`web/js/tasks.js` `pageOfDoc`), only while one of them is in front, a simulation from any tab (#8545).
