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
        'Guests scan, order, call the waiter and ask for the bill. Kitchen, bar and waiters get each request on their own screen. Built in Sarajevo for Balkan venues.',
    },
    hero: {
      chip: 'QR ordering for cafés and restaurants',
      h1: ['Every table gets a ', 'menu', ' that listens.'],
      lede: 'Guests scan, order, call the waiter or ask for the bill. Your kitchen, bar and waiters get each request on their own screen, without anyone carrying it.',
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
        'Everything below is in the product today. Where something needs a purchase or a setup step on your side, it says so. Items marked new are built and in the demo, but not yet in daily use at a venue.',
      legendLive: 'Works out of the box',
      legendSetup: 'New, or needs something from you',
      groups: [
        {
          title: 'For guests',
          headline: 'Scan, order, call the waiter, ask for the bill.',
          items: [
            { text: 'Open the menu from the table’s QR code: no app, no account', route: 'digital-menu' },
            { text: 'Photos, allergens, diet tags, prep time and portion, as you enter them for each dish', route: 'digital-menu' },
            { text: 'Search the whole menu; sold-out dishes stay visible and labelled', route: 'digital-menu' },
            { text: 'Menu in Bosnian, English and Arabic (right to left)', route: 'languages' },
            { text: 'Order from the phone, with a note for the kitchen', route: 'ordering' },
            { text: 'Order to take away: pick a time today or a later day, pay when collecting', route: 'pickup', note: 'new' },
            { text: 'Options and extras on a dish: milk, size, “no onion”', route: 'digital-menu', note: 'new' },
            { text: 'Join a stamp card after ordering; see or delete own data', route: 'loyalty', note: 'new' },
            { text: 'Follow the order: received, preparing, ready, served', route: 'ordering' },
            { text: 'Call the waiter, ask for the bill, split the bill', route: 'ordering' },
            { text: 'Book a table online and see the answer on a private page', route: 'reservations' },
          ],
        },
        {
          title: 'For the kitchen and bar',
          headline: 'Each order on the right screen, without anyone carrying it.',
          items: [
            { text: 'Live kitchen display with table, waiting time, allergens and notes', route: 'kitchen' },
            { text: 'Kitchen and bar each see only their own items', route: 'kitchen' },
            { text: '“All day” count of every dish waiting, cooking and ready', route: 'kitchen' },
            { text: 'Mark dishes ready; undo a mis-tap within a time you set', route: 'kitchen' },
            { text: 'History and reprint; a clear Live / Offline signal', route: 'kitchen' },
            { text: 'Sell out a dish until the end of service, or count portions; open menus update without a reload', route: 'daily-menu', note: 'new' },
            { text: 'A ticket that does not print is retried, moved to a backup printer, or raised as an alert', route: 'print-safety', note: 'new' },
            { text: 'Tickets on an Epson or Star network printer', route: 'kitchen', note: 'printer bought separately' },
          ],
        },
        {
          title: 'For waiters and the floor',
          headline: 'Know which table needs you before they wave.',
          items: [
            { text: 'Waiter’s phone: food to carry, tables calling, bills to bring', route: 'waiter' },
            { text: 'Record how each table paid: cash or card terminal', route: 'waiter' },
            { text: 'Take orders on the phone; one bill and one shared cart per table', route: 'waiter-ordering', note: 'new' },
            { text: 'Take payment at the table: whole, split, cash or terminal', route: 'waiter-ordering', note: 'new' },
            { text: 'Take-away list at the counter: ready, take payment, collected', route: 'pickup', note: 'new' },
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
            { text: 'Menu times and a daily menu with a price for the day, published to your website', route: 'daily-menu', note: 'new' },
            { text: 'Recipes, goods in, counts, write-offs and food cost; CSV files for your accountant', route: 'stock', note: 'new' },
            { text: 'Guest list, stamp card, discount codes and campaigns', route: 'loyalty', note: 'new' },
            { text: 'Payments: split, void and discount with a reason, shifts, shift report (X) and day-close report (Z), not fiscal', route: 'till-basics', note: 'new' },
            { text: 'Waiter performance, staff accounts and an audit log', route: 'analytics' },
            { text: 'Two or more venues under one owner login', route: 'analytics' },
          ],
        },
        {
          title: 'Setup and hardware',
          headline: 'Phones and tablets you have, QR codes you print.',
          items: [
            { text: 'Import your menu from Excel, CSV, your till’s item export, a PDF or text', route: 'onboarding', note: 'new' },
            { text: 'A “Get ready to open” checklist, and a switch for each feature', route: 'onboarding', note: 'new' },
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
            { text: 'Open till API and a venue agent for tills on a PC', route: 'connections', note: 'new' },
            { text: 'Fiscal connections for Croatia, Serbia and Republika Srpska', route: 'connections', note: 'test mode only' },
            { text: 'A link to Tring fiscal printers in the Federation of BiH', route: 'connections', note: 'built, locked until a written tax opinion' },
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
      text: 'The guest’s phone picks the language, or the guest switches by hand. Arabic reads right to left. You write the menu once; tirumi can fill in the other languages by machine translation, and does not overwrite a line a person has edited.',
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
      text: 'tirumi is not a fiscal device. Orders go to your kitchen, bar and waiters; the sale is still rung up on your own certified fiscal device, as today.',
      points: [
        'tirumi does not issue fiscal receipts.',
        'Staff ring up each sale on your fiscal device when the guest pays and note it in tirumi; the daily report lists any order with no receipt number, so it is checked the same day.',
        'An open till API is new and not yet connected at any venue, so tirumi’s reports cover orders placed through tirumi.',
      ],
      link: 'How tirumi works with your till and fiscal printer',
    },
    fiscal: {
      eyebrow: 'Fiscalization, explained',
      h2: 'The new fiscal law in the Federation of BiH, in four facts',
      intro: 'Owners often ask us about the new law. Here is what the text says today, briefly.',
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
          a: 'Not yet at any venue. An open till API and a venue agent are new: built, and tried in test mode. Until a till is connected, staff ring orders into the till as usual, and tirumi’s reports cover orders placed through tirumi.',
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
          a: 'No delivery and no card payment on the guest’s phone. Dish options, waiter ordering, the stamp card, the daily menu, payments and shifts, take-away, stock and recipes, menu import, print safety and fiscal connections are new: built and in the demo, not yet in daily use at a venue. Campaign messages send nothing until you connect WhatsApp or e-mail and a lawyer has reviewed the consent texts.',
        },
        {
          q: 'Does tirumi replace my till?',
          a: 'No. It has payments and shifts (new): a check per table, split bills, voids and discounts with a reason, shifts, the cash drawer, and a shift report (X) and day-close report (Z), not fiscal; and stock and recipes (new) for your own control. It is not a fiscal device: in BiH every sale still goes through your certified fiscal device, and tirumi’s day-close report is an internal report, not a fiscal one.',
        },
        {
          q: 'How much does it cost?',
          a: 'Prices are not published yet. Book a demo and we will quote for your venue.',
        },
      ],
    },
    cta: {
      h2: 'Book a demo',
      text: 'We show you the whole system, on your phone and ours, in about 20 minutes, and answer your questions about your venue.',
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
          {
            title: 'Options and extras (new)',
            text: 'Milk, size and extras, each with its own price on the menu. A required choice must be made before the dish goes in the order, and the kitchen ticket shows what was chosen.',
            shot: { screen: 'guest-17-options', alt: 'A flat white on a phone: allergens, a required choice of milk with oat milk at 0.50 KM extra, and Add to order.', caption: 'Choosing the milk' },
          },
        ],
      },
      pointsTitle: 'What the menu does',
      points: [
        { title: 'No app, no account', text: 'The QR code opens the menu in any phone browser. The guest is asked for a name, nothing else.' },
        { title: 'Allergens and diet tags', text: 'Each dish shows its allergens, diet icons, prep time and portion, so fewer guests have to ask.' },
        { title: 'Search everything', text: 'A guest who wants “water” or “baklava” finds it without guessing the category. Sold-out dishes stay visible, labelled.' },
        { title: 'Featured dishes, offers and combos', text: 'Pin what you want to sell, run a sale price for a time window, mark what is new, and build combos, each with its own price on the menu.' },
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
        'Options and extras on a dish (milk, size, “no onion”) are new: built and in the demo, not yet in daily use at a venue.',
        'With a single QR code for the whole venue, the guest types the table number; codes per table avoid that.',
        'Prices on the TV board are shown as plain numbers, without the currency.',
        'Allergens and diet tags show what you enter; the menu asks guests with an allergy to tell the waiter.',
      ],
      faqTitle: 'Questions about the digital menu',
      faq: [
        { q: 'Does the guest need an app or an account?', a: 'No. The menu opens in the phone’s browser from the QR code, and the only question is the guest’s name.' },
        { q: 'Can I show allergens?', a: 'Yes. Every dish can list its allergens, and they also appear on the kitchen tickets.' },
        { q: 'How do I mark a dish as sold out?', a: 'One tap in the menu editor. The dish stays on the menu, labelled sold out, so guests are not surprised. New: the kitchen can sell a dish out until the end of service, or count its portions.' },
        { q: 'Can guests choose oat milk or leave out the onion?', a: 'Yes, with dish options (new): required and optional choices, each with its own price on the menu, shown on the kitchen ticket.' },
        { q: 'Can I run a lunch deal or a happy hour?', a: 'Yes. Set a sale price with a start and end time; the menu shows the old and the new price while it runs.' },
        { q: 'Do I need a printer for the QR codes?', a: 'Any printer will do. tirumi makes a printable sheet with one code per table, or one code for the door.' },
      ],
      related: ['languages', 'ordering', 'daily-menu'],
    },

    languages: {
      meta: {
        title: 'Menu in Bosnian, English and Arabic | tirumi',
        description:
          'One menu in Bosnian, English and Arabic, right to left. The guest’s phone picks the language; machine translation fills gaps and does not overwrite your edits.',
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
        intro: 'The same table, the same dishes and the same prices (demo restaurant, sample data). Only the language changes, and Arabic mirrors right to left.',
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
        { title: 'Your edits stay', text: 'A line a person has corrected is not overwritten by the next machine translation.' },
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
        intro: 'What the guest does, and where it lands (demo restaurant, sample data).',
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
        'No delivery. Take-away with a pickup time is new and has its own page.',
        'Dish options, the table’s shared cart and “another round” are new: built and in the demo, not yet in daily use at a venue.',
        'A phone left idle for three hours can no longer order to that table, so an old link cannot reach someone else’s table.',
      ],
      faqTitle: 'Questions about ordering',
      faq: [
        { q: 'Do waiters still take orders?', a: 'Yes, whenever guests prefer. New: waiters can take orders on their own phone, onto the same bill as the guests’ orders.' },
        { q: 'Can friends at one table order together?', a: 'Yes (new). Everyone adds dishes on their own phone into the table’s shared cart, and it goes to the kitchen once.' },
        { q: 'Can a guest pay by card on the phone?', a: 'Not today. Guests ask for the bill from the phone and pay at the table in cash or on your card terminal.' },
        { q: 'What if a guest orders by mistake?', a: 'A removed dish can be undone in the cart, and staff can cancel an order with a recorded reason.' },
        { q: 'Can I pause ordering when the kitchen is full?', a: 'Yes. Turn ordering off and the menu stays visible with a short explanation. You can also tell the system the kitchen is running late.' },
        { q: 'Can guests at one table split the bill?', a: 'Yes. They can divide the tab between them from the phone.' },
      ],
      related: ['waiter-ordering', 'kitchen', 'digital-menu'],
    },

    kitchen: {
      meta: {
        title: 'Kitchen display and bar screen for restaurants | tirumi',
        description:
          'Orders appear on the right kitchen or bar screen, without anyone carrying them, with table, waiting time, allergens and notes. Network ticket printers optional.',
      },
      name: 'Kitchen and bar display',
      cardLine: 'Tickets on the right screen, with allergens',
      eyebrow: 'Kitchen and bar display',
      h1: 'Each order on the right screen, without anyone carrying it',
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
        shot: { screen: 'kitchen-01-ticket', alt: 'One kitchen ticket for table 11: garden section, order 011, a red late marker of 17 minutes, dishes with allergen warnings and Ready buttons.', caption: 'One ticket on the kitchen display' },
        notes: [
          { title: 'Table, section and order', text: 'Table 11 in the garden, order #011, and the waiter it belongs to.' },
          { title: 'Time, red when late', text: 'How long the order has been cooking. Late tickets turn red.' },
          { title: 'Allergens on every line', text: 'Each dish shows the allergens you entered for it, as a reminder at the pass; staff still check with the guest.' },
          { title: 'One tap per dish', text: 'Mark dishes ready one by one, or the whole ticket at once.' },
        ],
      },
      pointsTitle: 'What the kitchen gets',
      points: [
        { title: 'Live tickets', text: 'Each ticket shows the table, how long it has waited, allergens and the guest’s note. Calls and bill requests sit on top.' },
        { title: 'Stations', text: 'Kitchen and bar each see only their own items. A burger-and-drink combo goes half to each.' },
        { title: '“All day” count', text: 'How many of each dish are waiting, cooking and ready right now.' },
        { title: 'Mark and undo', text: 'Cooks mark dishes ready; a mis-tap can be undone within a time you set (90 seconds by default).' },
        { title: 'History, reprint and print safety', text: 'See what was served today and reprint a ticket. New: a ticket that does not print is retried, moved to a backup printer or shown as an alert until someone acts.' },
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
        'Printed tickets need a network printer (Epson Server Direct Print or Star CloudPRNT, 80 or 58 mm), bought separately; we priced suitable models at about 500 to 700 KM each (shop prices, October 2026; VAT status not stated by the shops).',
        'Without a network printer, a tablet with a Bluetooth or USB printer can print, but it must stay on with the kitchen screen open.',
        'A printer that is off or out of paper cannot print. Print safety (new) tries again, moves the ticket to a backup printer or raises an alert on every staff screen; the screen stays the source of truth.',
        'New, in the demo and not yet in daily use at a venue: dish options under each line, selling a dish out from the kitchen screen, print safety, and take-away tickets marked PICKUP with the time and name.',
      ],
      faqTitle: 'Questions about the kitchen display',
      faq: [
        { q: 'What screen do I need?', a: 'Any tablet or screen with a web browser. Nothing to install.' },
        { q: 'Do I need a printer?', a: 'No. The screen works on its own. If you want paper tickets, add an Epson or Star network printer.' },
        { q: 'Does the bar get its own screen?', a: 'Yes. Each station sees only its own items, and a combo is split between kitchen and bar.' },
        { q: 'What happens if the internet drops?', a: 'The screen says it is reconnecting or offline, so staff know to check; it keeps trying every 15 seconds.' },
        { q: 'Are allergens on the tickets?', a: 'Yes. Allergens and the guest’s note are on every ticket.' },
        { q: 'Can the kitchen mark a dish sold out?', a: 'Yes (new). From the kitchen screen, until the end of service, the day or tomorrow, or by counting portions. Guests’ open menus show it without a reload.' },
        { q: 'What if a ticket does not print?', a: 'New: it is tried again or moved to a backup printer if you set one. If nothing prints it, the kitchen display, the waiters’ phones and the admin show an alert until someone reprints it or marks it handled.' },
      ],
      related: ['print-safety', 'waiter', 'daily-menu'],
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
        { title: 'Quick sign-in', text: 'Create a waiter in a few steps; a login card shows the address, username, password and PIN once.' },
        { title: 'Like an app', text: 'The waiter screen installs on the phone’s home screen.' },
      ],
      limitsTitle: 'Good to know',
      limits: [
        'Alerts on a locked phone are set up per venue, and each waiter must allow notifications on their phone.',
        'Sections are set per shift; if nobody is assigned, tables show “No waiter yet”.',
        'The card terminal is not connected; the waiter records the method, and the day report matches it.',
        'Taking orders and payment on the waiter’s phone is new: built and in the demo, not yet in daily use at a venue.',
      ],
      faqTitle: 'Questions about the waiter app',
      faq: [
        { q: 'Do waiters need to install anything?', a: 'No. The waiter screen runs in the phone’s browser and can be added to the home screen like an app.' },
        { q: 'Will a waiter get alerts with the phone locked?', a: 'It can, but it takes setting up for your venue, and each waiter has to allow notifications on their phone. We do that with you during setup.' },
        { q: 'Can two waiters share a section?', a: 'Yes. The manager assigns waiters to sections for each shift.' },
        { q: 'How do waiters sign in?', a: 'With a username and password from a login card the owner creates; the floor monitor uses each waiter’s name and PIN.' },
        { q: 'Can waiters take orders on the phone?', a: 'Yes (new). They order from the table’s page on their phone, and it lands on the same bill as the guests’ orders.' },
      ],
      related: ['waiter-ordering', 'kitchen', 'ordering'],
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
            shot: { screen: 'admin-02-why', alt: 'Analytics headline in the demo restaurant (sample data): net sales against last week, split into tables, guests per table, items and spend.', caption: 'Analytics' },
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
        { title: 'Waiter performance', text: 'Each waiter’s tables, sales, speed and guest ratings. Tell your staff what is recorded about them.' },
        { title: 'Audit log and accounts', text: 'Who cancelled, refunded, reprinted or changed what, and when. One owner login can see several venues.' },
      ],
      limitsTitle: 'Good to know',
      limits: [
        'No till is connected to tirumi at a venue yet (the till API is new), so every figure covers orders placed through tirumi, not sales rung only into the till.',
        'Margins and the star / puzzle / dog view are estimates until you enter a food cost for each dish.',
        'The prep forecast needs several weeks of sales before it is useful.',
        '“What the app earned” is an upper bound unless you switch on the comparison group (holdout); with fewer than 100 orders per side it says the result is not reliable.',
      ],
      faqTitle: 'Questions about analytics',
      faq: [
        { q: 'Does it include sales from my till?', a: 'Not yet. No till is connected at a venue, so the reports cover orders placed through tirumi. The open till API is new.' },
        { q: 'Can I see two venues together?', a: 'Yes. One owner login sees all venues side by side; each venue’s staff see only their own.' },
        { q: 'Can I close the day in tirumi?', a: 'Yes. The daily report matches what staff recorded against the cash drawer and the terminal batch.' },
        { q: 'Who can change things, and is it recorded?', a: 'The owner appoints managers, and every cancel, refund note, reprint and change is written to an audit log that staff and managers cannot change.' },
      ],
      related: ['waiter', 'till-basics', 'loyalty'],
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
      h1: 'Table requests you answer with one tap',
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
          { title: 'The guest sees it', text: 'On their own booking page as soon as you answer, and by WhatsApp if you set it up.' },
          { title: 'Plans change', text: 'The guest can add it to a calendar and cancel until the time.' },
        ],
      },
      pointsTitle: 'How it works',
      points: [
        { title: 'Your rules', text: 'First and last booking time, the largest group, and how much notice you need.' },
        { title: 'You decide', text: 'Requests wait in the reservations desk; confirm, decline or propose another time.' },
        { title: 'The guest’s own page', text: 'The guest sees your answer on a private link, can add it to a calendar, and can cancel until the time.' },
        { title: 'Tell the guest from your phone', text: 'One tap opens WhatsApp, Viber or a text message on your own phone, with no setup; your usual phone tariff applies.' },
        { title: 'Automatic WhatsApp messages', text: '“Received”, “confirmed”, “declined” and “cancelled”, in the guest’s language, from your own WhatsApp Business number, to guests who booked with a WhatsApp number.' },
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
        'Guests without WhatsApp get no automatic message, but they see the answer on their booking page.',
        'Reservations are requests until you answer them; tirumi does not confirm on its own.',
      ],
      faqTitle: 'Questions about reservations',
      faq: [
        { q: 'Does the guest need an account?', a: 'No. A name and a phone number are enough.' },
        { q: 'Does tirumi confirm bookings automatically?', a: 'No. A person confirms, declines or proposes another time.' },
        { q: 'How does the guest learn the answer?', a: 'On a private booking page that updates by itself, and by WhatsApp if you set it up or tap “tell the guest”.' },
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
      lede: 'tirumi takes orders and sends them to your kitchen, bar and waiters. It is not a fiscal device: every sale still goes through your own certified fiscal device, as the law requires. Its new payments and shifts, and stock and recipes, take payment, close the day and follow your stock, but issue no fiscal receipts.',
      shot: {
        screen: 'admin-11-cash',
        alt: 'Two orders in the orders list. Each shows the table, what it owes, cash or terminal, and a Mark rung up button for staff.',
        caption: 'Orders: staff record cash or terminal, then press “Mark rung up” once the fiscal device has issued the receipt',
      },
      feature: {
        kind: 'flow',
        h2: 'Who does what in a sale today',
        intro: 'tirumi handles the order. Your own till and fiscal device handle the sale, as the law requires.',
        laneTirumi: 'tirumi',
        laneYours: 'Your till and fiscal device',
        steps: [
          { who: 'tirumi', title: 'The guest orders', text: 'From the phone at the table.' },
          { who: 'tirumi', title: 'Kitchen, bar and waiter see it', text: 'On their own screens, without anyone carrying it.' },
          { who: 'yours', title: 'The sale is rung up', text: 'Staff ring it into your till; your fiscal device prints the receipt.' },
          { who: 'tirumi', title: 'Marked as rung up', text: 'Staff mark the order and can note the receipt number; the daily report lists any order with no fiscal receipt noted.' },
        ],
        planned: 'New, test mode only: an open till API and fiscal connections. In the Federation of BiH the receipt always comes from your certified device.',
        shot: { screen: 'admin-03-flag', alt: 'Daily report with a warning that some orders have no fiscal receipt noted yet.', caption: 'The daily report lists orders with no fiscal receipt noted' },
      },
      pointsTitle: 'What tirumi does today',
      points: [
        { title: 'Does not issue receipts', text: 'tirumi issues no fiscal receipts and is not a fiscal system; present it to an inspector as an ordering system.' },
        { title: 'Records that it was rung up', text: 'Staff mark each order as rung up on the fiscal device and can note the receipt number.' },
        { title: 'Flags what to check', text: 'The daily report shows how many orders have no fiscal receipt noted yet, so each can be checked the same day.' },
        { title: 'Records the card terminal', text: 'The waiter marks “card terminal” or “cash”, so the terminal batch can be matched to orders.' },
      ],
      sections: [
        {
          h2: 'What we are working on',
          paras: [
            'New, and tried only in test mode: an open API that any till maker can connect to, and fiscal connections, which are switched off for every venue. In Serbia and Republika Srpska a connection hands a sale to the venue’s own approved fiscal system. For Croatia, where the venue’s till software fiscalizes each receipt with the venue’s own certificate, the connection is built for that, tested only against the Tax Administration’s test service, and switched off for every venue: tirumi sends nothing to the Tax Administration today. Under the new FBiH law we plan to connect to an approved fiscal system, not to become one.',
            'For the Federation of BiH, a link that would send each payment to a Tring fiscal printer, which then prints the receipt, is built from Tring’s published documents. It has not run on a Tring server or device, and it stays locked for every venue until the tax administration gives a written opinion that software may command a certified fiscal printer this way, and Tring’s terms are known. Until then the receipt comes from your certified device, rung up as today.',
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
        'No till (POS) is connected at a venue yet: the open till API and the fiscal connections are new and tried only in test mode. Staff ring sales into the till as usual.',
        'The card terminal is not connected; payments on it are recorded by hand.',
        'Refunds in tirumi are records only; the refund itself happens on your terminal or till.',
      ],
      faqTitle: 'Questions about tills and fiscalization',
      faq: [
        { q: 'Does tirumi issue fiscal receipts?', a: 'No. Your certified fiscal device issues them. tirumi only stores the receipt number that staff record.' },
        { q: 'Do I have to change my till?', a: 'No. tirumi works beside the till and fiscal device you already have.' },
        { q: 'Will orders appear in my till automatically?', a: 'Not yet at any venue. An open till API is built (new, tried in test mode); a till appears once its maker connects it. Until then staff ring sales into the till as usual.' },
        { q: 'Does the new fiscal law affect tirumi?', a: 'The new FBiH law regulates software that issues receipts, and tirumi does not issue receipts. The law may also require your venue to register systems that talk to its fiscal software; the details are still being set by bylaws. Ask your accountant about your venue.' },
      ],
      related: ['till-basics', 'connections', 'stock'],
    },

    'waiter-ordering': {
      meta: {
        title: 'Waiter ordering on the phone, one bill per table | tirumi',
        description:
          'Waiters take orders on their phone into the same bill as the guests’ own orders. One shared cart per table and another round in one tap. New, in the demo.',
      },
      name: 'Waiter ordering and the table’s bill',
      cardLine: 'Orders from the waiter’s phone, one bill per table',
      eyebrow: 'New · Waiter ordering',
      h1: 'The waiter’s phone takes the order. The table keeps one bill.',
      lede: 'Waiters take orders on their own phone, with the same menu, options and kitchen tickets as guests. Whatever a table orders, from any phone, lands on one bill. New: built and in the demo, not yet in daily use at a venue.',
      shot: {
        screen: 'waiter-04-order-pad',
        alt: 'The waiter’s order pad on a phone: quick keys for the most-ordered dishes, menu categories, the guests’ cart waiting and the round about to be sent.',
        caption: 'The waiter’s order pad at table 13',
      },
      feature: {
        kind: 'steps',
        h2: 'One table, from the first round to payment',
        intro: 'Guests and the waiter add to the same table, and the kitchen gets each round once (demo restaurant, sample data).',
        steps: [
          {
            title: 'The waiter takes the order',
            text: 'Quick keys for the dishes the venue sells most, the whole menu and options on each line. One tap sends the round.',
            shot: { screen: 'waiter-04-order-pad', alt: 'The order pad with quick keys and the round about to be sent.', caption: 'The order pad' },
          },
          {
            title: 'One bill for the table',
            text: 'Every round on one check, whoever placed it. The guests’ shared cart waits on the same screen until someone sends it.',
            shot: { screen: 'waiter-03-table-check', alt: 'Table 13 on the waiter’s phone: 84.50 KM to pay, the guests’ cart with four dishes, and the rounds already ordered.', caption: 'Table 13’s bill' },
          },
          {
            title: 'Payment at the table',
            text: 'The whole bill, by item, by guest, equally or an amount, in cash or on your card terminal.',
            shot: { screen: 'waiter-05-pay', alt: 'Taking payment for table 13 on the waiter’s phone: everything, by item, by guest, split equally or an amount; cash, card or other.', caption: 'Taking payment' },
          },
        ],
      },
      pointsTitle: 'What changes on the floor',
      points: [
        { title: 'Order pad on the phone', text: 'Quick keys for the most-ordered dishes, search and categories, options on each line and a note for the kitchen.' },
        { title: 'One bill per table', text: 'Guest orders and waiter orders land on the same check, so the table pays once.' },
        { title: 'The table’s shared cart', text: 'Friends add dishes on their own phones into one cart, each line with their name, and it reaches the kitchen once.' },
        { title: 'Another round', text: 'One tap puts the last round’s drinks back in the cart to check and send. Anything sold out is named, not dropped quietly.' },
        { title: 'Payment at the table', text: 'Take the whole bill or split it by item, by guest, equally or by amount, in cash or on the card terminal.' },
      ],
      limitsTitle: 'Good to know',
      limits: [
        'New: built, tested and in the demo, but not yet in daily use at a venue.',
        'Card payment on the guest’s phone stays off. Guests pay the waiter in cash or on your card terminal, which tirumi records but is not connected to.',
        'In BiH every sale still goes through your certified fiscal device; staff type its receipt number with the payment.',
        'A dish that has sold out is refused when the round is sent, and the waiter sees which one.',
      ],
      faqTitle: 'Questions about waiter ordering',
      faq: [
        { q: 'Can guests still order by themselves?', a: 'Yes. Guests and waiters add to the same table, and everything lands on one bill.' },
        { q: 'What is the shared cart?', a: 'Everyone at the table adds dishes on their own phone into one cart. Each line shows who added it, and the whole cart goes to the kitchen once, sent by a guest or by the waiter.' },
        { q: 'Can the waiter repeat the last round?', a: 'Yes. “Another round” puts the last round’s drinks back in the cart to check and send; a sold-out drink is named.' },
        { q: 'Is it in use at a venue?', a: 'Not yet. It is built, tested and in the demo. We will say so here when it runs at a real venue.' },
      ],
      related: ['waiter', 'ordering', 'till-basics'],
    },

    loyalty: {
      meta: {
        title: 'Stamp card, guest list and messages for cafés | tirumi',
        description:
          'Guests join a stamp card after they order, with a separate opt-in for offers. Rewards, discount codes, campaigns and a page where guests see their own data.',
      },
      name: 'Guest loyalty and messages',
      cardLine: 'Stamp card, discount codes, the guest’s own data page',
      eyebrow: 'New · Guest loyalty',
      h1: 'A stamp card guests join after they order, never before',
      lede: 'Once the order is sent, a guest can join your stamp card with a mobile number. Offers are a separate choice for each channel, unticked. You see who comes back; the guest can see, correct or delete what you keep. New: built and in the demo, not yet in daily use at a venue.',
      shot: {
        screen: 'guest-18-stamps-join',
        alt: 'After ordering, on a phone: collect stamps with a mobile number, and two unticked boxes for offers on WhatsApp and by e-mail.',
        caption: 'Joining the stamp card after the order',
      },
      feature: {
        kind: 'steps',
        h2: 'Join, confirm, collect',
        intro: 'Ordering works the same whether a guest joins or not (demo restaurant, sample data).',
        steps: [
          {
            title: 'Join after ordering',
            text: 'A mobile number, and one unticked box for each channel of offers. Joining the card signs nobody up for offers.',
            shot: { screen: 'guest-18-stamps-join', alt: 'The stamp card offer under a sent order, with a phone number field and unticked boxes.', caption: 'Join' },
          },
          {
            title: 'Confirm the number',
            text: 'The guest sends a short code to your WhatsApp Business number, which proves the number is theirs. Stamps start then.',
            shot: { screen: 'guest-19-stamps-joined', alt: 'Order sent, and a code the guest sends on WhatsApp to confirm the number.', caption: 'Confirm' },
          },
          {
            title: 'Their own page',
            text: 'Stamps, rewards and codes, what they agreed to, and buttons to correct, download or delete their data.',
            shot: { screen: 'guest-20-guest-page', alt: 'The guest’s own page: the stamp card, the messages they agreed to with switches, and their details.', caption: 'The guest’s page' },
          },
        ],
      },
      pointsTitle: 'What it does',
      points: [
        { title: 'Stamp card', text: 'Stamps on paid visits above a minimum you set, a reward you choose (a dish or an amount off) and a daily limit per phone.' },
        { title: 'Discount codes', text: 'Percent or amount off, with dates, a use limit and a minimum order. Staff apply them to the table’s bill.' },
        { title: 'Campaigns to those who agreed', text: 'Welcome, win-back and one-off messages to members who ticked that channel, with a held-out group so you can see the effect.' },
        { title: 'One review request for everyone', text: 'Every guest who rates the visit sees the same review link, whatever the rating. A low rating alerts you, so you can look into it.' },
        { title: 'The guest’s own data page', text: 'Guests see what you keep, correct it, download it, withdraw a consent or delete everything.' },
        { title: 'Masked in the admin', text: 'Phone numbers are masked in lists, and every export and deletion is written to the audit log.' },
      ],
      second: {
        h2: 'Your guests, in one place',
        text: 'Members, how often they come back, rewards redeemed, codes used, messages sent and data requests waiting for an answer.',
        shot: {
          screen: 'admin-23-guests',
          alt: 'The Guests overview: members, checks with a member, visits per member, rewards, codes used, messages, held-out guests and data requests.',
          caption: 'The Guests overview',
        },
      },
      limitsTitle: 'Good to know',
      limits: [
        'New: built and in the demo, not yet in daily use at a venue.',
        'Campaigns and offers send nothing until you connect a WhatsApp Business number or an e-mail sender and a lawyer has reviewed the consent texts, which are drafts today.',
        'Guests confirm their number on WhatsApp, so the stamp card needs your WhatsApp Business number connected.',
        'Your venue is responsible for its guests’ data and tirumi processes it for you; the agreement for that is a draft until a lawyer has reviewed it.',
      ],
      faqTitle: 'Questions about guest loyalty',
      faq: [
        { q: 'Do guests have to join to order?', a: 'No. Ordering works the same either way, and the card is offered only after an order is sent.' },
        { q: 'Does joining sign the guest up for offers?', a: 'No. Each channel of offers is its own unticked box, and withdrawing is as easy as agreeing.' },
        { q: 'Can I send a campaign today?', a: 'Not yet. Messages send nothing until you connect WhatsApp or e-mail and a lawyer has reviewed the consent texts.' },
        { q: 'Do you hide bad reviews?', a: 'No. Every guest who rates a visit sees the same review link. A low rating also alerts you privately, so you can look into it.' },
      ],
      related: ['ordering', 'analytics', 'till-basics'],
    },

    'daily-menu': {
      meta: {
        title: 'Daily menu, menu times and sold-out dishes | tirumi',
        description:
          'Breakfast, lunch and dinner by the clock, a daily menu with its own prices on your guest menu and website, and dishes sold out or counted by portion.',
      },
      name: 'Daily menu and sold-out',
      cardLine: 'Menu times, a daily menu, portions counted',
      eyebrow: 'New · Daily menu and sold-out',
      h1: 'The right menu at the right hour, and nothing you cannot serve',
      lede: 'Set breakfast, lunch and dinner times, publish today’s daily menu with a price for the day, and sell out a dish from the kitchen or count its portions. Guests’ open menus follow without a reload. New: built and in the demo, not yet in daily use at a venue.',
      shot: {
        screen: 'admin-29-daily-menu',
        alt: 'The daily menu editor: today’s date, published at 08:23, and the title in English and Bosnian.',
        caption: 'The daily menu editor',
      },
      feature: {
        kind: 'gallery',
        h2: 'Four ways the menu follows the day',
        intro: 'Each one changes what guests can order, on their phones and on your website.',
        items: [
          {
            title: 'Menu times',
            text: 'Breakfast, lunch and dinner each sell on the days and hours you set, by the restaurant’s clock.',
            shot: { screen: 'admin-28-times-panel', alt: 'Menu times: breakfast on now until 11:30, lunch 11:30 to 16:00, dinner 16:00 to 23:00, each with a switch.', caption: 'Menu times' },
          },
          {
            title: 'Sold out from the kitchen',
            text: 'One tap stops orders for a dish until the end of service, the end of the day or tomorrow, or until you switch it back.',
            shot: { screen: 'kitchen-05-sold-out-panel', alt: 'The kitchen’s sold-out sheet: dishes by category, each with an 86 button, and one counted dish with 19 left.', caption: 'The kitchen’s sold-out sheet' },
          },
          {
            title: 'Counted portions',
            text: 'Set how many portions you have. Each order takes one off, and at zero the dish sells out by itself.',
            shot: { screen: 'admin-30-stock-panel', alt: 'Stock list: mezze breakfast with 19 left, burger combo low with 3 left, chocolate lava cake sold out, raspberry mojito sold out until switched back.', caption: 'Counted and sold-out dishes' },
          },
          {
            title: 'A price for the day',
            text: 'Give a dish on the daily menu its own price for today. Guests see it and are charged it that day; the next day the menu price is back.',
            shot: { screen: 'admin-29-day-price-panel', alt: 'The daily menu’s three dishes, each with a price for today next to its menu price: soup 6.50 instead of 8.50 KM, risotto 13.50 instead of 17.00 KM, crème brûlée 8.00 instead of 10.50 KM.', caption: 'Prices for today' },
          },
        ],
      },
      pointsTitle: 'What it does',
      points: [
        { title: 'Menu times', text: 'Each dish can belong to breakfast, lunch or dinner. A dish with no menu time sells whenever you are open.' },
        { title: 'Daily menu', text: 'Pick today’s dishes, give each a price for the day if you want, and publish them: they show at the top of the guest menu and on your website, all day.' },
        { title: 'Sold out until…', text: 'From the kitchen screen or the waiter’s phone: until the end of service, the day, tomorrow, or until you switch it back.' },
        { title: 'Portion counting', text: 'Each order takes a portion off; at zero the dish sells out. The count can reset every day or every service.' },
        { title: 'Portions come back', text: 'If an order is cancelled before the kitchen starts it, its portions go back on the count.' },
      ],
      limitsTitle: 'Good to know',
      limits: [
        'New: built and in the demo, not yet in daily use at a venue.',
        'A price for the day applies only on the day the daily menu is published for, and wins over a sale price; extras are added on top.',
        'Menu times and portion counting are switched on per venue under Features.',
        'A dish sold out mid-service shows on guests’ open menus without a reload, or at the next check if a phone’s live connection has dropped. An order sent in that moment is refused, and the guest sees which dish.',
      ],
      faqTitle: 'Questions about the daily menu',
      faq: [
        { q: 'Can I have a separate breakfast and lunch menu?', a: 'Yes. Set menu times and the dishes each one sells; outside its time a dish cannot be ordered.' },
        { q: 'Where does the daily menu appear?', a: 'At the top of the guest menu, and on your website once you publish it.' },
        { q: 'Can the daily menu have its own prices?', a: 'Yes. Give a dish a price for today: guests see it and are charged it that day, and the menu price is back the next day.' },
        { q: 'Who can mark a dish sold out?', a: 'The kitchen from its screen, waiters from their phone, and managers in the admin.' },
        { q: 'What happens when a counted dish runs out?', a: 'At zero it sells out by itself. An order that would take more is refused, and the guest sees which dish.' },
      ],
      related: ['digital-menu', 'kitchen', 'website'],
    },

    'till-basics': {
      meta: {
        title: 'Payments and shifts: split bills and shift reports | tirumi',
        description:
          'A check per table, split bills, voids and discounts with a reason, refunds, shifts, a shift report (X) and day-close report (Z), not fiscal, and an export.',
      },
      name: 'Payments and shifts',
      cardLine: 'Split bills, shifts, shift and day-close reports',
      eyebrow: 'New · Payments and shifts (not fiscal)',
      h1: 'Take payment, close the shift, count the drawer',
      lede: 'Every table has one check. Take payment whole or split, void or discount with a reason, close the shift against the cash you counted, and close the day with a numbered day-close report that is not fiscal. With stock and recipes, each sale also takes its ingredients out of stock. tirumi is not a fiscal device: the fiscal receipt still comes from your certified device. New: built and in the demo, not yet in daily use at a venue.',
      shot: {
        screen: 'till-01-check',
        alt: 'The payments screen: open tables on the left with what each owes, and table 1’s check with every line and 29.00 KM to pay.',
        caption: 'Payments: open tables and one check',
      },
      feature: {
        kind: 'gallery',
        h2: 'From the first payment to the drawer count',
        intro: 'Every step records who did it and why, and nothing is quietly corrected.',
        items: [
          {
            title: 'Pay the check',
            text: 'The whole check, by item, by guest, equally or an amount. Cash with the change worked out, the card terminal, or several payments.',
            shot: { screen: 'till-02-pay-panel', alt: 'Paying table 1’s 29.00 KM: everything, by item, by guest, split equally or an amount; cash, card or other; the amount received.', caption: 'Paying a check' },
          },
          {
            title: 'Shift report (X) during the shift',
            text: 'Sales, discounts, voids, VAT and the cash the drawer should hold, without closing anything.',
            shot: { screen: 'till-04-x-panel', alt: 'Shift report (X), not fiscal: 15 orders for 546.00 KM, no discounts or voids, VAT 17% 79.33 KM, cash 63.00 KM, float 100.00 KM, 163.00 KM expected in the drawer.', caption: 'The shift report (X)' },
          },
          {
            title: 'Close the shift',
            text: 'Count the drawer. A difference is reported, never corrected.',
            shot: { screen: 'till-05-shift-panel', alt: 'Closing the shift: expected 163.00 KM, counted 163.00 KM, the drawer is right.', caption: 'Closing the shift' },
          },
        ],
      },
      pointsTitle: 'What it does',
      points: [
        { title: 'One check per table', text: 'Guest orders and waiter orders on one bill, with every line and what has been paid.' },
        { title: 'Split any way', text: 'By item, by guest, equally or by amount; each share is paid on its own.' },
        { title: 'Void, discount, refund', text: 'Each needs a reason and the right permission, and goes into the audit log.' },
        { title: 'Shifts and cash drawer', text: 'Open with a float, record cash in and out, and close against the cash you counted.' },
        { title: 'Shift report (X) and day-close report (Z), not fiscal', text: 'The shift report during the shift; the day-close report numbers each day in sequence and totals by payment method, VAT rate and waiter. It is not a fiscal report.' },
        { title: 'Export for your accountant', text: 'Daily totals, or every line, as a CSV file.' },
      ],
      limitsTitle: 'Good to know',
      limits: [
        'New: built and in the demo, not yet in daily use at a venue.',
        'Not a fiscal device. In the Federation of BiH every sale still goes through your certified fiscal device, staff type its receipt number with the payment, and tirumi’s day-close report (Z) is an internal report, not a fiscal one.',
        'Card payment on the guest’s phone stays off; the card terminal is recorded, not connected.',
        'Card tips cannot be recorded in BiH until the tax administration has given its opinion; cash tips can.',
        'There is no offline mode yet: taking payment in tirumi needs an internet connection.',
        'In the Federation of BiH a link to Tring fiscal printers is built but locked until the tax administration gives a written opinion; until then staff type the receipt number from your certified device.',
      ],
      faqTitle: 'Questions about payments and shifts',
      faq: [
        { q: 'Does this replace my fiscal cash register?', a: 'No. In BiH the fiscal receipt still comes from your certified device. tirumi records the payment and the receipt number.' },
        { q: 'Is the day-close report (Z) a fiscal report?', a: 'No. It is tirumi’s internal day-close report, which numbers each day in sequence. The fiscal daily report still comes from your fiscal device.' },
        { q: 'Can a waiter void a line?', a: 'Only with the permission you give, and always with a reason that goes into the audit log.' },
        { q: 'Can guests at one table pay separately?', a: 'Yes. Split by item, by guest, equally or by amount; each share is paid on its own.' },
      ],
      related: ['till', 'stock', 'connections'],
    },

    connections: {
      meta: {
        title: 'Connections for tills and fiscal systems | tirumi',
        description:
          'An open API for tills, a venue agent for tills on a PC, and fiscal connections tried in test mode only. tirumi does not issue fiscal receipts in any country.',
      },
      name: 'Connections for tills and fiscal systems',
      cardLine: 'Open till API, fiscal connections in test mode',
      eyebrow: 'New · Connections',
      h1: 'An open door for your till, and for the fiscal system behind it',
      lede: 'Any till maker can connect to tirumi once; then orders, payments and day closes can reach the till, and the till can send rounds and receipt numbers back. Fiscal connections are built and tried against test systems only. New: nothing is connected at a venue yet.',
      shot: {
        screen: 'admin-31-connections',
        alt: 'Connections: an example cloud till with its webhook address, buttons to add a till or a venue agent, and fiscal receipts set to the certified fiscal device.',
        caption: 'The Connections page in the admin',
      },
      feature: {
        kind: 'flow',
        h2: 'Who does what once a till is connected',
        intro: 'tirumi takes the order. Your till and certified fiscal device handle the sale.',
        laneTirumi: 'tirumi',
        laneYours: 'Your till and fiscal device',
        steps: [
          { who: 'tirumi', title: 'The order is placed', text: 'By a guest or a waiter, on a phone.' },
          { who: 'tirumi', title: 'It reaches your till', text: 'As a signed message, or through the venue agent on a PC.' },
          { who: 'yours', title: 'The sale is fiscalized', text: 'Your till and certified device issue the receipt.' },
          { who: 'yours', title: 'The number comes back', text: 'The till reports the receipt number; tirumi keeps it with the payment.' },
        ],
        planned: 'Fiscal connections for Croatia, Serbia and Republika Srpska are tried against test systems only and switched off for every venue. tirumi does not issue fiscal receipts in any country.',
        shot: { screen: 'admin-31-fiscal-panel', alt: 'Fiscal receipts, Federation of BiH: receipts come from your certified fiscal device, staff type its receipt number at payment, and tirumi does not issue fiscal receipts there.', caption: 'Fiscal settings for a venue in the Federation of BiH' },
      },
      pointsTitle: 'What is built',
      points: [
        { title: 'Open till API', text: 'Published and documented: open a check, read it, post a round to the kitchen, match menu items, report a receipt number.' },
        { title: 'Signed messages', text: 'Orders, payments, voids and day closes go out signed, and are retried for about 14 hours if the till does not answer.' },
        { title: 'Venue agent', text: 'A small program on a PC at the venue, for tills and fiscal devices that live there rather than in the cloud.' },
        { title: 'Safe retries', text: 'Every write carries a key, built so that a repeated message does not create a second order or receipt.' },
        { title: 'Fiscal adapters in test mode', text: 'Serbia (an approved cloud fiscal service’s sandbox) and Republika Srpska (a test environment) hand a sale to the venue’s own approved fiscal system. Croatia: where the venue’s till software fiscalizes each receipt with the venue’s own certificate, the connection is built for that and tested only against the Tax Administration’s test service; tirumi sends nothing to the Tax Administration today. Federation of BiH: a link that would have a Tring fiscal printer print the receipt for each payment is built, not yet run on a Tring device, and locked until the tax administration gives a written opinion. All are switched off for every venue.' },
      ],
      limitsTitle: 'Good to know',
      limits: [
        'New: built and tested, but not connected to any till or fiscal system at a venue.',
        'Fiscal connections are test-mode only and switched off for every venue. The Tring link for the Federation of BiH stays locked until the tax administration’s written opinion and Tring’s terms are in hand.',
        'tirumi does not issue fiscal receipts in any country. In the Federation of BiH the receipt comes from your certified device, and staff type its number.',
        'A till maker has to build its side of the connection; the API is open to any of them.',
      ],
      faqTitle: 'Questions about connections',
      faq: [
        { q: 'Which tills can connect?', a: 'Any till whose maker builds against the open API. None is connected at a venue yet.' },
        { q: 'Will tirumi fiscalize my sales?', a: 'No. tirumi is not a fiscal device. In the Federation of BiH the receipt always comes from your certified device; a link that would send the sale to a Tring fiscal printer is built and locked until the tax administration gives a written opinion. In Serbia and Republika Srpska a connection hands a sale to the venue’s own approved fiscal system; it is tried only in test mode and switched off. For Croatia, where the venue’s till software fiscalizes each receipt with the venue’s own certificate, the connection is built for that, tested only against the Tax Administration’s test service, and switched off for every venue: tirumi sends nothing to the Tax Administration today.' },
        { q: 'Does my till have to be in the cloud?', a: 'No. A till on a PC at the venue can talk to tirumi through the venue agent.' },
        { q: 'How are connections kept safe?', a: 'Each till gets its own token, messages are signed, and secrets are kept in a separate secrets store, not in the settings.' },
      ],
      related: ['till', 'till-basics', 'analytics'],
    },

    stock: {
      meta: {
        title: 'Stock, recipes and food cost for restaurants | tirumi',
        description:
          'Recipes per dish, goods in from the delivery note, counts and write-offs. Each sale moves stock, and the food cost feeds your menu figures.',
      },
      name: 'Stock and recipes',
      cardLine: 'Recipes, goods in, counts, food cost',
      eyebrow: 'New · Stock and recipes',
      h1: 'Know what each dish costs you, and what went missing',
      lede: 'Write down what one portion of each dish uses. Each sale then takes it out of stock, a delivery puts it back at the price you paid, and a count shows the difference. These are stock records for your own control; your accountant keeps the books. New: built and in the demo, not yet in daily use at a venue.',
      shot: {
        screen: 'admin-32-inventory-stock',
        alt: 'The inventory screen: how many ingredients there are, what the stock is worth, how many are low, and each ingredient with its place, supplier, price per unit and what is on hand.',
        caption: 'Inventory: what the kitchen and bar hold',
      },
      feature: {
        kind: 'gallery',
        h2: 'From the delivery note to the food cost',
        intro: 'What a dish uses, what came in, what it costs you, and the files your accountant asks for.',
        items: [
          {
            title: 'A recipe for each dish',
            text: 'What one portion uses, in grams, litres or pieces, with waste if you want it. An option such as oat milk can add an ingredient or take the place of one. The cost of a portion follows your average purchase price.',
            shot: { screen: 'admin-33-recipe-panel', alt: 'A burger’s recipe: the cost of one portion against its price without VAT, and the first ingredient, ground beef, 150 g, with its cost per portion.', caption: 'A recipe and the cost of one portion' },
          },
          {
            title: 'Goods in from the delivery note',
            text: 'Type the supplier’s delivery note or invoice line by line: quantity, price without VAT and VAT rate. Posting it adds the stock and updates the average cost. A posted delivery is corrected by reversing it with a reason.',
            shot: { screen: 'admin-34-goods-in-panel', alt: 'A posted delivery from a coffee supplier: coffee beans, sugar, cola and water, each with quantity, unit price and VAT, and the totals without VAT, VAT and with VAT.', caption: 'A posted delivery' },
          },
          {
            title: 'Food cost, dish by dish',
            text: 'Cost as a share of sales without VAT, by category and by dish, with the dishes that cost you most of their price first. Menu engineering then uses the recipe’s cost instead of an estimate.',
            shot: { screen: 'admin-36-food-cost-panel', alt: 'Food cost over 28 days: the share of sales for each category, from brunch to cold drinks.', caption: 'Food cost by category' },
          },
          {
            title: 'Files for your accountant',
            text: 'Goods in, the stock list and write-offs as CSV files for a spreadsheet, with semicolons and decimal commas. The differences a count found download from the count itself.',
            shot: { screen: 'admin-36-accountant-panel', alt: 'For your accountant: goods in, the stock list and write-offs, each to download as a CSV file for the period chosen.', caption: 'CSV files for the accountant' },
          },
        ],
      },
      pointsTitle: 'What it does',
      points: [
        { title: 'Ingredients and places', text: 'What you buy, each counted in one unit, kept in the bar, the kitchen or the store room, with the supplier you buy it from.' },
        { title: 'Stock follows the sales', text: 'Each sale of a dish with a recipe takes its ingredients out of stock. A line cancelled before the kitchen started it gives them back.' },
        { title: 'Counts', text: 'Count one place at a time, in shelf order; it saves as you go. Posting shows what the count found against the records, and a posted count is kept as it was.' },
        { title: 'Write-offs with a reason', text: 'Breakage, spoilage, a staff drink or meal: each write-off is kept with who did it and why.' },
        { title: 'Low stock flagged', text: 'Set a low level for each ingredient. What is low is marked, counted on the Stock tab and one tap away with the “Low or below zero” filter.' },
        { title: 'Sold out when it runs out', text: 'Off unless you switch it on. Then a dish whose recipe needs an ingredient at zero is marked sold out, and comes back when a delivery or a count brings stock.' },
      ],
      limitsTitle: 'Good to know',
      limits: [
        'New: built and in the demo, not yet in daily use at a venue.',
        'Stock records for your own control. tirumi does not keep your books or report anything to the tax administration; your accountant does that.',
        'Only sales made through tirumi move stock; a sale rung up only on another till does not.',
        'By default a dish keeps selling when an ingredient reaches zero, and stock can go below zero until the next count, as it does in a real bar.',
        'The inventory screens are in English for now.',
      ],
      faqTitle: 'Questions about stock and recipes',
      faq: [
        { q: 'Is this an accounting system?', a: 'No. These are stock records for your own control. Your accountant keeps the books; tirumi gives them CSV files of goods in, the stock list and write-offs.' },
        { q: 'Do I have to write a recipe for every dish?', a: 'No. Start with the bar or with the dishes that matter most. A dish without a recipe does not move stock, and you can still type its food cost by hand.' },
        { q: 'What happens when an ingredient runs out?', a: 'By default the dish keeps selling and the stock goes below zero until the next count. If you switch it on, a dish that needs that ingredient is marked sold out until it is delivered or counted.' },
        { q: 'How do I correct a delivery?', a: 'A draft can be changed or deleted. A posted delivery is reversed with a reason, which takes its stock back out; then you post it again correctly.' },
        { q: 'Are purchase prices with or without VAT?', a: 'Without VAT. A venue outside the VAT system can switch the cost to include the VAT it pays.' },
      ],
      related: ['analytics', 'daily-menu', 'till-basics'],
    },

    pickup: {
      meta: {
        title: 'Take-away and pickup orders with time slots | tirumi',
        description:
          'Guests order to take away from a link or QR code, pick a time today or a later day, and pay when they collect. The kitchen sees PICKUP, the name and time.',
      },
      name: 'Take-away and pickup',
      cardLine: 'Order ahead, pick a time, collect',
      eyebrow: 'New · Take-away and pickup',
      h1: 'Take-away orders that come with a pickup time',
      lede: 'Guests open your take-away link or scan the code by the door, choose their dishes, pick a time to collect, today or on a later day you allow, and pay at the counter when they collect. The kitchen starts it in time, and the counter sees what is ready. New: built and in the demo, not yet in daily use at a venue.',
      shot: {
        screen: 'guest-25-pickup-checkout',
        alt: 'Take-away checkout on a phone: two dishes, as soon as possible or a pickup time from a grid of times, and the total to pay.',
        caption: 'The guest picks a time',
      },
      feature: {
        kind: 'gallery',
        h2: 'From the guest’s phone to the counter',
        intro: 'The guest needs no app and no account; your staff work on the screens they already use.',
        items: [
          {
            title: 'The take-away menu',
            text: 'Opened from your website, a QR code by the door or on the counter, or the guest menu. It says when the next order can be ready, and a dish outside its menu time says when it is served.',
            shot: { screen: 'guest-24-pickup-menu', alt: 'The take-away menu on a phone: ready in about 15 minutes, dishes with photos and prices, and breakfast dishes marked as available tomorrow from 07:00.', caption: 'The take-away menu' },
          },
          {
            title: 'The guest follows the order',
            text: 'Received, preparing, ready for pickup, collected. The page updates by itself and shows the number to hold up at the counter and what to pay.',
            shot: { screen: 'guest-26-pickup-status', alt: 'A take-away order on the guest’s phone: a large order number, “We start it in time for 19:30”, four steps and the amount to pay at pickup.', caption: 'The guest’s order page' },
          },
          {
            title: 'The counter’s list',
            text: 'Ready orders first, then what the kitchen is making, then later ones. Mark an order ready, take payment, mark it collected, call the guest, or pause new orders for 15, 30 or 60 minutes.',
            shot: { screen: 'waiter-07-pickup-counter', alt: 'The counter’s take-away list on a phone: one order ready for pickup with Take payment, and one for later with the time the kitchen gets it.', caption: 'The counter’s take-away list' },
          },
          {
            title: 'Times and capacity you set',
            text: 'Pickup hours for each day, the slot length, how many orders or items a slot takes, the earliest pickup, when the kitchen starts, and how many days ahead guests may order.',
            shot: { screen: 'admin-37-capacity-panel', alt: 'Times and capacity: 15-minute slots, today only, 6 orders per slot, 15 minutes’ lead time, the kitchen starts 10 minutes before, and a phone number asked for.', caption: 'Times and capacity' },
          },
        ],
      },
      pointsTitle: 'What it does',
      points: [
        { title: 'Order ahead', text: 'Today only, or up to seven days ahead. Each day uses its own pickup hours and capacity.' },
        { title: 'The kitchen starts in time', text: 'An order for later reaches the kitchen the number of minutes before its time that you set, and its ticket says PICKUP with the time and the guest’s name instead of a table.' },
        { title: 'A full slot stays full', text: 'A slot takes as many orders, or items, as you allow. A full time cannot be picked, and the server checks again when the order is sent.' },
        { title: 'Pay when they collect', text: 'In cash or by card on your terminal at the counter, recorded with the same pay sheet as a table. Guests do not pay on their phone.' },
        { title: 'Pause when it is busy', text: 'One tap stops new take-away orders for 15, 30 or 60 minutes. Guests can still read the menu.' },
        { title: 'The same menu, the same sold-out', text: 'Prices, options, menu times and sold-out dishes are the ones your tables see.' },
      ],
      limitsTitle: 'Good to know',
      limits: [
        'New: built and in the demo, not yet in daily use at a venue.',
        'No delivery: guests collect their order themselves.',
        'No payment on the phone: guests pay at the counter, in cash or by card on your terminal.',
        'The guest’s name and phone number are used only for that order and deleted after 90 days.',
        'Take-away is switched on per venue under Features. The take-away page is in Bosnian, English and Arabic, like the guest menu.',
      ],
      faqTitle: 'Questions about take-away',
      faq: [
        { q: 'Do guests need an app?', a: 'No. The take-away page opens in the phone’s browser from a link or a QR code. They give a name, and a phone number if you ask for one.' },
        { q: 'Can guests order for tomorrow?', a: 'Yes, if you allow it: from today only up to seven days ahead, each day with its own pickup hours and capacity.' },
        { q: 'How does the kitchen know when to start?', a: 'An order for later reaches the kitchen the number of minutes before its pickup time that you set. Its ticket says PICKUP, with the time and the guest’s name.' },
        { q: 'Can guests pay online?', a: 'No. They pay when they collect, in cash or by card on your terminal, and staff record it.' },
        { q: 'Does it do delivery?', a: 'No. tirumi does take-away and pickup; the guest collects the order.' },
      ],
      related: ['ordering', 'kitchen', 'till-basics'],
    },

    onboarding: {
      meta: {
        title: 'Import your menu and get ready to open | tirumi',
        description:
          'Import your menu from Excel, CSV, your till’s item export, a PDF or text, check every dish before it is saved, then follow one checklist to the first order.',
      },
      name: 'Menu import and set-up',
      cardLine: 'From your menu to the first order',
      eyebrow: 'New · Menu import and set-up',
      h1: 'From your menu to the first order in a day',
      lede: 'Upload what you already have: Excel, CSV, your till’s item export, a PDF or plain text. You check every dish before anything is saved. Then one checklist takes you through tables, QR codes, staff, the kitchen screen and a test order to going live. New: built and in the demo, not yet in daily use at a venue.',
      shot: {
        screen: 'admin-40-import-review',
        alt: 'Checking an imported menu: the pasted text on the left, and each dish found with its price, kitchen or bar, category and section, to fix before importing.',
        caption: 'Checking an imported menu',
      },
      feature: {
        kind: 'gallery',
        h2: 'Three screens between you and the first order',
        intro: 'Each one shows what is done and what is left.',
        items: [
          {
            title: 'Check every dish',
            text: 'Each dish arrives with its price, section and station, marked sure or to check. Fix a name or a price, or leave a line out. Dishes already on your menu are shown, and importing the same file again adds nothing twice.',
            shot: { screen: 'admin-40-review-panel', alt: 'Imported dishes with their price, kitchen or bar, category and section; an espresso already on the menu at another price, with a link to update it.', caption: 'Each dish, before it is saved' },
          },
          {
            title: 'Get ready to open',
            text: 'Opening hours, the menu, tables and areas, QR codes on the tables, staff with PINs, the kitchen screen or printer, a test order and going live. Each step shows where it stands, from what you have already set up.',
            shot: { screen: 'admin-38-get-ready-panel', alt: 'The “Get ready to open” checklist: opening hours still to set, and the menu done, with its dishes and categories.', caption: 'The “Get ready to open” checklist' },
          },
          {
            title: 'Switch on only what you use',
            text: 'Take-away, menu times, stock counts, the guest list, the stamp card and more each have a switch and one sentence on what it does. A feature that waits for a legal step stays locked and says why.',
            shot: { screen: 'admin-42-features-panel', alt: 'The Features page: waiters taking orders, one cart per table and take-away, each switched on, with a sentence on what it does.', caption: 'Features' },
          },
        ],
      },
      pointsTitle: 'What it does',
      points: [
        { title: 'Excel, CSV, your till’s export, PDF or text', text: 'The file is read in your browser, not uploaded, and prices written as 8,50 KM are understood.' },
        { title: 'A photo, once switched on', text: 'A photo of a printed menu or the board can be read too, once whoever runs your tirumi has set an AI key. The photo is not kept, and its lines are marked for checking.' },
        { title: 'Allergens are suggested, not filled in', text: 'The import suggests allergens from the dish names and descriptions; you tick each one.' },
        { title: 'Translations afterwards', text: 'Ask for the other guest languages to be machine-translated after the import. They are marked as machine translation, for you to look over.' },
        { title: 'A test order', text: 'Order one dish at a free table as a guest would and watch it reach the kitchen. It is cancelled afterwards, touches no money or stock, and shows in the day’s report as one cancelled order.' },
      ],
      limitsTitle: 'Good to know',
      limits: [
        'New: built and in the demo, not yet in daily use at a venue.',
        '“In a day” assumes your menu is in a file or a document and you know your tables; a ticket printer, if you want one, is bought separately.',
        'Reading a photo needs an AI key set by whoever runs your tirumi. Excel, CSV, a PDF with text and pasted text work without it.',
        'A scanned PDF has no text to read, so it goes through the photo reader.',
        'Replacing the whole menu is possible only before guests have ordered from it; after that, an import adds to it.',
      ],
      faqTitle: 'Questions about getting started',
      faq: [
        { q: 'Which files can I import?', a: 'Excel, CSV, your till’s item export, a PDF with text, or text you paste. A photo or a scanned PDF needs the photo reader, which needs an AI key.' },
        { q: 'Is anything saved before I check it?', a: 'No. Nothing is saved until you have looked at the dishes and pressed Import.' },
        { q: 'Will it fill in the allergens?', a: 'It only suggests them from the dish names and descriptions. You tick each one, because you know what goes into the dish.' },
        { q: 'Do I have to use every feature?', a: 'No. Most features stay off until you switch them on under Features, and each says what it does first.' },
      ],
      related: ['digital-menu', 'languages', 'kitchen'],
    },

    'print-safety': {
      meta: {
        title: 'Kitchen ticket printing with retries and alerts | tirumi',
        description:
          'tirumi follows every kitchen and bar ticket. When a printer fails, it retries, moves the ticket to a backup printer and alerts staff until someone acts.',
      },
      name: 'Print safety',
      cardLine: 'Retries, a backup printer, alerts',
      eyebrow: 'New · Print safety',
      h1: 'When a ticket does not print, someone knows',
      lede: 'tirumi follows every kitchen and bar ticket until the printer confirms it. When a printer fails, the ticket is tried again or moved to a backup printer. When nothing prints it, the kitchen display, the waiters’ phones and the admin show an alert with a sound until someone reprints it or marks it handled. New: built and tested, not yet tried on a real printer at a venue.',
      shot: {
        screen: 'admin-43-print-safety',
        alt: 'Print safety while the bar printer is offline: a ticket that did not print, with Reprint and Mark handled, and each printer with its state.',
        caption: 'Print safety in the admin',
      },
      feature: {
        kind: 'gallery',
        h2: 'Where staff see it',
        intro: 'The same alert on the kitchen display, the waiters’ phones and the admin, and every printer’s health in one place.',
        items: [
          {
            title: 'On the kitchen display',
            text: 'The alert sits above the board with Reprint and Mark handled, and the header says which printer is offline. Cooks can keep cooking from the screen.',
            shot: { screen: 'kitchen-06-alert-panel', alt: 'The kitchen display: a ticket that did not print, with Reprint and Mark handled, and a notice that the bar printer is offline, above the new, preparing and ready columns.', caption: 'The alert on the kitchen display' },
          },
          {
            title: 'Every printer at a glance',
            text: 'Online or offline, when it was last seen and last printed, failures today, and a test page. What needs a person is at the top.',
            shot: { screen: 'admin-43-printers-panel', alt: 'Needs attention: a ticket that did not print. Printers: the bar printer offline, the kitchen printer online, each with its last print and a test page button.', caption: 'Printers and what needs attention' },
          },
          {
            title: 'Your rules for each station',
            text: 'The backup printer, a batching window, how long to wait for a printer to confirm, and how many retries come before the backup.',
            shot: { screen: 'admin-43-rules-panel', alt: 'If a printer fails, for the kitchen and the bar: the fallback printer, the batching window, the wait for the printer to confirm, and the retries before the fallback.', caption: 'If a printer fails' },
          },
        ],
      },
      pointsTitle: 'What it does',
      points: [
        { title: 'Every ticket followed', text: 'Waiting, sent, printed or failed. A network printer confirms each job itself, and a ticket not confirmed in time counts as failed.' },
        { title: 'A backup printer per station', text: 'The kitchen and the bar can each name a fallback printer. A ticket that could not print moves there once.' },
        { title: 'Retries for a reported failure', text: 'Paper out or the cover open: the ticket is tried again after 15 and then 45 seconds, then moved to the backup.' },
        { title: 'One alert on every staff screen', text: '“Ticket for table 5 did not print”, in the device’s language, with Reprint and Mark handled, and a sound that repeats while it is open.' },
        { title: 'Orders printed together', text: 'If you want: orders for a station that arrive within a window of up to 60 seconds print as one ticket. The screen shows each order at once.' },
        { title: 'Health and history', text: 'Each printer’s state, a dashboard count of tickets that did not print today, and every failure, move and reprint in the audit log.' },
      ],
      sections: [
        {
          h2: 'What happens when a printer dies mid-service',
          paras: [
            'A network printer checks in every few seconds. When it has been silent for a minute, every staff screen shows it as offline.',
            'A ticket it never received moves to the backup printer if you set one, and otherwise raises the alert. A ticket it reported as failed, for example when the paper ran out, is tried again first.',
            'A ticket it took and never confirmed may have printed. tirumi does not print it again by itself: it raises the alert, so someone looks before reprinting. A reprint carries a REPRINT band with the original time.',
            'The alert stays until someone reprints the ticket or marks it handled. When the printer comes back, the tickets it missed for orders still being made print once, and their alerts close by themselves.',
          ],
        },
      ],
      limitsTitle: 'Good to know',
      limits: [
        'New: built and tested against the database and the screens, but not yet tried on a real Star or Epson printer at a venue.',
        'Retries, the backup printer and batching work with network printers (Epson Server Direct Print or Star CloudPRNT), bought separately. With a tablet printing over Bluetooth or USB, a ticket nobody prints still raises the alert.',
        'A printer that comes back prints only the missed tickets of orders still being made, up to 20 minutes old; older ones stay with the alert.',
        'The alert on a locked phone is set up per venue.',
        'Staff screens are in English; the print alert follows the device’s language: English, Bosnian or Arabic.',
      ],
      faqTitle: 'Questions about printing',
      faq: [
        { q: 'Do I need a second printer?', a: 'No. Without one, a ticket that cannot print raises the alert. With one, the ticket moves there first.' },
        { q: 'Can a ticket print twice?', a: 'Not by itself. A ticket that may already have printed is not sent again automatically: a person decides, and a reprint is marked REPRINT with the original time.' },
        { q: 'Which printers does it work with?', a: 'Network ticket printers with Epson Server Direct Print or Star CloudPRNT, 80 or 58 mm, bought separately. It has not yet been tried on a real one at a venue.' },
        { q: 'Is it recorded?', a: 'Yes. Failures, moves to the backup printer, reprints and alerts marked handled go into the audit log.' },
      ],
      related: ['kitchen', 'waiter', 'onboarding'],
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
      'Order to take away with a pickup time, and see it on the counter’s list',
      'Take the bar printer offline from the demo controls and watch the alert reach every screen',
      'Open stock and recipes: a recipe’s cost, a delivery, a count and the food cost',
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
        'What the tirumi website collects through its forms and the free website check, why and on what legal basis, who processes it, how long we keep it, and your rights.',
    },
    name: 'Privacy',
    h1: 'Privacy notice',
    updated: 'Last updated 30 November 2026',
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
          'What you type into the “Book a demo” form: your name, venue, city, email, optionally a phone number and a message, the type of venue and how you heard about us.',
          'If you use the free website check: the address you check, and a code made from your IP address (see “The website check” below). If you also send the “We can fix it for you” form: your name and your phone or e-mail.',
          'The site sets no cookies and runs no advertising or tracking scripts. The web host keeps standard server logs (such as IP address and time of the request) for security.',
        ],
      },
      {
        h2: 'The website check',
        paras: [
          'The address you check is fetched by our checker and sent to Google PageSpeed Insights.',
          'The result (the checked address and its grades, no page content) is reused for 24 hours and deleted after 30 days.',
          'To limit checks, we keep a code made from your IP address and the day: a salted hash that we cannot turn back into the address. We keep it for up to 2 days.',
          'If you ask us to fix your site with the “We can fix it for you” form, we also receive your name, your phone or e-mail, the checked address and its grades. We keep these like demo requests.',
        ],
      },
      {
        h2: 'Why we use it',
        paras: [
          'To answer your request, arrange a demo or contact you about your website, as you asked, and to run the website check you use. We do not sell your details or use them for unrelated marketing.',
        ],
      },
      {
        h2: 'Legal basis',
        paras: [
          'The demo and “We can fix it for you” forms: steps you asked us to take before a possible contract, and our legitimate interest in answering business enquiries.',
          'The website check: our legitimate interest in providing the tool you use and in preventing its abuse.',
          'Server logs: our legitimate interest in keeping the site secure.',
        ],
      },
      {
        h2: 'Processors and transfers',
        paras: [
          'Netlify, Inc. (USA) hosts this site, its forms, the website check and the check’s storage. Form messages are forwarded to our e-mail, so our e-mail provider receives them too. Your form details are stored at Netlify and in our mailbox.',
          'Google receives the address you check, for PageSpeed Insights.',
          'Data processed by Netlify and Google may leave Bosnia and Herzegovina and the EU; [safeguard to be confirmed by a lawyer].',
        ],
      },
      {
        h2: 'How long we keep it',
        paras: [
          'Form details: up to 24 months after our last contact, unless you become a customer or ask us to delete them sooner.',
          'Website check: the result is deleted after 30 days, and the code made from your IP address after up to 2 days.',
        ],
      },
      {
        h2: 'Your rights',
        paras: [
          'You can ask to see, correct or delete your details, to restrict their use, or to receive them in a usable file, and you can object to their use. Where you gave a consent, you can withdraw it at any time. Write to kerim@horalix.com. In Bosnia and Herzegovina you can also complain to the Personal Data Protection Agency (AZLP).',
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
