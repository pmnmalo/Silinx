In detail:

- **No family names in core/'s and server/'s conditions either (#6050, the audit #5902's guards):**
  test/family-conditions.test.js's ratchet scans core/ and server/ too (their 34 conditions of today in 14 files listed,
  the list only shrinking), and counts the regular expressions that name families (`/^(artix7|zynq)/`) in web/js, core/
  and server/.
