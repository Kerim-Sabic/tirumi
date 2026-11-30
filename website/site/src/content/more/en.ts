import type { MoreCopy } from '../types';

/**
 * English copy for venue types, comparisons and the guides hub.
 * Competitor facts: their own pages, read 2026-11-29, linked in each page's sources.
 * Copy rules: no fiscal-receipt or pay-by-phone claims for tirumi, never "first"/"only",
 * no invented numbers, customers, quotes or ratings; say where a competitor wins.
 */
const READ = '2026-11-29';

export const en: MoreCopy = {
  ui: {
    groups: { venues: 'For your venue', compare: 'Comparisons', guides: 'Guides' },
    navMainLabel: 'Main',
    aboutCard: { ti: 'you, the guest', mi: 'we, the venue', builtIn: 'Built in', menuLanguages: 'Menu languages', talkTo: 'Talk to' },
    months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    dateFormat: '{d} {month} {y}',
    guide: {
      by: 'By',
      published: 'Published',
      reviewed: 'Last reviewed',
      summary: 'In short',
      contents: 'On this page',
      sources: 'Sources',
      read: 'read {date}',
      notLegalAdvice: 'Not legal advice. This guide explains public law texts in plain words; check your case with a tax adviser or lawyer.',
      pendingReview: 'Waiting for a lawyer’s review before it is listed in search engines.',
      inLanguage: 'In {lang}',
    },
    compare: {
      criterion: 'What we compared',
      checked: 'Facts about other products as published on their own websites, read on {date}.',
      sources: 'Sources',
      all: 'All comparisons',
      open: 'Read the comparison',
    },
    venue: { services: 'The parts you will use most' },
  },

  venues: {
    'venue-cafe': {
      meta: {
        title: 'QR ordering for cafés and bars',
        description:
          'How a café or bar runs on tirumi: guests order drinks from the table, the bar screen shows each round, waiters see who is calling. Set-up in plain words.',
      },
      name: 'Cafés and bars',
      cardLine: 'Rounds of drinks, a busy terrace, one bar.',
      eyebrow: 'For cafés and bars',
      h1: 'A café where the next round finds the bar by itself',
      lede: 'In a café most orders are short and repeat: two coffees, a juice, another round. tirumi lets the table send them, puts them on the bar screen, and tells the waiter which table wants the bill.',
      shot: {
        screen: 'kitchen-03-bar',
        alt: 'The bar screen: open drink orders per table, with waiting time and the items to make.',
        caption: 'The bar station sees only drinks.',
      },
      night: {
        h2: 'A Friday evening on the terrace',
        intro: 'What changes is who walks where. Guests still get a waiter; the waiter stops carrying orders back and forth.',
        steps: [
          { when: 'Guests sit down', title: 'They scan the code on the table', text: 'The menu opens in the phone’s browser, no app and no account, in Bosnian, English or Arabic. They type their name and the table is known from the code.' },
          { when: 'First round', title: 'The order goes straight to the bar', text: 'Coffee, juice and beer appear on the bar screen with the table number and the waiting time. Food items, if you have any, go to the kitchen station instead.' },
          { when: 'Bar is done', title: 'The waiter is told what to carry', text: 'When the bar marks the order ready, the waiter’s phone shows which table it is for. Nobody shouts across the room.' },
          { when: 'Another round', title: 'The table orders again from the same page', text: 'The running total stays in view. Guests who prefer to tell the waiter still can; the waiter enters nothing twice.' },
          { when: 'Time to go', title: 'One tap asks for the bill', text: 'The waiter sees the request and the amount, brings the bill and the card terminal or takes cash, and marks how the table paid. The receipt comes from your own fiscal device, as today.' },
        ],
      },
      setup: {
        h2: 'What a café needs',
        intro: 'Most cafés start with what they already have: phones, one tablet and the till they use today.',
        items: [
          { title: 'A QR code on every table', text: 'Printed from the admin, one per table, so the order arrives with the right table number. A single code at the door also works; then guests type the table number.' },
          { title: 'A tablet at the bar', text: 'Any tablet with a browser runs the bar screen. A network ticket printer is optional if your bar prefers paper.' },
          { title: 'Waiters’ own phones', text: 'The waiter screen opens in the phone’s browser and can be added to the home screen. Each waiter signs in with their own login.' },
          { title: 'Your till stays', text: 'Every sale still goes through your till and fiscal device. tirumi does not connect to the till today, so the waiter rings up what the table ordered.' },
          { title: 'Menu and prices', text: 'Drinks, prices and sold-out items are edited in the admin in one place and change on every table at once.' },
          { title: 'Sections for the terrace', text: 'Group tables into inside and terrace and assign waiters per shift, so calls reach the right person.' },
        ],
        note: 'Prices for tirumi are agreed after a demo; there is no public price list yet.',
      },
      fits: {
        h2: 'Why it fits a café',
        points: [
          { title: 'Short orders, many of them', text: 'Repeat rounds are where waiters lose time walking. Letting the table send the second round saves those trips.' },
          { title: 'A terrace you cannot see from the bar', text: 'The floor monitor shows every table: free, seated, calling, wants the bill. The waiter acts on a list, not on waving hands.' },
          { title: 'Tourists who do not read Bosnian', text: 'The same menu in English and Arabic helps visitors order without asking what each drink is.' },
        ],
      },
      limitsTitle: 'Good to know',
      limits: [
        'tirumi is not a till and does not issue fiscal receipts; your certified fiscal device does.',
        'Guests do not pay on their phone today; they pay at the table in cash or on your card terminal.',
        'Drink options and extras (oat milk, a double shot), take-away with a pickup time and stock by recipe are new: built and in the demo, not yet in daily use at a venue.',
        'Guest menu languages are Bosnian, English and Arabic. Staff screens are in English.',
      ],
      services: ['ordering', 'pickup', 'kitchen', 'waiter', 'digital-menu', 'languages', 'stock', 'analytics', 'onboarding'],
      faqTitle: 'Questions from café owners',
      faq: [
        { q: 'Do guests need to download an app to order in a café?', a: 'No. Guests scan the QR code on the table and the menu opens in the phone’s browser. They only type their name.' },
        { q: 'Can a café use tirumi with only a phone and a tablet?', a: 'Yes. Waiters use their phones and the bar uses any tablet with a browser. A network ticket printer is optional.' },
        { q: 'Does tirumi replace the café’s till?', a: 'No. tirumi takes orders and shows them to the bar and waiters; every sale still goes through your till and certified fiscal device.' },
        { q: 'Can guests still order from the waiter?', a: 'Yes. Ordering from the phone is an extra way to order, not the only one, and orders taken by a waiter land on the same screens.' },
      ],
      cta: { h2: 'See your café’s next Friday in the demo', text: 'We show you the guest menu, the bar screen and the waiter’s phone with your own table plan.' },
    },

    'venue-restaurant': {
      meta: {
        title: 'Table ordering and kitchen screens for restaurants',
        description:
          'How a restaurant runs on tirumi: courses and notes reach the right station, waiters see what is ready, owners see which dishes earn. Set-up and limits.',
      },
      name: 'Restaurants',
      cardLine: 'Kitchen and bar stations, courses, a full floor.',
      eyebrow: 'For restaurants',
      h1: 'A restaurant where the kitchen hears every table at once',
      lede: 'In a restaurant the hard part is timing: food and drinks from one table go to different stations, and the waiter has to know when the plates are up. tirumi splits each order by station and keeps everyone on the same page.',
      shot: {
        screen: 'kitchen-01-board',
        alt: 'The kitchen screen: tickets per table with items, notes, allergens and how long each ticket has waited.',
        caption: 'Kitchen tickets with waiting time and notes.',
      },
      night: {
        h2: 'A full Saturday dinner',
        intro: 'The kitchen works from the screen, the bar from its own, and the waiter carries rather than relays.',
        steps: [
          { when: '19:30', title: 'A table of six orders', text: 'Guests order from their phones or tell the waiter. Mains go to the kitchen, drinks to the bar, a combo splits into both parts.' },
          { when: '19:31', title: 'The kitchen sees one ticket', text: 'With the table, the waiting time, notes such as “no onions” and the allergens on the dish. The “all day” count shows how many of each dish are waiting.' },
          { when: '19:48', title: 'Plates are marked ready', text: 'Cooks mark items as they finish; a mis-tap can be undone for a short time. The waiter’s phone says which table to carry to.' },
          { when: '20:30', title: 'Dessert and coffee', text: 'After the mains are served, the menu can suggest one dessert or coffee to finish with. The guest can dismiss it.' },
          { when: '21:15', title: 'The bill', text: 'The guest asks for the bill from the phone. The waiter records cash or card terminal; the fiscal receipt comes from your own till, as today.' },
          { when: 'After close', title: 'The owner reads the night', text: 'Sales by payment method, what is still open, how long tickets waited, and which dishes were looked at but not ordered.' },
        ],
      },
      setup: {
        h2: 'What a restaurant needs',
        intro: 'A screen per station and the phones your staff already carry.',
        items: [
          { title: 'A screen in the kitchen', text: 'A tablet or a monitor with a browser. Each station (kitchen, bar, grill if you like) sees only its own items.' },
          { title: 'Network ticket printers, if you want paper', text: 'Epson and Star network printers print each new order at the right station and are built to print each ticket once. The venue buys them; they cost about 500 to 700 KM each (shop prices, October 2026; VAT status not stated by the shops).' },
          { title: 'Phones for waiters, a monitor for the floor', text: 'Waiters get table alerts on their phones; a floor monitor shows every table’s state at a glance.' },
          { title: 'Your till and fiscal device', text: 'They stay. tirumi does not connect to the till today, so orders are rung up by staff as before.' },
          { title: 'Menu with allergens and prep time', text: 'Each dish shows the allergens, dietary tags, portion and preparation time you enter for it, in Bosnian, English and Arabic. Staff still check allergies with the guest.' },
          { title: 'Food cost per dish', text: 'Enter what a dish costs you and menu engineering shows which dishes earn and which only sell.' },
        ],
        note: 'Prices for tirumi are agreed after a demo; there is no public price list yet.',
      },
      fits: {
        h2: 'Why it fits a restaurant',
        points: [
          { title: 'Stations that do not talk', text: 'Kitchen and bar each see only their part of an order, and a combo is split for them.' },
          { title: 'Timing you can see', text: 'Waiting time on every ticket and the “all day” count show where the kitchen is falling behind before guests ask.' },
          { title: 'Dishes judged by numbers', text: 'Menu intelligence lists dishes that are viewed but not ordered, pairings to suggest and items that sold out, in KM per week.' },
        ],
      },
      limitsTitle: 'Good to know',
      limits: [
        'tirumi is not a till and does not issue fiscal receipts; your certified fiscal device does.',
        'Dish options and extras (for example “medium” or extra cheese), stock and recipes, print safety and take-away are new: built and in the demo, not yet in daily use at a venue.',
        'No delivery.',
        'Guests do not pay on their phone today; online card payment is not switched on.',
      ],
      services: ['kitchen', 'print-safety', 'ordering', 'waiter', 'stock', 'pickup', 'analytics', 'reservations', 'languages'],
      faqTitle: 'Questions from restaurant owners',
      faq: [
        { q: 'Can kitchen and bar see different parts of the same order?', a: 'Yes. Each item belongs to a station, so the kitchen sees the food and the bar sees the drinks from the same table.' },
        { q: 'Does a restaurant need a printer to use tirumi?', a: 'No. A tablet or monitor with a browser is enough; network ticket printers are optional for stations that prefer paper.' },
        { q: 'Can tirumi send orders to our till?', a: 'Not today. There is no till (POS) connection yet, so staff ring up orders on the till as before.' },
        { q: 'How does tirumi help decide what stays on the menu?', a: 'It shows, per week, which dishes are viewed but not ordered, which sold out and, once you enter food cost, which ones earn.' },
      ],
      cta: { h2: 'See your kitchen screen with your own menu', text: 'Bring your menu to the demo and we show how a busy night looks on the kitchen screen and the waiter’s phone.' },
    },

    'venue-hotel': {
      meta: {
        title: 'QR menus and ordering for hotels and the coast',
        description:
          'For hotel restaurants, bars and seaside venues with foreign guests: a menu in English and Arabic, orders from the table, reservations. What it does today.',
      },
      name: 'Hotels and tourist places',
      cardLine: 'Foreign guests, a lobby bar, a long season.',
      eyebrow: 'For hotels and the coast',
      h1: 'Menus your foreign guests can read, orders your staff can follow',
      lede: 'Hotel restaurants, lobby bars and venues by the sea serve guests who do not read the local language and staff who change with the season. tirumi gives every table a menu in the guest’s language and gives new staff screens that are quick to learn.',
      shot: {
        screen: 'floor-02-all-tables',
        alt: 'The floor monitor: every table with its state, such as free, seated, food ready, calling or wants the bill.',
        caption: 'Every table at a glance, for staff who are new each season.',
      },
      night: {
        h2: 'A summer evening with a full terrace',
        intro: 'Many guests, many languages, staff who started this month.',
        steps: [
          { when: 'Guests arrive', title: 'A menu in their language', text: 'The phone shows the menu in English or Arabic (right to left), with allergens and photos where you add them. Local guests read it in Bosnian.' },
          { when: 'Ordering', title: 'Fewer language questions at the table', text: 'Guests order from the phone and add a note. Dish names reach the kitchen and bar in your staff’s language; a guest’s note arrives as written.' },
          { when: 'Busy hour', title: 'New staff follow the screen', text: 'The floor monitor and the waiter’s phone show which table wants what. A waiter in their first week works from the list.' },
          { when: 'Tomorrow', title: 'A table for tomorrow night', text: 'Guests request a table online; a person confirms or proposes another time, and the guest gets the answer on a private page.' },
          { when: 'End of season', title: 'What sold and when', text: 'Reports by daypart and day show which hours and dishes carried the season.' },
        ],
      },
      setup: {
        h2: 'What a hotel venue or seaside place needs',
        intro: 'The same pieces as a restaurant, plus the parts that matter to visitors.',
        items: [
          { title: 'The menu in English and Arabic', text: 'Machine translation fills in the other languages from the text you write, and a field a person has edited is not overwritten.' },
          { title: 'A TV menu board', text: 'A portrait or landscape TV at the entrance or lobby rotates the menu with prices and a QR code.' },
          { title: 'Reservations with rules', text: 'Set first and last time, largest group and notice; requests wait for a person to answer.' },
          { title: 'A website that search engines and assistants can read', text: 'Every dish and the booking page get their own page in three languages, with data search engines understand.' },
          { title: 'Several outlets, one login', text: 'A restaurant and a bar can run side by side; each team sees only its own, the owner sees both.' },
          { title: 'Your till and fiscal device', text: 'They stay. tirumi does not issue receipts and does not connect to the till today.' },
        ],
        note: 'Croatian venues: receipts there are fiscalized by your own cash register with your own digital certificate; tirumi does not change that. Prices for tirumi are agreed after a demo.',
      },
      fits: {
        h2: 'Why it fits hotels and tourist places',
        points: [
          { title: 'Language on the guest’s side', text: 'The guest reads the menu in English or Arabic; staff do not have to translate each dish at the table.' },
          { title: 'Seasonal staff', text: 'Screens that show what to do next help staff who are new to the venue.' },
          { title: 'Bookings that wait for a person', text: 'A request is a request until someone answers, so the venue keeps control of a full terrace.' },
        ],
      },
      limitsTitle: 'Good to know',
      limits: [
        'Guest menu languages are Bosnian, English and Arabic; German, Croatian or Italian menus are not available yet.',
        'There is no link to hotel systems: orders cannot be charged to a room.',
        'Guests do not pay on their phone today; they pay at the table in cash or on your card terminal.',
        'tirumi does not issue fiscal receipts in any country; your till does.',
      ],
      services: ['languages', 'digital-menu', 'reservations', 'website', 'ordering', 'waiter'],
      faqTitle: 'Questions from hotels and seaside venues',
      faq: [
        { q: 'Which menu languages does tirumi offer for tourists?', a: 'Bosnian, English and Arabic (shown right to left). Other languages are not available yet.' },
        { q: 'Can hotel guests charge an order to their room?', a: 'No. tirumi has no connection to hotel systems, so orders are paid at the table in cash or by card terminal.' },
        { q: 'Can a hotel run its restaurant and bar in one account?', a: 'Yes. Several venues run side by side under one owner login, and each team sees only its own venue.' },
        { q: 'Does tirumi fiscalize receipts in Croatia?', a: 'No. In Croatia receipts are fiscalized by the venue’s own cash register with its own digital certificate; tirumi takes orders beside it.' },
      ],
      cta: { h2: 'Show us your season', text: 'We show the menu in English and Arabic, the floor monitor and reservations with your own tables.' },
    },
  },

  compareHub: {
    meta: {
      title: 'Compare QR ordering and restaurant systems in the Balkans',
      description:
        'tirumi side by side with QODY, doXmenu, Taplito and Remaris: what each does, prices they publish and where each one is stronger. Facts linked and dated.',
    },
    name: 'Compare',
    eyebrow: 'Comparisons',
    h1: 'QR menus, table ordering and tills, side by side',
    lede: 'Owners often compare products that do different jobs: a menu on the phone, ordering from the table, or a till that prints the fiscal receipt. This table shows what each one says it does, from its own website, and where it is stronger than tirumi.',
    checked: READ,
    table: {
      caption: 'What each product says it does (from its own website)',
      cols: ['Product', 'What it is', 'Guest orders from the phone', 'Guest pays on the phone', 'Kitchen or bar screen', 'Public price'],
      rows: [
        { name: 'tirumi', cells: ['QR ordering, kitchen and bar screens, waiter app, analytics, reservations (Sarajevo)', 'Yes', 'No (not switched on)', 'Yes', 'No, after a demo'] },
        { name: 'QODY', route: 'vs-qody', cells: ['Ordering and payment platform for venues (SnowIT, Sarajevo)', 'Yes', 'Yes, card and mobile wallets, per its site', 'Yes, on the Pro plan', 'No: commission of 0.3% to 0.7% per its Terms (its home page says from 0.5%), plus a monthly fee by agreement'] },
        { name: 'doXmenu', route: 'vs-doxmenu', cells: ['QR menu in 24 languages, in 10 countries', 'Yes, once the venue switches it on', 'Not on the pages read', 'Not named', 'Yes: EUR 12.99 to 14.99 a month'] },
        { name: 'Taplito', route: 'vs-taplito', cells: ['QR order and pay for Croatia', 'Yes', 'Yes, per its site', 'Not named', 'Yes: EUR 100 + VAT a month'] },
        { name: 'Remaris (Monri)', route: 'vs-remaris', cells: ['Hospitality till with fiscal receipts, handhelds, kitchen screen', 'Through partner apps', 'Through partner apps such as Taplito (Croatia), per their sites', 'Yes', 'Remaris X in Croatia: EUR 59 + VAT a month; in BiH on request'] },
      ],
    },
    method: {
      h2: 'How we compared',
      paras: [
        'Every fact about another product comes from that product’s own website, read on 29 November 2026, and is linked below. Where a site does not say something, the table says “not on the pages read” rather than guess.',
        'We list where each product is stronger than tirumi. A comparison that only praises the author is not worth reading, and it is not what owners need to decide.',
        'tirumi’s own limits are the same as on every page of this site: it is not a till, it does not issue fiscal receipts, it has no till connection today, and guests do not pay on their phone yet.',
      ],
    },
    others: {
      h2: 'Other products owners ask about',
      paras: [
        'In Bosnia and Herzegovina several local products also take orders from the table, among them [XPay](https://xpay.ba/), [ByteFlow](https://byteflow.ba/) and [Hermes QR](https://hermesqr.com/), and menu-only products such as [qr-menu.ba](https://qr-menu.ba/) and [qrcode.ba](https://qrcode.ba/). Our Bosnian guide to ordering apps in BiH covers them with prices.',
        'Large tills such as RSS and SKY POS do a different job: tirumi works beside a till, not instead of it.',
      ],
    },
    sources: [
      { title: 'QODY home page and Terms of use', url: 'https://qody.ba/', publisher: 'SnowIT d.o.o.', read: READ },
      { title: 'doXmenu pricing', url: 'https://www.doxmenu.com/pricing', publisher: 'doXmenu', read: READ },
      { title: 'Taplito', url: 'https://taplito.com/', publisher: 'LoLa Smart j.d.o.o.', read: READ },
      { title: 'Remaris X', url: 'https://remarisx.com/', publisher: 'Monri Payments d.o.o.', read: READ },
      { title: 'Remaris in Bosnia and Herzegovina', url: 'https://monri.ba/proizvodi/remaris/', publisher: 'Monri', read: READ },
    ],
    faqTitle: 'Questions about choosing',
    faq: [
      { q: 'What is the difference between a QR menu and QR ordering?', a: 'A QR menu only shows the menu on the guest’s phone; QR ordering also sends the order to the kitchen, bar and waiters.' },
      { q: 'Is tirumi a till (POS)?', a: 'No. tirumi takes orders and runs the screens around them; the till and its fiscal device still record and print every sale.' },
      { q: 'Which products here let guests pay on their phone?', a: 'According to their own websites, QODY and Taplito do; tirumi does not have online payment switched on.' },
    ],
  },

  compare: {
    'vs-qody': {
      meta: {
        title: 'tirumi vs QODY: ordering apps from Sarajevo compared',
        description:
          'tirumi and QODY both take orders from the table in BiH. What each does, how each charges, and where QODY is stronger, with links read 29 November 2026.',
      },
      name: 'tirumi vs QODY',
      competitor: 'QODY',
      cardLine: 'Both from Sarajevo, both take orders from the table; QODY also takes payment on the phone.',
      eyebrow: 'Comparison',
      h1: 'tirumi and QODY, side by side',
      lede: 'QODY and tirumi are both made in Sarajevo and both let guests order from the table without an app. They differ in payment, in how they charge and in what the staff side includes.',
      checked: READ,
      short: {
        h2: 'The short answer',
        points: [
          'Choose QODY if guests paying by card or mobile wallet on their own phone matters most: its site says it offers that ([qody.ba](https://qody.ba/)).',
          'Choose tirumi if you want a waiter app, a floor monitor, separate kitchen and bar stations, reservations and a website for the venue in one system.',
          'With tirumi your till stays and issues the fiscal receipt. For any payment on the phone, ask the provider how the fiscal receipt is issued.',
        ],
      },
      table: {
        caption: 'tirumi and QODY',
        rows: [
          { label: 'Made by', us: 'Horalix d.o.o., Sarajevo', them: 'SnowIT d.o.o., Sarajevo ([Terms](https://qody.ba/uvjeti-koristenja/))' },
          { label: 'Ordering from the table', us: 'Yes, in the phone’s browser', them: 'Yes, in the phone’s browser' },
          { label: 'Guest pays on the phone', us: 'No, online card payment is not switched on', them: 'Yes: Visa, Mastercard and mobile wallets, per its site' },
          { label: 'Kitchen screen', us: 'Yes, with separate kitchen and bar stations', them: 'Yes, “Kuhinjski displej (KDS)” on the Pro plan' },
          { label: 'Waiter app and floor monitor', us: 'Yes', them: 'Not on the pages read' },
          { label: 'Call the waiter, ask for the bill', us: 'Yes', them: 'Waiter call not on the pages read' },
          { label: 'Reservations', us: 'Yes, with rules and a private page per request', them: 'Not on the pages read' },
          { label: 'Guest menu languages', us: 'Bosnian, English, Arabic', them: 'Bosnian, Croatian, Serbian, English (multilingual menu on Pro)' },
          { label: 'How it charges', us: 'Agreed after a demo; no public price list', them: 'Commission of 0.3% to 0.7% per its Terms (its home page says from 0.5%), plus a monthly fee by agreement' },
          { label: 'Try it', us: 'Screens of a demo restaurant on this site; a live demo on request', them: 'Public demo for guest, admin and kitchen' },
        ],
      },
      theyWin: {
        h2: 'Where QODY is stronger',
        points: [
          'Guests can pay on their own phone by card or mobile wallet, per its site. tirumi does not offer that today.',
          'The guest menu comes in Croatian and Serbian as well as Bosnian and English.',
          'Public demo environments for the guest, the admin and the kitchen screen.',
        ],
      },
      weDiffer: {
        h2: 'Where tirumi is different',
        points: [
          'A waiter app and a floor monitor that show which table is calling, waiting or wants the bill.',
          'Separate kitchen and bar stations, an “all day” count and a time-boxed undo for cooks.',
          'Reservations, a TV menu board and a website for the venue, in the same system.',
          'A menu in Arabic, shown right to left.',
        ],
      },
      choose: {
        h2: 'How to choose',
        paras: [
          'If most of your guests want to pay without waiting for the waiter, and your bank or Monri set-up allows online payment, QODY’s payment on the phone is the deciding feature. For any payment on the phone, ask the provider how the fiscal receipt is issued.',
          'If your bottleneck is the floor (waiters relaying orders, a kitchen and a bar that do not see each other, a terrace nobody can see), tirumi covers more of the staff side. With tirumi the fiscal receipt stays with your till.',
        ],
      },
      sources: [
        { title: 'QODY home page', url: 'https://qody.ba/', publisher: 'SnowIT d.o.o.', read: READ },
        { title: 'QODY Terms of use (version 1.0)', url: 'https://qody.ba/uvjeti-koristenja/', publisher: 'SnowIT d.o.o.', date: '30 June 2026', read: READ },
      ],
      faqTitle: 'Questions about tirumi and QODY',
      faq: [
        { q: 'Do both tirumi and QODY work without an app?', a: 'Yes. In both, guests scan the table’s QR code and the menu opens in the phone’s browser.' },
        { q: 'Can guests pay on their phone with tirumi like with QODY?', a: 'No. tirumi has online card payment switched off; guests pay at the table in cash or on the venue’s card terminal.' },
        { q: 'Does tirumi issue fiscal receipts?', a: 'No; your till and fiscal device do. For any payment on the phone, ask the provider how the fiscal receipt is issued.' },
      ],
    },

    'vs-doxmenu': {
      meta: {
        title: 'tirumi vs doXmenu: QR menu or full table ordering?',
        description:
          'doXmenu is a QR menu in 24 languages from EUR 12.99 a month; tirumi adds kitchen screens, a waiter app and reservations. Compared from their own sites.',
      },
      name: 'tirumi vs doXmenu',
      competitor: 'doXmenu',
      cardLine: 'A menu in 24 languages with a public price, or a system for the kitchen and floor.',
      eyebrow: 'Comparison',
      h1: 'tirumi and doXmenu, side by side',
      lede: 'doXmenu is a QR menu sold in many countries, with a public monthly price and many languages. tirumi is built around the order after the menu: kitchen and bar screens, waiters and the owner’s numbers.',
      checked: READ,
      short: {
        h2: 'The short answer',
        points: [
          'Choose doXmenu for a menu in many languages at a low, public price, with a free first month ([pricing](https://www.doxmenu.com/pricing)).',
          'Choose tirumi if orders should reach a kitchen and a bar screen and waiters’ phones, with reservations and owner analytics.',
        ],
      },
      table: {
        caption: 'tirumi and doXmenu',
        rows: [
          { label: 'What it is', us: 'Ordering, kitchen and bar screens, waiter app, analytics, reservations, website', them: 'A QR menu; ordering at the table once the venue switches it on ([hr FAQ](https://www.doxmenu.com/hr/))' },
          { label: 'Guest menu languages', us: 'Bosnian, English, Arabic', them: '24, with automatic translation' },
          { label: 'Waiter call, bill request', us: 'Yes', them: 'Yes, with table service on' },
          { label: 'Kitchen and bar screens', us: 'Yes, by station', them: 'Not named; orders appear in its control panel' },
          { label: 'Owner analytics', us: 'Dashboard, reports, menu intelligence', them: 'Not listed as a feature' },
          { label: 'Reservations and venue website', us: 'Yes', them: 'Not on the pages read' },
          { label: 'Price', us: 'Agreed after a demo', them: 'EUR 14.99 a month monthly, 13.99 every 6 months, 12.99 yearly; first month free' },
          { label: 'Promotions in the menu', us: 'Featured dishes and timed offers', them: 'Banners and pop-ups (“Banner ads & promotional pop-ups”)' },
          { label: 'Menu import', us: 'New: from Excel, CSV, a till’s item export, a PDF or text; from a photo once an AI key is set', them: 'AI import from photos or PDF' },
        ],
      },
      theyWin: {
        h2: 'Where doXmenu is stronger',
        points: [
          '24 menu languages against our three.',
          'A public price from EUR 12.99 a month and a free first month, without a sales call.',
          'Menu import from a photo or a PDF.',
          'Present in ten countries, by its own count (2,000+ venues since 2020, its claim).',
        ],
      },
      weDiffer: {
        h2: 'Where tirumi is different',
        points: [
          'Kitchen and bar screens by station, with waiting time and an “all day” count.',
          'A waiter app and floor monitor; calls and bill requests reach the right waiter.',
          'Owner analytics that compare weeks and list dishes looked at but not ordered.',
          'Reservations and a search-friendly website for the venue.',
        ],
      },
      choose: {
        h2: 'How to choose',
        paras: [
          'If what you need is a readable menu for tourists and your staff take orders as today, doXmenu, with its public price and simple set-up, is the easier choice.',
          'If you want the order itself to travel from the table to the kitchen, bar and waiter without being carried, tirumi is built for that. Ask us for a demo with your menu.',
        ],
      },
      sources: [
        { title: 'doXmenu pricing', url: 'https://www.doxmenu.com/pricing', publisher: 'doXmenu', read: READ },
        { title: 'doXmenu for Bosnia and Herzegovina', url: 'https://www.doxmenu.com/qr-menu/bosnia-herzegovina/', publisher: 'doXmenu', read: READ },
        { title: 'doXmenu in Croatian (FAQ on ordering at the table)', url: 'https://www.doxmenu.com/hr/', publisher: 'doXmenu', date: 'September 2026', read: READ },
      ],
      faqTitle: 'Questions about tirumi and doXmenu',
      faq: [
        { q: 'Is doXmenu cheaper than tirumi?', a: 'doXmenu publishes EUR 12.99 to 14.99 a month; tirumi has no public price yet, so it cannot be compared until a quote.' },
        { q: 'Does doXmenu have a kitchen screen?', a: 'Its pages read on 29 November 2026 do not name one; orders appear in its control panel.' },
        { q: 'Which has more menu languages?', a: 'doXmenu, with 24 by its own count; tirumi has Bosnian, English and Arabic.' },
      ],
    },

    'vs-taplito': {
      meta: {
        title: 'tirumi vs Taplito: table ordering in Croatia compared',
        description:
          'Taplito sells QR order and pay in Croatia for EUR 100 + VAT a month and connects to registers; tirumi runs the kitchen and floor. Facts with links.',
      },
      name: 'tirumi vs Taplito',
      competitor: 'Taplito',
      cardLine: 'Order and pay with register connections in Croatia, or kitchen and floor screens.',
      eyebrow: 'Comparison',
      h1: 'tirumi and Taplito, side by side',
      lede: 'Taplito is a Croatian product for ordering and paying from the table, connected to the venue’s register. tirumi takes orders too, and adds the kitchen, bar and waiter screens around them.',
      checked: READ,
      short: {
        h2: 'The short answer',
        points: [
          'Choose Taplito in Croatia if guests should pay from the phone and the order should reach your Remaris, Teya or Palion register ([taplito.com](https://taplito.com/)).',
          'Choose tirumi if you want kitchen and bar screens, a waiter app, reservations and owner analytics, and you can live with staff ringing up orders on the till.',
        ],
      },
      table: {
        caption: 'tirumi and Taplito',
        rows: [
          { label: 'Market', us: 'Bosnia and Herzegovina; demos online for Croatia and Serbia', them: 'Croatia' },
          { label: 'Ordering from the table', us: 'Yes', them: 'Yes' },
          { label: 'Guest pays on the phone', us: 'No, not switched on', them: 'Yes, per its site' },
          { label: 'Connection to the register', us: 'None today', them: 'Remaris, Teya, Palion; others on request' },
          { label: 'Kitchen and bar screens', us: 'Yes', them: 'Not named on the pages read' },
          { label: 'Waiter app and floor monitor', us: 'Yes', them: 'Not on the pages read' },
          { label: 'Price', us: 'Agreed after a demo', them: 'EUR 100 + VAT a month, first month free' },
          { label: 'Menu set-up', us: 'In the admin, with help', them: '“Send us your menu and we will make the digital version”' },
        ],
      },
      theyWin: {
        h2: 'Where Taplito is stronger',
        points: [
          'Payment from the guest’s phone, per its site.',
          'A connection to the venue’s register (Remaris, Teya, Palion), so orders reach the till.',
          'A public price, a free first month and menu set-up done for you.',
          'Croatian language and a Croatian company.',
        ],
      },
      weDiffer: {
        h2: 'Where tirumi is different',
        points: [
          'Kitchen and bar screens by station, with waiting time.',
          'A waiter app and floor monitor for the whole terrace.',
          'Reservations, a TV menu board and a website for the venue.',
          'A menu in Arabic, shown right to left.',
        ],
      },
      choose: {
        h2: 'How to choose',
        paras: [
          'In Croatia, if your register is Remaris, Teya or Palion and guests should pay at the table from the phone, Taplito covers that link today and tirumi does not.',
          'If your problem is the kitchen and the floor rather than the payment, tirumi covers more of the staff side. In Croatia your register still fiscalizes every receipt with your own digital certificate.',
        ],
      },
      sources: [{ title: 'Taplito', url: 'https://taplito.com/', publisher: 'LoLa Smart j.d.o.o.', read: READ }],
      faqTitle: 'Questions about tirumi and Taplito',
      faq: [
        { q: 'Does tirumi connect to Remaris like Taplito?', a: 'No. tirumi has no till connection today; Taplito says it connects to Remaris, Teya and Palion registers.' },
        { q: 'How much does Taplito cost?', a: 'Its site lists EUR 100 plus VAT a month, with the first month free (read 29 November 2026).' },
        { q: 'Is tirumi available in Croatia?', a: 'We give demos to Croatian venues online or in Sarajevo. The guest menu has no Croatian yet, and receipts in Croatia are fiscalized by the venue’s own register.' },
      ],
    },

    'vs-remaris': {
      meta: {
        title: 'tirumi vs Remaris: an ordering app beside a till',
        description:
          'Remaris is a hospitality till with fiscal receipts; tirumi is QR ordering, screens and reservations without a till. Where each fits, from Monri’s pages.',
      },
      name: 'tirumi vs Remaris',
      competitor: 'Remaris (Monri)',
      cardLine: 'A certified till with fiscal receipts, or the ordering and screens around a till.',
      eyebrow: 'Comparison',
      h1: 'tirumi and Remaris: a till and what happens around it',
      lede: 'Remaris is a hospitality till from Monri: it records sales, prints fiscal receipts and runs stock. tirumi is not a till. It takes orders from the table and runs the kitchen, bar and waiter screens, beside whatever till you use.',
      checked: READ,
      short: {
        h2: 'The short answer',
        points: [
          'You need a till such as Remaris (or the one you have) in any case: it records the sale and the fiscal device prints the receipt.',
          'tirumi adds what a till does not: guests ordering from the phone, reservations, a website and menu analytics. Today the two are not connected, so staff ring up orders on the till.',
        ],
      },
      table: {
        caption: 'tirumi and Remaris',
        rows: [
          { label: 'What it is', us: 'Ordering, screens, analytics, reservations', them: 'A hospitality till (“fiskalna blagajna”) with back office ([Monri](https://monri.com/products/remaris))' },
          { label: 'Fiscal receipts', us: 'No', them: 'Yes, it is the till' },
          { label: 'Stock, recipes, purchasing', us: 'New: recipes, goods in, counts, write-offs and food cost, as stock records (not accounting)', them: 'Yes (Remaris Master, per its docs)' },
          { label: 'Guest orders from the phone', us: 'Yes', them: 'Through partner apps that connect to it, such as [dotyourspot](https://www.dotyourspot.com/en/integrations/remaris) and Taplito' },
          { label: 'Kitchen screen and handhelds', us: 'Kitchen and bar screens; waiters use their phones', them: 'Kitchen screen; Orderman and Sunmi handhelds' },
          { label: 'Reservations and venue website', us: 'Yes', them: 'Not on the pages read' },
          { label: 'Card acceptance', us: 'Records how a table paid', them: 'From the same company (Monri)' },
          { label: 'Price', us: 'Agreed after a demo', them: 'Remaris X in Croatia: EUR 59 + VAT a month with hardware, a launch price for the first 100 users; in BiH “request a personalised offer”' },
        ],
      },
      theyWin: {
        h2: 'Where Remaris is stronger',
        points: [
          'It is a till: it issues fiscal receipts, which tirumi does not.',
          'Stock, recipes, purchasing and supplier invoices in the back office.',
          'Card acceptance and the till from one company, with handhelds and a kitchen screen.',
          'Scale: Monri says it passed 10,000 active cash registers across its products (its claim, January 2026).',
        ],
      },
      weDiffer: {
        h2: 'Where tirumi is different',
        points: [
          'Guests order from their phone without an app; orders reach the kitchen, bar and waiters at once.',
          'A menu in Bosnian, English and Arabic for guests.',
          'Reservations, a TV menu board and a website for the venue.',
          'Analytics on what guests looked at, not only what was sold.',
        ],
      },
      choose: {
        h2: 'How to choose',
        paras: [
          'This is not an either-or. A venue needs a certified till for the receipt; Remaris is one, and your current till maker can tell you whether theirs is certified.',
          'Choose tirumi beside your till if the problem is ordering and the floor. Until a till connection exists, staff ring up each order on the till; we say so in every demo.',
        ],
      },
      sources: [
        { title: 'Remaris product page', url: 'https://monri.com/products/remaris', publisher: 'Monri', read: READ },
        { title: 'Remaris X', url: 'https://remarisx.com/', publisher: 'Monri Payments d.o.o.', read: READ },
        { title: 'Remaris in Bosnia and Herzegovina', url: 'https://monri.ba/proizvodi/remaris/', publisher: 'Monri', read: READ },
        { title: 'New Remaris system and AI-powered reports', url: 'https://monri.com/new-remaris-system-and-ai-powered-reports-2026/', publisher: 'Monri', date: '19 January 2026', read: READ },
        { title: 'Remaris documentation', url: 'https://docs.monri.com/', publisher: 'Monri', read: READ },
        { title: 'dotyourspot and Remaris', url: 'https://www.dotyourspot.com/en/integrations/remaris', publisher: 'dotyourspot', read: READ },
      ],
      faqTitle: 'Questions about tirumi and Remaris',
      faq: [
        { q: 'Can tirumi replace Remaris?', a: 'No. Remaris is a till that issues fiscal receipts; tirumi is not a till and works beside one.' },
        { q: 'Does tirumi send orders into Remaris?', a: 'Not today. There is no till connection yet, so staff ring up orders on the till.' },
        { q: 'What does Remaris cost?', a: 'Remaris X in Croatia is listed at EUR 59 plus VAT a month with hardware; in Bosnia and Herzegovina Monri gives prices on request.' },
      ],
    },
  },

  guidesHub: {
    meta: {
      title: 'Guides for café and restaurant owners',
      description:
        'Plain-word guides for hospitality owners in the Balkans: fiscal law, what digital menus and ordering cost, and how to choose an app. Sourced and dated.',
    },
    name: 'Guides',
    eyebrow: 'Guides',
    h1: 'Guides for owners, with the sources',
    lede: 'Law, prices and choices for cafés and restaurants, written from public texts and vendors’ own pages. Each guide names its author, its dates and every source.',
    otherTitle: 'Guides in Bosnian and Croatian',
    legalNote:
      'Guides about law explain public texts in plain words and are not legal advice. They are listed in search engines only after a lawyer has reviewed them.',
  },
};
