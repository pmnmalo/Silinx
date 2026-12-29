In detail:

- **The one's complement radix stays when ISim saves the wave configuration (#11557):** ISim drops an XML comment, where the
  development build kept that radix, and keeps a property it does not know: it is now `SilinxRadix`. A file with the comment
  is still read.
