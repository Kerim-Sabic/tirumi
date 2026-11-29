# Four website directions

**Copy status, 29 November 2026.** The dish photographs of the old offline demo were removed from the product and this site, so the boards that showed them are not included in this copy: A, B services, C hero, D (both), F, H and I. Only B hero, C services and G hero remain, and none of them shows a dish photograph. Those three were made from earlier captures, which the site and the docs have since replaced with captures that show no dish photographs. The boards can be made again with `_src/render.sh` once the new dish photographs are in and the captures are taken again.

**Proposal for Kerim · 29 November 2026.** Each pair shows one desktop hero and the section that follows it. “Brand” holds the place of the eventual wordmark. Open the heroes first to judge how the site introduces the product, then use the services boards to see whether the direction can explain a working shift.

| Direction | Desktop hero | Services | Best fit |
|---|---|---|---|
| A · Window Table | Not included in this copy | Not included in this copy | An independent café whose owner wants guests to feel looked after |
| B · Night Pass | [Open hero](dir-B-hero.png) | Not included in this copy | A busy restaurant where the owner wants to see exactly where a ticket goes |
| C · Copper Counter | Not included in this copy | [Open services](dir-C-services.png) | A restaurant or boutique hotel that takes pride in the design of its space |
| D · Another Round | Not included in this copy | Not included in this copy | A terrace café or beach bar with groups ordering another round |

### A · Window Table

