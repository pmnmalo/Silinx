In detail:
- The MCP server's test of a simulation's yield waiting on for another call's reads (#7462) set the yield's longest wait itself, past any read's time: on a loaded Linux runner its 64 MB reads took longer than the server's 10 ms and every yield saw one read (#7596).
