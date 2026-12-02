In detail:

- **The GitHub sign-in relay needs its client ID (#6925):** relay/github-device-flow/worker.js forwards the device flow
  only for the OAuth App its `CLIENT_ID` names, and with no `CLIENT_ID` it forwards nothing and answers 503
  (`relay_not_configured`, said in the page's sign-in message). A body over 4 KB is refused by its `Content-Length`
  before it is read, and its reading stops at that limit whatever the header says. The relay's README says how to set
  `CLIENT_ID`.
