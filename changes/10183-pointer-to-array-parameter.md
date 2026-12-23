In detail:

- **Silinx HLS: a pointer passed to a function whose parameter is written `int a[]` or `int a[8]` (#10183)** is taken, as with `int *a`: it was
  refused ("a pointer to one value").