Warm paper `#F5F0E6`, olive-black ink `#282D24`, linen `#E7DAC9`, pale sage `#DFE4D7`. A large serif headline sits opposite a window-seat photograph. The guest phone crosses the paper edge. The next section reads like two captioned photographs in a restaurant journal. **Type:** [Instrument Serif](https://fonts.google.com/specimen/Instrument+Serif) and [DM Sans](https://fonts.google.com/specimen/DM+Sans).

The cup being set down gives an owner a familiar reason to care about ordering software. A guest can place an order while the waiter serves another table. Risk: the warm photograph can attract more attention than the phone. Keep the menu visible in the first viewport.

### B · Night Pass

Carbon `#121519`, graphite `#23282D`, porcelain `#F4F4EA`, heat-lamp red `#FF6352`. A wide condensed heading sits above a steel kitchen pass and a large kitchen display. A strip below traces the order from guest to waiter. The services section assigns a screen to each person who handles the ticket. **Type:** [Barlow Condensed](https://fonts.google.com/specimen/Barlow+Condensed) headlines and [DM Sans](https://fonts.google.com/specimen/DM+Sans) copy, with [IBM Plex Mono](https://fonts.google.com/specimen/IBM+Plex+Mono) for the ticket path.

The kitchen display answers a specific question a busy owner can ask during a demonstration: where does the guest’s order appear? Risk: a night kitchen can feel remote from a day café. Keep the guest and waiter screens together in the walkthrough.

### C · Copper Counter

Mineral plaster `#F1EADB`, bottle green `#153D37`, copper `#AD876A`, deep tile `#143D36`. An arched photograph frames copper, glazed tile and a guest phone. The services section reverses to green and puts the waiter’s phone beside the owner’s dashboard. **Type:** [Baskervville](https://fonts.google.com/specimen/Baskervville) and [Work Sans](https://fonts.google.com/specimen/Work+Sans).

Materials give the Sarajevo origin a tangible presence while leaving room for a hotel or café elsewhere in the region to see itself in the design. Risk: owners of casual venues may read it as a premium-only offer. Pair the craft imagery with practical menu and payment copy.

### D · Another Round

Butter `#FFF2B7`, cobalt `#183E97`, apricot `#FFD078`, mint `#D6EAD4`, pale blue `#D8E3FF`. Oversized lettering and a hand-printed café illustration share one rounded poster. Three coloured panels show the guest’s choices in sequence. **Type:** [Bricolage Grotesque](https://fonts.google.com/specimen/Bricolage+Grotesque) and [Atkinson Hyperlegible Next](https://fonts.google.com/specimen/Atkinson+Hyperlegible+Next).

The headline sounds like something a waiter actually hears. It gives an owner a quick way into the reordering use case. Risk: the illustrations could suggest a drinks-only app. The dish detail and checkout screenshots show the wider menu and payment flow.

### Image and screen provenance

The built-in ImageGen tool generated eight pieces of café photography or illustration for these proposals. The scenes are fictional. Typography and device frames were composed separately. The screen pixels come from the Casa Demo captures of 15 November 2026, resized proportionally; those captures showed dish photographs, so only the boards without one are kept. Figures and names inside the devices belong to that offline demo. The PNGs are static desktop concepts at 1920 × 1080. Responsive behaviour and theme switching are outside these previews.

| Board | Original product captures inside frames |
|---|---|
| A hero / services | Not included in this copy (both showed the guest menu or checkout with dish photographs) |
| B hero / services | `kitchen-01-board.png` / Not included in this copy (services showed the guest menu) |
| C hero / services | Not included in this copy (hero showed a dish detail) / `waiter-01-attention.png` and `admin-01-dashboard.png` |
| D hero / services | Not included in this copy |

The original screenshot index records the demo build and capture date of 15 November 2026 (consulted 29 November 2026; the captures are made with `node scripts/demo-screens.mjs`, see `docs/demo-mode.md` at the repository root).

Design references reviewed 29 November 2026: the venue storytelling at [Dishoom](https://www.dishoom.com/), the ordering and payment walkthrough at [sunday](https://sundayapp.com/), and the distinction between guest and staff products at [me&u](https://www.meandu.com/). The typefaces in the boards came from the linked Google Fonts families.

### Art prompts

The following art briefs were used with the built-in generator. All eight requested full-bleed images without text, numbers, logos, QR codes or devices. Product UI was added only from the captures listed above.

- **A hero.** Portrait-ish 4:5 editorial hospitality photograph, window seat in a contemporary Sarajevo neighbourhood cafe early morning. A close cropped server hand sets down a small ivory demitasse beside an open folded linen on a honey walnut table, chairs and street reflections receding in window. Frame the coffee and hand in upper middle-right, tactile timber largely empty towards lower left. Window sidelighting, film grain, amber shadows, quiet observational documentary style, no visible face.
- **A services.** Landscape 16:9 photographic contact-print style, kitchen pass of an independent Sarajevo bistro during lunch. Close-up of server's sleeve and hand picking up a plate of parsley-flecked dumplings from a cook across a counter. A fleeting gesture, softly lit steam, burnished metal, warm ivory stoneware. Graphic strip-friendly horizontal composition, photographic grain, no posed people.
- **B hero.** Widescreen 16:9 dark high-contrast studio photograph of a restaurant service pass at night, photographed extremely close. One stainless steel cloche is being lifted, bright knife-edge silver arcs against blue-black shadow, a single narrow practical vermilion heat lamp reflection. Graphic motion echo to the right on the steel. Rich black negative space, powerful deliberate geometry, sophisticated industrial art direction, no food styling clutter.
- **B services.** Widescreen 16:9 macro studio photograph. Horizontal stainless steel kitchen order rail with the corners of blank white ticket paper clipped along it. Recurring bold vertical edges, carbon black background, hard cold sidelight, a single red practical reflection, film still during a busy shift, no visible letters or marks. Punchy image suitable for a narrow crop.
- **C hero.** Portrait 4:5 architecture-and-design editorial photograph, contemporary Balkan cafe interior expressed through materials: a low round patinated hammered copper serving tray resting partly on a counter of large bottle-green square glazed tiles, a fine white espresso cup on the tray and walnut joinery beyond. Shot from a high angle, diagonal joinery, deeply green tile wall, dramatic side light, subtle imperfections, thoughtful modern craft and a lived-in place. No tourist bazaar, no ornament.
- **C services.** Landscape 16:9 architectural material study of a contemporary Balkan café counter under construction. A single stack of handmade forest-green square glazed tiles in side view, sheet of thin patinated copper folded around a wooden counter edge, walnut grain, dusty mineral plaster. Long low horizontal alignment, hard afternoon shadows, premium still life. No symbols, no cultural motifs.
- **D hero.** Square aspect, original cheerful cut-paper print illustration on solid pale butter #ffefad, sophisticated flat gouache and imperfect screen-printed texture. One huge outlined moka pot in dark cobalt, clementine orange slices, a cherry-red saucer, blue striped outdoor cafe tabletop. Broad gestural shapes. Crop edges boldly, graphic two dimensional, asymmetrical, adult Mediterranean sidewalk cafe zine. Leave corners airy. No people.
- **D services.** Landscape 16:9 original cut-paper screenprint illustration, graphic abstract overhead view of a waiter carrying 2 cobalt demitasses and an orange soda with a lemon wheel on a tomato-red round tray, arm entering at edge. A few offset ink strokes, tabletop is pale butter yellow #ffefad. Fewer than 6 large expressive shapes, adult seaside café print style, bold dark-blue outline.


# Five more directions (E–I)

**Proposal for Kerim · 29 November 2026.** Five desktop heroes in the same frame as A–D: 1920 × 1080, placeholder wordmark “Brand”, real Casa Demo screens in the devices. No copy says guests pay on their phone: the heroes say order, call the waiter and ask for the bill.

| Direction | Desktop hero | Best fit |
|---|---|---|
| E · More Table | *Waiting on the guest photograph.* Layout ready in [`_src/E.html`](_src/E.html) | A busy, young café or bar where groups order together |
| F · Adriatic Terrace | Not included in this copy | Coast venues in Croatia and Montenegro, season terraces |
| G · Quiet System | [Open hero](dir-G-hero.png) | Owners who want to see the whole operation before the vibe |
| H · Soft Objects | Not included in this copy | A modern startup tone for cafés, brunch places and chains |
| I · Service, Uninterrupted | Not included in this copy | Upscale restaurants and hotel restaurants |

### E · More Table (me&u-inspired)

Aubergine `#2A1636`, mango `#FFB547`, cream `#FFF4E4`, rose `#E9A9C4`, sky `#A9D8FF`. A full-height aubergine colour block carries a huge lowercase headline. Opposite it is a large rounded photograph of friends at a table, with rounded “call the waiter”, “another round?” and “ask for the bill” stickers. A tilted phone shows the real “order sent” screen. **Type:** [Rethink Sans](https://fonts.google.com/specimen/Rethink+Sans) 800 for headlines, 500 for copy. The wordmark is set lowercase here on purpose.

It takes the energy Kerim likes in me&u (lowercase, warm, people first, playful) but not its logo, colours or layout. Risks: it depends entirely on the photograph feeling candid, not stock-posed. The playful voice may feel too young for hotels.

**Status:** the photograph is not made yet. No image generator was available on 29 November. Art brief for `_src/E_photo.png` (square, 1:1, at least 1800 px): *Candid documentary photograph, four friends in their late twenties at a small round café table in a Sarajevo side street at golden hour, mid-laugh, one leaning in to show the others something on a phone, half-finished coffees, a plate of shared food, warm natural light, slight motion, real skin texture, everyday clothes. Shot on 35 mm at eye level, shallow depth of field. No posed smiles at camera, no logos, no readable text, no QR codes. The phone screen faces away from the camera.* Then render with `sh _src/render.sh E`.

### F · Adriatic Terrace

Sea `#1C5C9E`, deep harbour `#0E3B66`, white `#FFFFFF`, limestone `#E8DFD0`, sun yellow `#FFD25E`. A full-bleed photograph of a white café table under pergola shade with the open sea and a horizon behind it. The white serif headline sits over the water and the phone floats at the right. The language chips show only the three languages the demo menu has: English, Bosnian and Arabic. **Type:** [Fraunces](https://fonts.google.com/specimen/Fraunces) (light, with medium italic) and [Figtree](https://fonts.google.com/specimen/Figtree).

Coast owners recognise their own terrace in high season, and the stripes of sun and shade say “summer” without a cliché. Risks: it speaks only to the coast, so inland venues need another hero or a second image. The render reads a little clean and digital next to real photography, so replace it with a generated or shot terrace photograph if F is chosen.

### G · Quiet System

Paper white `#FBFBF9`, ink `#101318`, slate `#5B616B`, mist `#ECECE8`, ticket green `#2F6B4F`. A centred headline sits above the real owner dashboard in a browser frame, running past the fold. The guest’s “Your Tab” phone overlaps it. There is no photography and no gradient, only hairlines and space. **Type:** [Geist](https://fonts.google.com/specimen/Geist) and [Geist Mono](https://fonts.google.com/specimen/Geist+Mono).

The product does the persuading: an owner sees revenue, bill requests and waiter calls in the first viewport. Risks: it can feel like any software company and has no hospitality warmth. The second section should bring in food and people.

### H · Soft Objects

Oat `#EDE2D6`, ink navy `#1F2A3B`, tomato `#F2643D`, butter `#FFD36E`, mint `#BFE3CF`. A clean 3D tabletop scene: a tomato QR table tent saying “scan to order”, a floating phone with the real menu, a butter-yellow cup on a mint saucer, a curling receipt and a few soft spheres. A pill-shaped glass nav bar sits on top. **Type:** [Plus Jakarta Sans](https://fonts.google.com/specimen/Plus+Jakarta+Sans) 800/500.

It is friendly and modern, and it shows the physical table tent next to the phone, which explains QR ordering at a glance. Risks: soft 3D is common among startups right now, and the objects need a consistent art style across the whole site.

### I · Service, Uninterrupted

Black `#0A0A0A`, ivory `#EEEAE3`, ash `#B9B3AA`, claret `#8E2433` as the only accent. A large monochrome photograph of a wine glass, a tumbler and a plate under hard venetian-blind light. Big Bodoni headline with an italic second line, small spaced capitals and a claret button. The menu screen is the only full colour on the page. **Type:** [Bodoni Moda](https://fonts.google.com/specimen/Bodoni+Moda) and [Hanken Grotesk](https://fonts.google.com/specimen/Hanken+Grotesk).

It speaks to hotel F&B managers and fine-dining owners who fear that QR ordering cheapens service. The message is that it removes interruptions instead. Risks: owners of casual cafés may feel it isn’t for them, and the dark theme makes long sections heavy.

### How E–I were made

All imagery is generated, and the scenes and objects are fictional. F, H and I are 3D renders made in Blender 5.2 (Cycles) on 29 November 2026; I was graded to black and white with added grain. G uses no imagery. E’s photograph is still to be generated (see above). Device screens are the original captures, scaled, not redrawn. In H, the menu screen was perspective-warped onto the rendered phone so the pixels stay faithful. The QR code on the H table tent is decorative and does not scan. Page sources are in [`_src/`](_src/): `sh _src/render.sh <letter>` re-renders a hero with headless Edge. The pages load the demo captures from `demo-pitch/screens/` at the repository root, made with `node scripts/demo-screens.mjs --out demo-pitch/screens` (see `docs/demo-mode.md`). The raw Blender renders for F and H (`F_render.png`, `H_render.png`, each over 2 MB) are not in this repository: the finished heroes `dir-F-hero.png` and `dir-H-hero.png` and the composite `_src/H_comp.png` are kept, but re-rendering F or re-running `scripts/hero/align.py` needs those renders made again in Blender.

| Hero | Original product captures inside frames |
|---|---|
| E | `guest-10-order-sent.png` |
| F | Not included in this copy |
| G | `admin-01-dashboard.png`, `guest-11-order-tracking.png` |
| H | Not included in this copy |
| I | Not included in this copy |
