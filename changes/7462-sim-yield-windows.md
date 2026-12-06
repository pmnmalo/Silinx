In detail:
- The MCP server's simulate lets another call's reads go through while it runs on Windows too (#7462): its yield, a timer's wait of 1 ms, waits on (up to 10 ms) while the file system has a request pending, where a read takes longer than the timer and another project's project_info went through one read a yield (not answered in 10 s).
