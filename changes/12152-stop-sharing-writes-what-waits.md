In short:

- **A project shared live:** Stop Sharing first writes in the project folder what the editors had changed; on a slow computer the Console says when
  the folder is behind them, and closing the page then is asked first.

In detail:

- **What the editors changed and the folder has not yet (#12152):** Stop Sharing, a room that ends and the MCP's `share_project` write it
  before they end; it was dropped without a word. The owner's console says when the folder is more than 5 s behind and when it has
  everything, the browser asks before the page is closed meanwhile, and a change made while the server was not running is written once it is back, a drawing's too, a change of several files going on where it stopped. Stop
  Sharing waits for a slow server, and ends after 30 s with no answer at all, saying which files the folder may not have.
