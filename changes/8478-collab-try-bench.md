In short:

- **A shared project's follower follows the owner's Try it on the bench again:** its own Try it starts and stops with the
  owner's, with the owner's switches and buttons, run or pause and rate; a follower's own clicks stay its own.

In detail:

- **The bench's Try it followed live (#8478):** the `try` channel's `bench` kind (`core/collab-try.js`: running or paused,
  its rate, each board's switches and buttons and the bench's own parts' inputs as set, its boards' knobs' detents (#8496),
  its circuit's encoders' turns;
  untrusted, checked) sent by the owner's bench run (`web/js/circuit-try-bench.js` `shared`) and put on the follower's own
  (`follow`, `web/js/circuit-try.js`); the bench's drawing sent by its own key while it runs (`web/js/view-state.js`
  `liveKeyOf`), so that a follower opens it and starts nothing by its view, nor browses alone when its own run starts. A
  viewer's or an editor's click, pause or stop is its own and never reaches the owner's run. The MCP's `follow_project`
  gives the bench's run. Tests: `test/collab-try.test.js`, `test/mcp-collab.test.js`, `test/ui/collab-try.test.js` (moved
  onto the bench: a viewer and an editor; the Spartan-3E Starter Kit's knob).
