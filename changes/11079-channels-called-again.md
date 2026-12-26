In short:

- **Silinx HLS: a function with an `hls::split`, an `hls::merge` or a task can be called again** with streams of its own, or of a struct.

In detail:

- **Tasks and channels across calls (#11079)**: in the C simulation a task kept the streams of its first call, so a second call failed ("the
  stream 's_out_0' is read while empty") when the channel, or the test bench's streams, were made again. A `hls_thread_local` stream of
  a struct lived across calls in its first member only.
