# Font licence

`plus-jakarta-sans-latin-ext.woff2` is Plus Jakarta Sans, the type of the
product's own screens (`../chrome.css`), the same file the tirumi website
self-hosts (`website/site/public/fonts/`, copied 2026-11-29).
It is a subset of the variable font (weights 400 to 800, Latin plus Latin
Extended-A, so č ć š ž đ) converted to WOFF2.

- Licence: SIL Open Font License, Version 1.1 (https://openfontlicense.org).
  The full text is at the end of `public/fonts/LICENSES.md`.
- Copyright: Copyright 2020 The Plus Jakarta Sans Project Authors
  (https://github.com/tokotype/PlusJakartaSans), as the file's own name
  table states (name ID 0, read 2026-11-29).
- Reserved Font Name: none in the file's copyright notice; the family's OFL.txt in
  google/fonts was not read for this copy.

It sits here, not in `public/fonts/`, so that only a build whose pack wears the
product chrome carries it: a pack with a `chrome.css` of its own gets
neither the rules nor the file.
