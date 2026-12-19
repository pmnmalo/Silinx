In detail:

- **The service worker judged against its page's given address (#9027):** `registerServiceWorker` hands its worker's
  address to the Trusted Types policy with the page's location it was given, not the global one; in Node, where there
  is none, it refused its own worker since #7168's phase 4 (`test/pwa.test.js`). The pages are unchanged.
