In short:

- **The Start tab follows the document in front:** with the Start tab selected, clicking another open document's tab
  brings that document's own tab forward (Design, Simulation or Implementation), as it does from those tabs.

In detail:

- **The document in front chooses the tab from the Start tab too (#8871):** `followPage` (`web/js/tasks.js`) switches
  from the Start page as from Design, Simulation and Implementation; the Files, Collaboration and Teaching tabs still
  stay, the documents with no tab of their own (I/O Pin Planning, the RTL schematics, the reports) still leave it as it is
  (#8085), and on a follower's page only a simulation switches it (#8545).
