import type { SiteCopy } from './types';
import { toolEn } from './tool-en';

/**
 * English copy. Rules (docs/plans/website.md, "Copy rules"):
 * - never say or imply tirumi issues fiscal receipts or is "fully fiscalized";
 * - no "pay on your phone" claims (online card payment is not live);
 * - never "first" or "only"; no invented customers, numbers, quotes or ratings;
 * - tell the limits (docs/services.md, "Limits a customer must be told").
 */
export const en: SiteCopy = {
  ui: {
    skip: 'Skip to content',
    nav: { services: 'Services', demo: 'Demo', about: 'About', contact: 'Contact', menu: 'Menu', close: 'Close' },
    servicesMenuTitle: 'Everything tirumi does',
    bookDemo: 'Book a demo',
    tryDemo: 'See the demo',
    demoLabel: 'Demo restaurant, sample data',
    breadcrumbHome: 'Home',
    languageLabel: 'Language',
    otherLanguages: 'Bosanski',
    related: 'Also part of tirumi',
    readMore: 'Read more',
    footer: {
      blurb: 'QR ordering, kitchen screens, waiter alerts and owner analytics for cafés and restaurants. Built in Sarajevo.',
      services: 'Services',
      company: 'Company',
      legal: 'Legal',
      tools: 'Free tools',
      builtIn: 'Built in Sarajevo, Bosnia and Herzegovina',
      placeholderDomain: '',
      generatedNote:
        'Product screens show Casa Demo, a fictional restaurant with sample data. The 3D table scene is a generated render; its QR code does not scan.',
    },
    notFound: {
      title: 'Page not found',
      text: 'This page does not exist, or it has moved. The home page lists everything tirumi does.',
      home: 'Go to the home page',
    },
  },

  home: {
    meta: {
      title: 'tirumi: QR menu and ordering for cafés and restaurants',
      description:
        'Guests scan, order, call the waiter and ask for the bill. Kitchen, bar and waiters see every request at once. Built in Sarajevo for Balkan venues.',
    },
    hero: {
      chip: 'QR ordering for cafés and restaurants',
      h1: ['Every table gets a ', 'menu', ' that listens.'],
      lede: 'Guests scan, order, call the waiter or ask for the bill. Your kitchen, bar and waiters get every request the moment it is sent.',
      primary: 'Book a demo',
      secondary: 'See the demo',
      legend: ['Order', 'Call the waiter', 'Ask for the bill'],
      imageAlt:
        'A table tent with a QR code and the words “scan to order”, next to a phone showing a restaurant menu, a cup and a receipt.',
    },
    flow: {
      eyebrow: 'One order, start to finish',
      h2: 'From the guest’s phone to your dashboard, without anyone running',
      intro: 'Four people touch every order. tirumi gives each of them the screen they need, and nothing they don’t.',
      steps: [
        {
          who: 'Guest',
          title: 'Scans and orders',
          text: 'The menu opens in the phone’s browser. No app, no account: the only question is a name. The order goes out with a note for the kitchen.',
          shot: {
            screen: 'guest-02-menu-home',
            alt: 'Guest menu on a phone: featured dishes, special offers, search, a Call Waiter button and the table number.',
            caption: 'The guest’s menu at table 5',
          },
        },
        {
          who: 'Kitchen and bar',
          title: 'See it at once',
          text: 'The ticket lands on the right screen with the table, waiting time, allergens and notes. The bar sees only drinks; the kitchen sees only food.',
          shot: {
            screen: 'kitchen-01-board',
            alt: 'Kitchen display with new, preparing and ready tickets, each showing the table, waiting time and allergens.',
            caption: 'The kitchen display',
          },
        },
        {
          who: 'Waiter',
          title: 'Knows what needs them',
          text: 'Food ready to carry, a table calling, a bill to bring: the waiter’s phone lists what needs them now, and what each table owes.',
          shot: {
            screen: 'waiter-01-attention',
            alt: 'Waiter’s phone listing a table ready to run, a table that needs the waiter and a table that wants the bill.',
            caption: 'The waiter’s phone',
          },
        },
        {
          who: 'Owner',
          title: 'Sees the day',
          text: 'Today’s takings, open tables, calls and the three most useful things to do next, from orders placed through tirumi.',
          shot: {
            screen: 'admin-01-dashboard',
            alt: 'Owner dashboard with today’s revenue, orders, average order, tables seated and a list of things to do next.',
            caption: 'The owner’s dashboard',
          },
        },
      ],
    },
    services: {
      eyebrow: 'Everything it does',
      h2: 'Six parts of one system',
      intro:
        'Everything below is in the product today. Where something needs a purchase or a setup step on your side, it says so.',
      legendLive: 'Works out of the box',
      legendSetup: 'Needs something from you',
      groups: [
        {
          title: 'For guests',
          headline: 'Scan, order, call the waiter, ask for the bill.',
          items: [
            { text: 'Open the menu from the table’s QR code: no app, no account', route: 'digital-menu' },
            { text: 'Photos, allergens, diet tags, prep time and portion for every dish', route: 'digital-menu' },
            { text: 'Search the whole menu; sold-out dishes stay visible and labelled', route: 'digital-menu' },
            { text: 'Menu in Bosnian, English and Arabic (right to left)', route: 'languages' },
            { text: 'Order from the phone, with a note for the kitchen', route: 'ordering' },
            { text: 'Follow the order: received, preparing, ready, served', route: 'ordering' },
            { text: 'Call the waiter, ask for the bill, split the bill', route: 'ordering' },
            { text: 'Book a table online and see the answer on a private page', route: 'reservations' },
          ],
        },
        {
          title: 'For the kitchen and bar',
          headline: 'Every order on the right screen the moment it is sent.',
          items: [
            { text: 'Live kitchen display with table, waiting time, allergens and notes', route: 'kitchen' },
            { text: 'Kitchen and bar each see only their own items', route: 'kitchen' },
            { text: '“All day” count of every dish waiting, cooking and ready', route: 'kitchen' },
            { text: 'Mark dishes ready; undo a mis-tap within a time you set', route: 'kitchen' },
            { text: 'History and reprint; a clear Live / Offline signal', route: 'kitchen' },
            { text: 'Tickets on an Epson or Star network printer', route: 'kitchen', note: 'printer bought separately' },
          ],
        },
        {
          title: 'For waiters and the floor',
          headline: 'Know which table needs you before they wave.',
          items: [
            { text: 'Waiter’s phone: food to carry, tables calling, bills to bring', route: 'waiter' },
            { text: 'Record how each table paid: cash or card terminal', route: 'waiter' },
            { text: 'Floor monitor: every table at a glance, act with name and PIN', route: 'waiter' },
            { text: 'Sections per shift, so alerts reach the right waiter', route: 'waiter' },
            { text: 'Alerts on a locked phone', route: 'waiter', note: 'set up per venue' },
          ],
        },
        {
          title: 'For the owner',
          headline: 'See what sold, what was only looked at, and what to change.',
          items: [
            { text: 'Dashboard and “why sales moved” against last week', route: 'analytics' },
            { text: 'Daily report and closing the day against drawer and terminal', route: 'analytics' },
            { text: 'Dishes guests looked at but did not order', route: 'analytics' },
            { text: 'Suggestion results, measured against tables shown none', route: 'analytics' },
            { text: 'Menu editor in three languages; promotions and combos', route: 'digital-menu' },
            { text: 'Waiter performance, staff accounts and an audit log', route: 'analytics' },
            { text: 'Two or more venues under one owner login', route: 'analytics' },
          ],
        },
        {
          title: 'Setup and hardware',
          headline: 'Phones and tablets you have, QR codes you print.',
          items: [
            { text: 'QR codes per table or one for the door; replace a code in one click', route: 'digital-menu' },
            { text: 'Tables and floor sections: terrace, inside, garden', route: 'waiter' },
            { text: 'TV menu board for the entrance, with photos, prices and a QR code', route: 'digital-menu' },
            { text: 'Your own website with a page for every dish, in three languages', route: 'website' },
            { text: 'Structured data so search engines and AI assistants can read it', route: 'website' },
            { text: 'Training sheets for waiters, kitchen and managers', note: 'English and Bosnian' },
          ],
        },
        {
          title: 'Integrations',
          headline: 'Works beside your till and card terminal, not instead of them.',
          items: [
            { text: 'Your fiscal printer stays; staff mark each order once it is rung up', route: 'till' },
            { text: 'Card terminal payments recorded per table for reconciliation', route: 'till' },
            { text: 'Epson Server Direct Print and Star CloudPRNT ticket printers', route: 'kitchen', note: 'printer bought separately' },
            { text: '“Tell the guest” by WhatsApp, Viber or text, from your own phone', route: 'reservations' },
            { text: 'Automatic WhatsApp messages about reservations', route: 'reservations', note: 'needs a WhatsApp Business account' },
          ],
        },
      ],
    },
    languages: {
      eyebrow: 'Languages',
      h2: 'Locals, tourists and Arabic-speaking guests read the same menu',
      text: 'The guest’s phone picks the language, or the guest switches by hand. Arabic reads right to left. You write the menu once; tirumi can fill in the other languages by machine translation, and never overwrites a line a person has edited.',
      langs: [
        { code: 'BS', name: 'Bosanski', note: 'for local guests' },
        { code: 'EN', name: 'English', note: 'for visitors' },
        { code: 'AR', name: 'العربية', note: 'right to left' },
      ],
      more: 'More languages come only when they are built and checked.',
      link: 'How the multilingual menu works',
    },
    till: {
      eyebrow: 'Works with what you have',
      h2: 'Your till and fiscal printer stay. tirumi works beside them.',
      text: 'tirumi is not a till and not a fiscal device. Orders go to your kitchen, bar and waiters; the sale is still rung up on your own certified fiscal device, as today.',
      points: [
        'tirumi does not issue fiscal receipts.',
        'Staff mark each order once it is rung up on your fiscal device, and the daily report shows the ones still missing.',
        'There is no direct link to tills (POS) yet, so tirumi’s reports cover orders placed through tirumi.',
      ],
      link: 'How tirumi works with your till and fiscal printer',
    },
    fiscal: {
      eyebrow: 'Fiscalization, explained',
      h2: 'The new fiscal law in the Federation of BiH, in four facts',
      intro: 'Owners ask us about the new law more than anything else. Here is what the text says today, briefly.',
      facts: [
        {
          title: 'Today nothing changes at the till',
          text: 'Until the new law applies, the 2009 law does: every sale, card included, goes through a certified fiscal device and the guest gets a printed fiscal receipt.',
        },
        {
          title: 'The new law applies by August 2027 at the latest',
          text: 'The Law on Fiscalization of Transactions (Official Gazette of FBiH 9/26) was published on 4 February 2026. Its bylaws were reported still not adopted in September 2026; businesses then move over on a schedule still to be set.',
        },
        {
          title: 'Existing fiscal printers get a transition',
          text: 'Devices already in use can stay for three years after the law starts to apply, and up to four years for systems that meet the current rules.',
        },
        {
          title: 'Only approved software may issue receipts',
          text: 'Under the new law, receipt-issuing software needs an approved supplier. tirumi does not issue receipts; it is built to work beside the system that does.',
        },
      ],
      reviewed: 'Reviewed 29 November 2026. Covers the Federation of BiH only; Republika Srpska and Brčko District have their own rules.',
      disclaimer: 'This is a summary, not legal advice. Ask your accountant or a tax lawyer about your venue.',
      sourceLabel: 'Read the law (Porezna uprava FBiH, PDF)',
    },
    faq: {
      h2: 'Questions owners ask',
      items: [
        {
          q: 'Do guests need to install an app?',
          a: 'No. They scan the QR code on the table and the menu opens in the phone’s browser. The only thing tirumi asks is a name.',
        },
        {
          q: 'Does tirumi issue fiscal receipts?',
          a: 'No. Every sale still goes through your own certified fiscal device. Staff can record the receipt number on each order, and the day report shows the orders without one.',
        },
        {
          q: 'Does it connect to my till?',
          a: 'Not yet. Orders reach the kitchen, the bar and the waiters, and staff ring them into the till as usual. That is why tirumi’s reports cover orders placed through tirumi, not sales rung only into the till.',
        },
        {
          q: 'Can guests pay by card on their phone?',
          a: 'Not today. Guests ask for the bill from their phone and pay at the table in cash or on your card terminal; the waiter records which.',
        },
        {
          q: 'What hardware do I need?',
          a: 'Phones or tablets with a web browser for the kitchen and the waiters, and printed QR codes. A network ticket printer is optional and bought separately.',
        },
        {
          q: 'Which languages does it speak?',
          a: 'The guest menu is in Bosnian, English and Arabic. Staff and admin screens are in English for now; the training sheets are in English and Bosnian.',
        },
        {
          q: 'What does it not do yet?',
          a: 'No delivery or take-away ordering, no loyalty points or discount codes, and no options or extras on a dish (combos and sale prices do exist). The ready time a guest sees is an estimate, not a promise.',
        },
        {
          q: 'How much does it cost?',
          a: 'Prices are not published yet. Book a demo and we will quote for your venue.',
        },
      ],
    },
    cta: {
      h2: 'Book a demo',
      text: 'We show you the whole system, on your phone and ours, in about 20 minutes, and answer every question about your venue.',
      primary: 'Book a demo',
      secondary: 'What the demo shows',
    },
  },

  services: {
    'digital-menu': {
      meta: {
        title: 'QR menu with photos and allergens | tirumi',
        description:
          'A QR menu guests open without an app: photos, allergens, diet tags, prep time, search, sold-out labels, promotions and a TV menu board for the door.',
      },
      name: 'Digital menu',
      cardLine: 'QR menu with photos, allergens and search',
      eyebrow: 'Digital menu',
      h1: 'A QR menu that answers questions before the waiter has to',
      lede: 'Guests scan the code on the table and the menu opens in their browser, with a photo, allergens, diet tags, prep time and portion for every dish. You change a price or mark a dish sold out in one tap.',
      shot: {
        screen: 'guest-04-category-mains',
        alt: 'A menu category on a phone: dishes with prices, prep time and diet icons, and a lunch-deal price.',
        caption: 'A category page: prices, prep time, diet icons',
      },
      feature: {
        kind: 'gallery',
        h2: 'On the phone and at the door',
        intro: 'The same menu, kept in one place, shows up wherever guests look.',
        items: [
          {
            title: 'Every dish, explained',
            text: 'A large photo, the allergens, the portion and the prep time, and a note for the kitchen.',
            shot: { screen: 'guest-05-dish-detail', alt: 'A dish page on a phone: truffle risotto, price, prep time, allergens and a field for a note.', caption: 'A dish page' },
          },
          {
            title: 'A TV board at the entrance',
            text: 'Your sections rotate with photos and prices, and a QR code to open the full menu.',
            shot: { screen: 'tv-02-board', alt: 'A TV menu board showing a brunch section: four dishes with prices and a QR code.', caption: 'The TV menu board' },
          },
        ],
      },
      pointsTitle: 'What the menu does',
      points: [
        { title: 'No app, no account', text: 'The QR code opens the menu in any phone browser. The guest is asked for a name, nothing else.' },
        { title: 'Allergens and diet tags', text: 'Each dish shows its allergens, diet icons, prep time and portion, so fewer guests have to ask.' },
        { title: 'Search everything', text: 'A guest who wants “water” or “baklava” finds it without guessing the category. Sold-out dishes stay visible, labelled.' },
        { title: 'Featured dishes, offers and combos', text: 'Pin what you want to sell, run a sale price for a time window, mark what is new, and build combos with surcharges.' },
        { title: 'QR codes you control', text: 'One code per table, or one for the door. If a code leaks, replace it in one click.' },
        { title: 'A TV menu board', text: 'A TV at the entrance can rotate your sections with photos, prices and a QR code, in portrait or landscape.' },
      ],
      second: {
        h2: 'The menu editor',
        text: 'Prices, photos, allergens and categories in one place, in all three languages. Sold out takes one tap, and the guest menu updates at once.',
        shot: {
          screen: 'admin-10-menu',
          alt: 'Menu editor with categories, dishes, prices, a no-photo filter and a sold-out switch.',
          caption: 'The menu editor',
        },
      },
      limitsTitle: 'Good to know',
      limits: [
        'Dishes have no options or extras yet (no “add cheese”); combos and sale prices do exist.',
        'With a single QR code for the whole venue, the guest types the table number; codes per table avoid that.',
        'Prices on the TV board are shown as plain numbers, without the currency.',
      ],
      faqTitle: 'Questions about the digital menu',
      faq: [
        { q: 'Does the guest need an app or an account?', a: 'No. The menu opens in the phone’s browser from the QR code, and the only question is the guest’s name.' },
        { q: 'Can I show allergens?', a: 'Yes. Every dish can list its allergens, and they also appear on the kitchen tickets.' },
        { q: 'How do I mark a dish as sold out?', a: 'One tap in the menu editor. The dish stays on the menu, labelled sold out, so guests are not surprised.' },
        { q: 'Can I run a lunch deal or a happy hour?', a: 'Yes. Set a sale price with a start and end time; the menu shows the old and the new price while it runs.' },
        { q: 'Do I need a printer for the QR codes?', a: 'Any printer will do. tirumi makes a printable sheet with one code per table, or one code for the door.' },
      ],
      related: ['languages', 'ordering', 'website'],
    },

    languages: {
      meta: {
        title: 'Menu in Bosnian, English and Arabic | tirumi',
        description:
          'One menu in Bosnian, English and Arabic, right to left. The guest’s phone picks the language; machine translation fills gaps and never overwrites your edits.',
      },
      name: 'Menu in guests’ languages',
      cardLine: 'Bosnian, English and Arabic, right to left',
      eyebrow: 'Menu in guests’ languages',
      h1: 'One menu in Bosnian, English and Arabic',
      lede: 'Locals, tourists and Arabic-speaking guests read the same menu in their own language. The phone picks it, or the guest switches by hand, and Arabic reads right to left.',
      shot: {
        screen: 'admin-10-menu',
        alt: 'The menu editor listing categories with their Bosnian names beside the English ones, and buttons to translate automatically.',
        caption: 'The menu editor: each category in English and Bosnian',
      },
      feature: {
        kind: 'languages',
        h2: 'Three languages, one menu',
        intro: 'The same table, the same dishes and the same prices. Only the language changes, and Arabic mirrors right to left.',
        items: [
          { code: 'EN', label: 'English', shot: { screen: 'guest-02-menu-home', alt: 'The guest menu in English with featured dishes and offers.', caption: 'English' } },
          { code: 'BS', label: 'Bosanski', shot: { screen: 'guest-14-menu-bosnian', alt: 'The same guest menu in Bosnian.', caption: 'Bosnian' } },
          { code: 'AR', label: 'العربية', shot: { screen: 'guest-15-menu-arabic', alt: 'The same guest menu in Arabic, laid out right to left.', caption: 'Arabic, right to left' } },
        ],
      },
      pointsTitle: 'How it works',
      points: [
        { title: 'Three guest languages', text: 'Bosnian, English and Arabic: dish names, descriptions, categories and buttons.' },
        { title: 'Picked by the phone', text: 'The menu opens in the language of the guest’s phone. A guest can switch at any time.' },
        { title: 'Right to left', text: 'In Arabic the whole menu mirrors, as Arabic readers expect.' },
        { title: 'Write once, translate the rest', text: 'Write the menu in one language and let tirumi fill in the others by machine translation.' },
        { title: 'Your edits stay', text: 'A line a person has corrected is never overwritten by the next machine translation.' },
      ],
      limitsTitle: 'Good to know',
      limits: [
        'Three guest languages exist today: Bosnian, English and Arabic. Others come only when they are built and checked.',
        'Machine translation needs a person to read it before service; we have not measured its quality for every menu.',
        'Staff and admin screens are in English for now; the staff training sheets are in English and Bosnian.',
      ],
      faqTitle: 'Questions about languages',
      faq: [
        { q: 'Which languages can guests choose?', a: 'Bosnian, English and Arabic. The phone’s language is chosen automatically and the guest can switch.' },
        { q: 'Do I have to translate the menu myself?', a: 'No. tirumi can translate from the language you write in. You should still read the result, and your corrections are kept.' },
        { q: 'Can I add German or Turkish?', a: 'Not yet. We add a language only when it is built and checked.' },
        { q: 'Are the staff screens translated too?', a: 'Not yet. Staff and admin screens are in English; the training sheets for staff are in English and Bosnian.' },
      ],
      related: ['digital-menu', 'website', 'ordering'],
    },

    ordering: {
      meta: {
        title: 'Ordering from the table by QR code | tirumi',
        description:
          'Guests order from their phone, follow the order, call the waiter and ask for the bill. Payment stays at the table, in cash or on your card terminal.',
      },
      name: 'Ordering from the table',
      cardLine: 'Order, follow it, call the waiter, ask for the bill',
      eyebrow: 'Ordering from the table',
      h1: 'Guests order when they are ready, not when a waiter is free',
      lede: 'The guest builds the order on their phone and sends it with a note for the kitchen. They can follow it, call the waiter, order another round and ask for the bill, all from the table.',
      shot: {
        screen: 'guest-02-menu-home',
        alt: 'Guest menu on a phone: featured dishes, offers, search, the table number and a Call Waiter button.',
        caption: 'The menu at table 5, with Call Waiter at the top',
      },
      feature: {
        kind: 'steps',
        h2: 'From the table, in four steps',
        intro: 'What the guest does, and where it lands.',
        steps: [
          {
            title: 'Scan and give a name',
            text: 'The QR code on the table opens the menu. No app, no account.',
            shot: { screen: 'guest-01-welcome', alt: 'Welcome screen on a phone asking only for the guest’s name.', caption: 'The only question' },
          },
          {
            title: 'Choose and send',
            text: 'The order goes to the kitchen and bar, with a note and one suggestion that fits.',
            shot: { screen: 'guest-08-cart', alt: 'The order before sending, with two dishes and one suggested side dish.', caption: 'The order before it is sent' },
          },
          {
            title: 'Follow, call, ask for the bill',
            text: 'Received, preparing, ready, served. Call the waiter or ask for the bill with one tap.',
            shot: { screen: 'guest-11-order-tracking', alt: 'The table’s tab: order progress, split the bill and request the bill.', caption: 'The table’s tab' },
          },
          {
            title: 'The waiter knows',
            text: 'Plates to carry, calls and bill requests land on the waiter’s phone.',
            shot: { screen: 'waiter-01-attention', alt: 'Waiter’s phone listing tables that need attention.', caption: 'The waiter’s phone' },
          },
        ],
      },
      pointsTitle: 'What guests can do',
      points: [
        { title: 'Order with a note', text: 'The running total stays in view, a removed dish can be undone, and the kitchen gets the note.' },
        { title: 'One suggestion, never pushy', text: 'The cart suggests one thing that goes with the order. Never preselected, never sold out, and a dismissed one does not come back.' },
        { title: 'Follow the order', text: 'A short order code to quote to staff, then received, preparing, ready and served.' },
        { title: 'Call the waiter, ask for the bill', text: 'One tap. It shows on the waiter’s phone, the floor monitor and the kitchen board.' },
        { title: 'Split the bill', text: 'Guests at one table can divide the tab between them.' },
        { title: 'Pay at the table', text: 'In cash or on your card terminal, which the waiter brings. The waiter records which, for the end of the day.' },
      ],
      limitsTitle: 'Good to know',
      limits: [
        'Online card payment on the guest’s phone is not switched on; guests pay at the table in cash or on your terminal.',
        'The ready time the guest sees is an estimate; tirumi does not yet model real kitchen times, so it is not a promise.',
        'No delivery or take-away ordering: tirumi is for guests at your tables.',
        'A phone left idle for three hours can no longer order to that table, so an old link cannot reach someone else’s table.',
      ],
      faqTitle: 'Questions about ordering',
      faq: [
        { q: 'Do waiters still take orders?', a: 'Yes, whenever guests prefer. tirumi adds a second way to order; it does not remove the waiter.' },
        { q: 'Can a guest pay by card on the phone?', a: 'Not today. Guests ask for the bill from the phone and pay at the table in cash or on your card terminal.' },
        { q: 'What if a guest orders by mistake?', a: 'A removed dish can be undone in the cart, and staff can cancel an order with a recorded reason.' },
        { q: 'Can I pause ordering when the kitchen is full?', a: 'Yes. Turn ordering off and the menu stays visible with a short explanation. You can also tell the system the kitchen is running late.' },
        { q: 'Can guests at one table split the bill?', a: 'Yes. They can divide the tab between them from the phone.' },
      ],
      related: ['kitchen', 'waiter', 'digital-menu'],
    },

    kitchen: {
      meta: {
        title: 'Kitchen display and bar screen for restaurants | tirumi',
        description:
          'Orders appear on the kitchen and bar screens the moment they are sent, with table, waiting time, allergens and notes. Network ticket printers optional.',
      },
      name: 'Kitchen and bar display',
      cardLine: 'Tickets on the right screen, with allergens',
      eyebrow: 'Kitchen and bar display',
      h1: 'Every order on the right screen the moment it is sent',
      lede: 'New, preparing and ready tickets with the table, waiting time, allergens and notes. The kitchen sees food, the bar sees drinks, and a combo splits itself between them.',
      shot: {
        screen: 'kitchen-01-board',
        alt: 'Kitchen display with columns for new, preparing and ready tickets; late tickets are marked in red.',
        caption: 'The kitchen display: new, preparing, ready',
      },
      feature: {
        kind: 'anatomy',
        h2: 'What one ticket tells the cook',
        intro: 'Everything needed to cook and plate, without walking to the pass to ask.',
        shot: { screen: 'kitchen-01-ticket', alt: 'One kitchen ticket for table 11: garden section, order 052, a red late marker of 17 minutes, dishes with allergen warnings and Ready buttons.', caption: 'One ticket on the kitchen display' },
        notes: [
          { title: 'Table, section and order', text: 'Table 11 in the garden, order #052, and the waiter it belongs to.' },
          { title: 'Time, red when late', text: 'How long the order has been cooking. Late tickets turn red.' },
          { title: 'Allergens on every line', text: 'Each dish carries its allergens, so nobody has to remember them.' },
          { title: 'One tap per dish', text: 'Mark dishes ready one by one, or the whole ticket at once.' },
        ],
      },
      pointsTitle: 'What the kitchen gets',
      points: [
        { title: 'Live tickets', text: 'Each ticket shows the table, how long it has waited, allergens and the guest’s note. Calls and bill requests sit on top.' },
        { title: 'Stations', text: 'Kitchen and bar each see only their own items. A burger-and-drink combo goes half to each.' },
        { title: '“All day” count', text: 'How many of each dish are waiting, cooking and ready right now.' },
        { title: 'Mark and undo', text: 'Cooks mark dishes ready; a mis-tap can be undone within a time you set (90 seconds by default).' },
        { title: 'History and reprint', text: 'See what was served today and reprint a ticket.' },
        { title: 'Know when it is stale', text: 'The screen shows Live, Reconnecting or Offline, and plays a chime for new tickets.' },
      ],
      second: {
        h2: 'The bar sees only drinks',
        text: 'The same board, filtered by station. A slow-down switch tells the system the kitchen is behind, and orders outside service hours wait for a waiter to confirm.',
        shot: {
          screen: 'kitchen-03-bar',
          alt: 'The bar display showing only drink tickets for each table.',
          caption: 'The bar’s view of the same board',
        },
      },
      limitsTitle: 'Good to know',
      limits: [
        'Any tablet or screen with a web browser runs the display.',
        'Printed tickets need a network printer (Epson Server Direct Print or Star CloudPRNT, 80 or 58 mm), bought separately; we priced suitable models at about 500 to 700 KM each in October 2026.',
        'Without a network printer, a tablet with a Bluetooth or USB printer can print, but it must stay on with the kitchen screen open.',
        'Each ticket is claimed before printing so it never prints twice, but a printer that is off or out of paper still fails; the screen stays the source of truth.',
      ],
      faqTitle: 'Questions about the kitchen display',
      faq: [
        { q: 'What screen do I need?', a: 'Any tablet or screen with a web browser. Nothing to install.' },
        { q: 'Do I need a printer?', a: 'No. The screen works on its own. If you want paper tickets, add an Epson or Star network printer.' },
        { q: 'Does the bar get its own screen?', a: 'Yes. Each station sees only its own items, and a combo is split between kitchen and bar.' },
        { q: 'What happens if the internet drops?', a: 'The screen says it is reconnecting or offline, so staff know to check; it keeps trying every 15 seconds.' },
        { q: 'Are allergens on the tickets?', a: 'Yes. Allergens and the guest’s note are on every ticket.' },
      ],
      related: ['waiter', 'ordering', 'till'],
    },

    waiter: {
      meta: {
        title: 'Waiter app and floor monitor for restaurants | tirumi',
        description:
          'The waiter’s phone shows food to carry, tables calling and bills to bring. A floor monitor shows every table at a glance. Sections per shift.',
      },
      name: 'Waiter app and floor monitor',
      cardLine: 'What needs each waiter now, every table at a glance',
      eyebrow: 'Waiter app and floor monitor',
      h1: 'Know which table needs you before they wave',
      lede: 'Each waiter’s phone lists what needs them now: food to carry, a table calling, a bill to bring, and what each table owes. A floor monitor shows the whole room.',
      shot: {
        screen: 'waiter-01-attention',
        alt: 'Waiter’s phone with amounts owed, orders in the kitchen and cards for tables that need attention.',
        caption: 'The waiter’s phone: what needs attention',
      },
      feature: {
        kind: 'anatomy',
        h2: 'The whole room, in colours',
        intro: 'The floor monitor shows each table’s state, so whoever is free can see what needs doing.',
        shot: { screen: 'floor-02-crop', alt: 'Floor monitor cards: table 1 wants the bill, table 4 is calling, table 3 has food up, three tables are seated with orders in the kitchen.', caption: 'The floor monitor' },
        notes: [
          { title: 'Wants the bill', text: 'The guest asked for the bill from the phone.' },
          { title: 'Calling', text: 'The guest pressed Call Waiter, and how long ago.' },
          { title: 'Food up', text: 'Plates are ready at the pass for this table.' },
          { title: 'Seated', text: 'Guests are in, with what is still in the kitchen and who serves them.' },
        ],
      },
      pointsTitle: 'What waiters get',
      points: [
        { title: 'What needs me now', text: 'Ready plates, calls and bill requests, oldest first, with “I’m going” so two waiters don’t walk to the same table.' },
        { title: 'My tables', text: 'What each table ordered and owes. Record whether it paid in cash or on the card terminal.' },
        { title: 'Floor monitor', text: 'A screen at the pass shows every table: free, seated, food up, calling, wants the bill. Waiters act with their name and PIN.' },
        { title: 'Sections per shift', text: 'The manager assigns waiters to terrace, inside or garden for tonight, so alerts reach the right person.' },
        { title: 'Quick sign-in', text: 'Create a waiter in under a minute; a login card shows the address, username, password and PIN once.' },
        { title: 'Like an app', text: 'The waiter screen installs on the phone’s home screen.' },
      ],
      limitsTitle: 'Good to know',
      limits: [
        'Alerts on a locked phone are set up per venue, and each waiter must allow notifications on their phone.',
        'Sections are set per shift; if nobody is assigned, tables show “No waiter yet”.',
        'The card terminal is not connected; the waiter records the method, and the day report matches it.',
      ],
      faqTitle: 'Questions about the waiter app',
      faq: [
        { q: 'Do waiters need to install anything?', a: 'No. The waiter screen runs in the phone’s browser and can be added to the home screen like an app.' },
        { q: 'Will a waiter get alerts with the phone locked?', a: 'It can, but it takes setting up for your venue, and each waiter has to allow notifications on their phone. We do that with you during setup.' },
        { q: 'Can two waiters share a section?', a: 'Yes. The manager assigns waiters to sections for each shift.' },
        { q: 'How do waiters sign in?', a: 'With a username and password from a login card the owner creates; the floor monitor uses each waiter’s name and PIN.' },
      ],
      related: ['kitchen', 'ordering', 'analytics'],
    },

    analytics: {
      meta: {
        title: 'Restaurant analytics and daily report | tirumi',
        description:
          'Owner dashboard, why sales moved against last week, the daily report, dishes looked at but not ordered, waiter performance and an audit log.',
      },
      name: 'Owner dashboard and analytics',
      cardLine: 'What sold, what was only looked at, what to change',
      eyebrow: 'Owner dashboard and analytics',
      h1: 'See what sold, what was only looked at, and what to change',
      lede: 'The dashboard shows today’s takings, open tables and calls, and the three most useful things to do next. Analytics explains why sales moved against last week.',
      shot: {
        screen: 'admin-01-dashboard',
        alt: 'Owner dashboard: today’s revenue, orders, average order, tables seated, bill requests and three things to do next.',
        caption: 'The owner’s dashboard',
      },
      feature: {
        kind: 'gallery',
        h2: 'Answers, not just numbers',
        intro: 'Each screen says what changed and why, in plain sentences.',
        items: [
          {
            title: 'Why sales moved',
            text: 'Compared with last week, split into more tables, spend per table and party size.',
            shot: { screen: 'admin-02-why', alt: 'Analytics headline: net sales up 18% on last week, from 12% more tables and 5% more spend per table.', caption: 'Analytics' },
          },
          {
            title: 'What is worth acting on',
            text: 'Things to do, each with what it is worth in KM per week, and how the menu is doing.',
            shot: { screen: 'admin-04-tiles', alt: 'Menu intelligence tiles: worth acting on per week, what suggestions earn, menu shape and how many dishes have exact margins.', caption: 'Menu intelligence' },
          },
        ],
      },
      pointsTitle: 'What the owner sees',
      points: [
        { title: 'Why sales moved', text: 'Compared with last week by tables, spend per table and party size; by time of day, day and category.' },
        { title: 'Daily report', text: 'Sales by payment method, what is still owed, and closing the day against the cash drawer and the card terminal.' },
        { title: 'Looked at, not ordered', text: 'Dishes guests opened but never ordered, in KM per week, with what to try: a new photo, a better description, a price check.' },
        { title: 'What suggestions earned', text: 'How often each suggestion is shown, taken and paid, compared with tables that were shown none.' },
        { title: 'Waiter performance', text: 'Each waiter’s tables, sales, speed and guest ratings.' },
        { title: 'Audit log and accounts', text: 'Who cancelled, refunded, reprinted or changed what, and when. One owner login can see several venues.' },
      ],
      limitsTitle: 'Good to know',
      limits: [
        'tirumi is not connected to your till, so every figure covers orders placed through tirumi, not sales rung only into the till.',
        'Margins and the star / puzzle / dog view are estimates until you enter a food cost for each dish.',
        'The prep forecast needs several weeks of sales before it is useful.',
        '“What the app earned” is an upper bound unless you switch on the comparison group (holdout); with fewer than 100 orders per side it says the result is not reliable.',
      ],
      faqTitle: 'Questions about analytics',
      faq: [
        { q: 'Does it include sales from my till?', a: 'No. tirumi is not connected to tills yet, so its reports cover orders placed through tirumi.' },
        { q: 'Can I see two venues together?', a: 'Yes. One owner login sees all venues side by side; each venue’s staff see only their own.' },
        { q: 'Can I close the day in tirumi?', a: 'Yes. The daily report matches what staff recorded against the cash drawer and the terminal batch.' },
        { q: 'Who can change things, and is it recorded?', a: 'The owner appoints managers, and every cancel, refund note, reprint and change is written to an audit log that cannot be edited.' },
      ],
      related: ['waiter', 'till', 'digital-menu'],
    },

    reservations: {
      meta: {
        title: 'Online table reservations for restaurants | tirumi',
        description:
          'Guests request a table online; you confirm, decline or propose another time. The guest sees the answer on a private page, and by WhatsApp if you set it up.',
      },
      name: 'Reservations',
      cardLine: 'Booking requests you confirm or decline',
      eyebrow: 'Reservations',
      h1: 'Table requests you answer in seconds',
      lede: 'Guests pick a day, a time and a party size and leave a name and phone number. You confirm, decline or propose another time. A request stays a request until a person answers.',
      shot: {
        screen: 'guest-16-reserve',
        alt: 'Booking page on a phone: choose the day, the time and the number of guests.',
        caption: 'Booking a table: day, time, party size',
      },
      feature: {
        kind: 'steps',
        h2: 'A request, an answer, a table',
        intro: 'Nothing is booked until a person at your venue says yes.',
        steps: [
          { title: 'The guest asks', text: 'Day, time and party size, a name and a phone number. No account.' },
          { title: 'You answer', text: 'Confirm, decline or propose another time from the reservations desk.' },
          { title: 'The guest sees it', text: 'On their own booking page within seconds, and by WhatsApp if you set it up.' },
          { title: 'Plans change', text: 'The guest can add it to a calendar and cancel until the time.' },
        ],
      },
      pointsTitle: 'How it works',
      points: [
        { title: 'Your rules', text: 'First and last booking time, the largest group, and how much notice you need.' },
        { title: 'You decide', text: 'Requests wait in the reservations desk; confirm, decline or propose another time.' },
        { title: 'The guest’s own page', text: 'The guest sees your answer on a private link, can add it to a calendar, and can cancel until the time.' },
        { title: 'Tell the guest from your phone', text: 'One tap opens WhatsApp, Viber or a text message on your own phone, free and with no setup.' },
        { title: 'Automatic WhatsApp messages', text: '“Received”, “confirmed”, “declined” and “cancelled”, in the guest’s language, from your own WhatsApp Business number.' },
      ],
      second: {
        h2: 'The reservations desk',
        text: 'Requests waiting for an answer, and tonight’s bookings, in one list.',
        shot: {
          screen: 'admin-12-reservations',
          alt: 'Reservations desk with requests waiting for an answer, each with Confirm and Decline buttons.',
          caption: 'The reservations desk',
        },
      },
      limitsTitle: 'Good to know',
      limits: [
        'Automatic WhatsApp messages need a Meta business account, your own WhatsApp number and a card for Meta’s per-message fees.',
        'Guests without WhatsApp get no automatic message, but they always see the answer on their booking page.',
        'Reservations are requests until you answer them; tirumi does not confirm on its own.',
      ],
      faqTitle: 'Questions about reservations',
      faq: [
        { q: 'Does the guest need an account?', a: 'No. A name and a phone number are enough.' },
        { q: 'Does tirumi confirm bookings automatically?', a: 'No. A person confirms, declines or proposes another time.' },
        { q: 'How does the guest learn the answer?', a: 'On a private booking page that updates within seconds, and by WhatsApp if you set it up or tap “tell the guest”.' },
        { q: 'Can I switch reservations off?', a: 'Yes, at any time, in the service settings.' },
      ],
      related: ['website', 'analytics', 'digital-menu'],
    },

    website: {
      meta: {
        title: 'Restaurant website with a page for every dish | tirumi',
        description:
          'Your menu becomes a fast website at your own domain: a page for every dish in three languages, with structured data search engines and AI assistants can read.',
      },
      name: 'Website and search',
      cardLine: 'Your own site, a page for every dish',
      eyebrow: 'Website and search',
      h1: 'Your menu, as a website people and search engines can read',
      lede: 'tirumi publishes your home page, menu, every category, every dish and the booking page as real HTML at your own domain, in three languages.',
      shot: {
        screen: 'guest-05-dish-detail',
        alt: 'A dish page on a phone: a large picture area, description, allergens, portion and price.',
        caption: 'Every dish has its own page and address',
      },
      feature: {
        kind: 'pages',
        h2: 'What gets published from your menu',
        intro: 'Each page is real HTML at its own address, in Bosnian, English and Arabic.',
        items: [
          { title: 'Home page', text: 'Who you are, where, and how to book.' },
          { title: 'The menu', text: 'Every category on its own page.' },
          { title: 'Every dish', text: 'A page per dish, with photo, allergens and price.' },
          { title: 'Booking page', text: 'When reservations are on.' },
          { title: 'For machines', text: 'A sitemap, structured data and an llms.txt file.' },
        ],
        note: 'Built ahead of time from the same menu your guests order from.',
      },
      pointsTitle: 'What you get',
      points: [
        { title: 'A page for every dish', text: 'Each dish has its own address to share, in Bosnian, English and Arabic.' },
        { title: 'Your own domain', text: 'The site answers at your venue’s domain, not ours.' },
        { title: 'Readable by machines', text: 'Structured data for the restaurant, the menu, questions and answers, and reservations, plus a sitemap.' },
        { title: 'Ready for AI assistants', text: 'Plain HTML and an llms.txt file, so assistants that do not run JavaScript can still read the menu.' },
        { title: 'Fast on a phone', text: 'Pages are built ahead of time, so they open quickly on a mobile connection.' },
      ],
      limitsTitle: 'Good to know',
      limits: [
        'You need a domain of your own for the site to answer at.',
        'Turning reservations or menu-only mode on or off updates the published site when it is rebuilt, which we set up per venue.',
        'No site can promise a ranking. A new domain takes months to be found.',
      ],
      faqTitle: 'Questions about the website',
      faq: [
        { q: 'Do I need a separate website?', a: 'No. tirumi builds one from your menu. If you already have a site, link to the menu from it.' },
        { q: 'Will I rank first on Google?', a: 'Nobody can promise that. tirumi gives search engines and AI assistants clean, readable pages; ranking takes time and depends on much more.' },
        { q: 'Does it work with my own domain?', a: 'Yes. The site answers at your venue’s own domain.' },
      ],
      related: ['digital-menu', 'languages', 'reservations'],
    },

    till: {
      meta: {
        title: 'Works with your till and fiscal printer | tirumi',
        description:
          'tirumi works beside your till and certified fiscal device. It does not issue fiscal receipts. What it records, what the law says, and what is planned.',
      },
      name: 'Till and fiscal printer',
      cardLine: 'Beside your till, honestly explained',
      eyebrow: 'Till and fiscal printer',
      h1: 'Your till and fiscal printer stay. tirumi works beside them.',
      lede: 'tirumi takes orders and sends them to your kitchen, bar and waiters. It is not a till and not a fiscal device: every sale still goes through your own certified fiscal device, as the law requires.',
      shot: {
        screen: 'admin-11-cash',
        alt: 'Two orders in the orders list. Each shows the table, what it owes, cash or terminal, and a Mark fiscalized button for staff.',
        caption: 'Orders: staff record cash or terminal, then press “Mark fiscalized” once the sale is rung up',
      },
      feature: {
        kind: 'flow',
        h2: 'Who does what in a sale today',
        intro: 'tirumi handles the order. Your own till and fiscal device handle the sale, as the law requires.',
        laneTirumi: 'tirumi',
        laneYours: 'Your till and fiscal device',
        steps: [
          { who: 'tirumi', title: 'The guest orders', text: 'From the phone at the table.' },
          { who: 'tirumi', title: 'Kitchen, bar and waiter see it', text: 'On their screens, the moment it is sent.' },
          { who: 'yours', title: 'The sale is rung up', text: 'Staff ring it into your till; your fiscal device prints the receipt.' },
          { who: 'tirumi', title: 'Marked as rung up', text: 'Staff mark the order; the daily report shows what is still missing.' },
        ],
        planned: 'Planned, not built: sending paid orders to your fiscal printer automatically.',
        shot: { screen: 'admin-03-flag', alt: 'Daily report with a warning: 12 orders not yet marked fiscalized, ring them into the POS, then mark them under Orders.', caption: 'The daily report flags orders not yet marked' },
      },
      pointsTitle: 'What tirumi does today',
      points: [
        { title: 'Does not issue receipts', text: 'tirumi issues no fiscal receipts and must not be shown to an inspector as a fiscal system.' },
        { title: 'Records that it was rung up', text: 'Staff mark each order as fiscalized and can note the receipt number from your fiscal device.' },
        { title: 'Flags what is missing', text: 'The daily report shows how many orders are not yet marked as rung up on the fiscal device.' },
        { title: 'Records the card terminal', text: 'The waiter marks “card terminal” or “cash”, so the terminal batch can be matched to orders.' },
      ],
      sections: [
        {
          h2: 'What we are working on',
          paras: [
            'Planned, not built: sending paid orders straight to an existing certified fiscal printer and writing the receipt number back, starting with printers whose makers publish integration drivers. Under the new FBiH law we plan to connect to an approved fiscal system, not to become one.',
            'We will say so on this page when it works at a real venue, and not before.',
          ],
        },
        {
          h2: 'What the law says (Federation of BiH)',
          paras: [
            'Today the Law on Fiscal Systems (Official Gazette of FBiH 81/09) applies: every sale, whatever the payment method, goes through a certified fiscal device, and the guest gets a printed fiscal receipt even if they do not ask for one.',
            'The new Law on Fiscalization of Transactions (Official Gazette of FBiH 9/26, published 4 February 2026) must start to apply by August 2027 at the latest. Its bylaws were reported still not adopted in September 2026. Under it, software that issues receipts needs an approved, registered supplier. The law may also require a venue to register other systems that talk to its fiscal software; the details are still being set by bylaws.',
            'Republika Srpska and Brčko District have their own rules, which this page does not cover. This is a summary, not legal advice; reviewed 29 November 2026.',
          ],
        },
      ],
      limitsTitle: 'Good to know',
      limits: [
        'tirumi is not a fiscal device and issues no fiscal receipts.',
        'There is no till (POS) integration today; staff ring sales into the till as usual.',
        'The card terminal is not connected; payments on it are recorded by hand.',
        'Refunds in tirumi are records only; the refund itself happens on your terminal or till.',
      ],
      faqTitle: 'Questions about tills and fiscalization',
      faq: [
        { q: 'Does tirumi issue fiscal receipts?', a: 'No. Your certified fiscal device issues them. tirumi only stores the receipt number that staff record.' },
        { q: 'Do I have to change my till?', a: 'No. tirumi works beside the till and fiscal device you already have.' },
        { q: 'Will orders appear in my till automatically?', a: 'Not today. A direct link to fiscal printers is planned; until then staff ring sales into the till as usual.' },
        { q: 'Does the new fiscal law affect tirumi?', a: 'The new FBiH law regulates software that issues receipts, and tirumi does not issue receipts. The law may also require your venue to register systems that talk to its fiscal software; the details are still being set by bylaws. Ask your accountant about your venue.' },
      ],
      related: ['analytics', 'waiter', 'kitchen'],
    },
  },

  demo: {
    meta: {
      title: 'See tirumi working: the demo restaurant | tirumi',
      description:
        'Casa Demo is a fictional restaurant that runs the whole product: guest phone, kitchen display, waiter phone and owner dashboard. Book a walkthrough.',
    },
    name: 'Demo',
    eyebrow: 'Demo',
    h1: 'A whole service, from the guest’s phone to your dashboard',
    lede: 'Casa Demo is a fictional restaurant with sample data that runs the full product. An order placed on the guest’s phone appears on the kitchen screen a moment later.',
    pairs: [
      {
        caption: 'The guest’s phone and the kitchen display',
        a: { screen: 'guest-11-order-tracking', alt: 'The guest’s phone showing the table’s tab and the order’s progress.', caption: 'Guest' },
        b: { screen: 'kitchen-01-board', alt: 'The kitchen display with new, preparing and ready tickets.', caption: 'Kitchen' },
      },
      {
        caption: 'The waiter’s phone and the owner’s dashboard',
        a: { screen: 'waiter-01-attention', alt: 'The waiter’s phone listing tables that need attention.', caption: 'Waiter' },
        b: { screen: 'admin-01-dashboard', alt: 'The owner’s dashboard with today’s revenue, orders, tables and things to do next.', caption: 'Owner' },
      },
    ],
    tryTitle: 'What the demo shows',
    tryList: [
      'Scan the table code and order as a guest, with a note for the kitchen',
      'Watch the ticket arrive on the kitchen and bar screens and mark it ready',
      'Call the waiter and ask for the bill, and see it on the waiter’s phone',
      'Open the owner’s dashboard, daily report and menu intelligence',
      'Switch the menu to Bosnian or Arabic',
    ],
    howTitle: 'How to see it',
    howParas: [
      'Book a demo: we show you the whole system, on your phone and ours, in about 20 minutes, on a video call or in person in Sarajevo.',
      'The demo runs in the browser with sample data; nothing you do in it reaches a real kitchen.',
    ],
    cta: 'Book a walkthrough',
  },

  contact: {
    meta: {
      title: 'Book a demo of tirumi for your café or restaurant',
      description:
        'Tell us about your venue and we will show you the whole system in about 20 minutes: ordering, kitchen screen, waiter alerts and the owner dashboard.',
    },
    name: 'Book a demo',
    eyebrow: 'Book a demo',
    h1: 'Book a demo',
    lede: 'Tell us a little about your venue. We reply within one working day, then show you the whole system, on your phone and ours, in about 20 minutes: on a video call or in person in Sarajevo.',
    form: {
      name: 'Your name',
      venue: 'Venue name',
      city: 'City',
      email: 'Email',
      phone: 'Phone',
      phoneHint: 'Optional. We call only if you ask us to.',
      venueType: 'Type of venue',
      venueTypes: [
        { value: 'cafe-bar', label: 'Café or bar' },
        { value: 'restaurant', label: 'Restaurant' },
        { value: 'hotel', label: 'Hotel restaurant or bar' },
        { value: 'beach-bar', label: 'Beach or terrace bar' },
        { value: 'other', label: 'Something else' },
      ],
      message: 'What would you like to see?',
      messageHint: 'Optional. For example: number of tables, your till, languages your guests speak.',
      heard: 'How did you hear about us?',
      heardOptions: [
        { value: 'google', label: 'Google or another search engine' },
        { value: 'ai-assistant', label: 'ChatGPT or another AI assistant' },
        { value: 'social', label: 'Facebook or Instagram' },
        { value: 'linkedin', label: 'LinkedIn' },
        { value: 'recommendation', label: 'A recommendation' },
        { value: 'saw-it', label: 'Saw it at a venue' },
        { value: 'other', label: 'Other' },
      ],
      choose: 'Choose one',
      consent: 'We use these details only to answer you and arrange the demo. See the privacy notice.',
      submit: 'Send request',
      required: 'required',
    },
    direct: {
      title: 'Prefer to talk directly?',
      text: 'Write or call Kerim, who built tirumi.',
      emailLabel: 'Email',
      phoneLabel: 'Phone',
    },
    next: {
      title: 'What happens next',
      steps: [
        'We reply within one working day to agree a time.',
        'On the call we show a full service and answer questions about your venue, your till and your guests.',
        'If it fits, we plan the setup together: menu, tables, QR codes, screens.',
      ],
    },
  },

  about: {
    meta: {
      title: 'About tirumi: built in Sarajevo for Balkan venues',
      description:
        'tirumi is built in Sarajevo by Horalix for cafés and restaurants in the Balkans. Who we are, how we work, and why the name.',
    },
    name: 'About',
    h1: 'Built in Sarajevo, for the way Balkan venues work',
    lede: 'tirumi is QR ordering, kitchen screens, waiter alerts and owner analytics in one system, made for cafés and restaurants in Bosnia and Herzegovina and the region.',
    sections: [
      {
        h2: 'Why the name',
        paras: [
          '“ti” is you, the guest. “mi” is we, the venue. tirumi sits between the two: the guest says what they want, and the venue hears it at once.',
        ],
      },
      {
        h2: 'Who builds it',
        paras: [
          'tirumi is built in Sarajevo by Kerim and the Horalix team. Ordering from the table is in daily use at a pilot café in Sarajevo.',
        ],
      },
      {
        h2: 'How we work',
        paras: [
          'We list only what the product does today. Where a feature needs a purchase or a setup step from you, we say so; where something is planned, we call it planned.',
          'We do not invent customers, numbers or reviews. The product screens on this site show Casa Demo, a fictional restaurant with sample data.',
          'On the law, we read the official texts and date what we write. Our summaries are not legal advice.',
        ],
      },
      {
        h2: 'Talk to us',
        paras: ['The quickest way to judge tirumi is to see a service run on it. Book a demo and we will show you.'],
      },
    ],
  },

  privacy: {
    meta: {
      title: 'Privacy notice for the tirumi website',
      description:
        'What the tirumi website collects (only what you send in the demo form), why, who processes it, how long we keep it, and your rights.',
    },
    name: 'Privacy',
    h1: 'Privacy notice',
    updated: 'Last updated 29 November 2026',
    lede: 'This notice covers this website. The tirumi product used in venues has its own privacy notice for guests.',
    sections: [
      {
        h2: 'Who is responsible',
        paras: [
          'Horalix d.o.o., Sarajevo, named on the imprint page, is responsible for this website. Contact: kerim@horalix.com.',
        ],
      },
      {
        h2: 'What we collect',
        paras: [
          'Only what you type into the “Book a demo” form: your name, venue, city, email, optionally a phone number and a message, the type of venue and how you heard about us.',
          'The site sets no cookies and runs no advertising or tracking scripts. The web host keeps standard server logs (such as IP address and time of the request) for security.',
        ],
      },
      {
        h2: 'Why we use it',
        paras: [
          'To answer your request and arrange a demo, which you asked for. We do not sell your details or use them for unrelated marketing.',
        ],
      },
      {
        h2: 'Who processes it',
        paras: [
          'The form is handled by our web host’s form service (Netlify), which forwards it to our email. Your details are stored there and in our mailbox.',
        ],
      },
      {
        h2: 'How long we keep it',
        paras: ['Up to 24 months after our last contact, unless you become a customer or ask us to delete it sooner.'],
      },
      {
        h2: 'Your rights',
        paras: [
          'You can ask to see, correct or delete your details, or object to their use, by writing to kerim@horalix.com. In Bosnia and Herzegovina you can also complain to the Personal Data Protection Agency (AZLP).',
        ],
      },
    ],
  },

  imprint: {
    meta: {
      title: 'Imprint: company details of tirumi',
      description:
        'Who publishes the tirumi website: Horalix d.o.o., Sarajevo, Bosnia and Herzegovina, and how to reach us by email and phone.',
    },
    name: 'Imprint',
    h1: 'Imprint',
    lede: 'This website is published by Horalix d.o.o., Sarajevo.',
    fields: [
      { label: 'Product', value: 'tirumi' },
      { label: 'Company', value: 'Horalix d.o.o.' },
      { label: 'Based in', value: 'Sarajevo, Bosnia and Herzegovina' },
      { label: 'Contact', value: 'Kerim, kerim@horalix.com, +387 62 340 020' },
    ],
    sections: [
      {
        h2: 'About the content',
        paras: [
          'Product screens show Casa Demo, a fictional restaurant with sample data. The 3D table scene is a generated render; its QR code does not scan.',
          'Summaries of the law on this site are not legal advice.',
        ],
      },
    ],
  },

  thanks: {
    meta: {
      title: 'Thank you: your demo request is in | tirumi',
      description: 'Your demo request reached us. We reply within one working day to agree a time for a 20-minute walkthrough of tirumi.',
    },
    name: 'Thank you',
    h1: 'Thank you, your request is in',
    text: 'We reply within one working day to agree a time for the demo. If it is urgent, call +387 62 340 020.',
    back: 'Back to the home page',
  },

  'website-check': toolEn,
};
