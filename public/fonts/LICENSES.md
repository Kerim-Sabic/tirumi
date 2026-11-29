# Font licences

The webfonts in this folder are open fonts, all under the SIL Open Font
License, Version 1.1 (full text at the end of this file). They are built by
`scripts/build-fonts.py`, which downloads each full variable font from the
google/fonts repository on GitHub, keeps the Latin range plus the Bosnian
diacritics and common punctuation (never Google's split latin / latin-ext
files), keeps the weight axis, and writes WOFF2.

Every file here is therefore a subset converted to WOFF2. The OFL allows
modified versions (OFL-FAQ 2.6) as long as they stay under the same licence,
carry the copyright notice below and use no Reserved Font Name as their primary
name without the copyright holder's written permission (OFL section 3). Each
section says whether the family declares a Reserved Font Name.

The copyright lines are copied from each family's OFL.txt in google/fonts.
The font files keep their own copyright string (name ID 0) inside; the licence
text and URL (name IDs 13 and 14) are dropped by the subsetter, which is why
the full licence text is repeated at the end of this file.

## Inter

- Use: body font (the app default).
- Licence: SIL Open Font License, Version 1.1.
- Copyright: Copyright 2020 The Inter Project Authors (https://github.com/rsms/inter)
- Reserved Font Name: None declared in OFL.txt.
- Licence file read: https://github.com/google/fonts/blob/main/ofl/inter/OFL.txt
- `inter.woff2` from https://github.com/google/fonts/blob/main/ofl/inter/Inter%5Bopsz,wght%5D.ttf (optical size pinned at 16, weight kept 400-700).
- Subset and converted to WOFF2. Fetched when the font was first built; the google/fonts revision was not recorded.

## Lora

- Use: heading font (the app default).
- Licence: SIL Open Font License, Version 1.1.
- Copyright: Copyright 2011 The Lora Project Authors (https://github.com/cyrealtype/Lora-Cyrillic), with Reserved Font Name "Lora".
- Reserved Font Name: Declares the Reserved Font Name "Lora". The file keeps the name Lora. A subset counts as a modified version, which may use a Reserved Font Name only with the copyright holder's written permission (OFL section 3, OFL-FAQ 2.6). Open item for the site owner.
- Licence file read: https://github.com/google/fonts/blob/main/ofl/lora/OFL.txt
- `lora.woff2` from https://github.com/google/fonts/blob/main/ofl/lora/Lora%5Bwght%5D.ttf (weight kept 400-700).
- Subset and converted to WOFF2. Fetched when the font was first built; the google/fonts revision was not recorded.

## Cormorant Garamond

- Use: heading font a restaurant theme can choose.
- Licence: SIL Open Font License, Version 1.1.
- Copyright: Copyright 2015 the Cormorant Project Authors (github.com/CatharsisFonts/Cormorant)
- Reserved Font Name: None declared in OFL.txt.
- Licence file read: https://github.com/google/fonts/blob/main/ofl/cormorantgaramond/OFL.txt
- `cormorant.woff2` from https://github.com/google/fonts/blob/main/ofl/cormorantgaramond/CormorantGaramond%5Bwght%5D.ttf (weight kept 300-700).
- `cormorant-italic.woff2` from https://github.com/google/fonts/blob/main/ofl/cormorantgaramond/CormorantGaramond-Italic%5Bwght%5D.ttf (weight kept 300-600).
- Subset and converted to WOFF2. Fetched when the font was first built; the google/fonts revision was not recorded.

## Playfair Display

- Use: heading font a restaurant theme can choose.
- Licence: SIL Open Font License, Version 1.1.
- Copyright: Copyright 2017 The Playfair Display Project Authors (https://github.com/clauseggers/Playfair-Display), with Reserved Font Name "Playfair Display"
- Reserved Font Name: Declares the Reserved Font Name "Playfair Display". The file keeps the name Playfair Display. A subset counts as a modified version, which may use a Reserved Font Name only with the copyright holder's written permission (OFL section 3, OFL-FAQ 2.6). Open item for the site owner.
- Licence file read: https://github.com/google/fonts/blob/main/ofl/playfairdisplay/OFL.txt
- `playfair.woff2` from https://github.com/google/fonts/blob/main/ofl/playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf (weight kept 400-800).
- Subset and converted to WOFF2. Fetched 2026-11-19; the latest change to the family folder then was google/fonts commit f4f3b47 (2026-11-18).

## Fraunces

- Use: heading font a restaurant theme can choose.
- Licence: SIL Open Font License, Version 1.1.
- Copyright: Copyright 2018 The Fraunces Project Authors (https://github.com/undercasetype/Fraunces)
- Reserved Font Name: None declared in OFL.txt.
- Licence file read: https://github.com/google/fonts/blob/main/ofl/fraunces/OFL.txt
- `fraunces.woff2` from https://github.com/google/fonts/blob/main/ofl/fraunces/Fraunces%5BSOFT,WONK,opsz,wght%5D.ttf (optical size pinned at 72, SOFT at 50, WONK at 0, weight kept 400-700).
- Subset and converted to WOFF2. Fetched 2026-11-19; the latest change to the family folder then was google/fonts commit 4024282 (2026-02-27).

## Outfit

- Use: heading font a restaurant theme can choose.
- Licence: SIL Open Font License, Version 1.1.
- Copyright: Copyright 2021 The Outfit Project Authors (https://github.com/Outfitio/Outfit-Fonts)
- Reserved Font Name: None declared in OFL.txt.
- Licence file read: https://github.com/google/fonts/blob/main/ofl/outfit/OFL.txt
- `outfit.woff2` from https://github.com/google/fonts/blob/main/ofl/outfit/Outfit%5Bwght%5D.ttf (weight kept 400-700).
- Subset and converted to WOFF2. Fetched 2026-11-19; the latest change to the family folder then was google/fonts commit 8b0a1d0 (2026-03-12).

## Licence text

The same text applies to every family above. It is copied from the OFL.txt of
Lora; the other five OFL.txt files carry the identical text.

```
-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded, 
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```
