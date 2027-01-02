import { language } from "./i18n";

/**
 * Words of saved items, the cart of all shops, and ordering again (2 Jan 2027), in both languages.
 * The Amharic is a first draft: a native speaker should read it before shops rely on it.
 */
const en = {
  // ── Saved ──
  saved: "Saved",
  save: "Save this item",
  unsave: "Remove from saved",
  items: "Items",
  searches: "Searches",
  nothingSaved: "Tap the heart on an item to keep it here.",
  cheaper: (v: string): string => `${v} cheaper now`,
  onlyLeft: (n: number): string => `Only ${n} left`,
  tellBack: "Tell me when it's back",
  willTell: "We'll tell you",
  choose: "Choose and add",
  seeItem: "See the item",
  savedOff: "Saving items is paused for a short while. What you saved is kept.",

  // ── The cart of all shops ──
  tick: (name: string): string => `Order ${name}`,
  remove: (name: string): string => `Take out ${name}`,
  delivery: (n: number): string => (n === 1 ? "Delivery" : `Delivery, ${n} shops`),
  nextStep: "On the next page",
  ownOrder: "Each shop gets its own order and sends it itself.",
  go: (v: string): string => `Continue · ${v}`,
  pickOne: "Tick what you want to order.",
  shopClosed: "Isn't taking orders now",
  notSoldNow: (names: string): string => `Not for sale now, so left out: ${names}.`,

  // ── Checkout for several shops ──
  checkout: "Checkout",
  you: "You",
  place: (n: number, v: string): string => (n === 1 ? `Place order · ${v}` : `Place ${n} orders · ${v}`),
  areaFor: (shop: string): string => `Choose your area for ${shop}.`,
  total: "Total",
  ordered: (n: number): string => (n === 1 ? "Order placed" : `${n} orders placed`),
  orderedSub: "Each shop confirms its own order. We'll tell you in Telegram.",
  orderedSubNoChat: "Each shop confirms its own order. You can follow them under Orders.",
  someLeft: "One or more shops couldn't take the order. Look at them below.",
  myOrders: "See my orders",

  // ── Orders ──
  all: "All",
  onTheWay: "On the way",
  delivered: "Delivered",
  problems: "Problems",
  noneHere: "No orders here.",
  again: "Order again",
  problem: "Problem?",
  seeProblem: "See the problem",
  review: "Review",
  ask: "Ask the shop",
  noneLeft: "None of it is for sale now.",
};

const am: typeof en = {
  saved: "የተቀመጡ",
  save: "ይህን ዕቃ አስቀምጥ",
  unsave: "ከተቀመጡት አውጣ",
  items: "ዕቃዎች",
  searches: "ፍለጋዎች",
  nothingSaved: "ዕቃ እዚህ ለማስቀመጥ ልቡን ይንኩ።",
  cheaper: (v) => `አሁን በ${v} ቀንሷል`,
  onlyLeft: (n) => `${n} ብቻ ቀርቷል`,
  tellBack: "ሲመለስ ንገሩኝ",
  willTell: "እንነግርዎታለን",
  choose: "መርጠው ይጨምሩ",
  seeItem: "ዕቃውን ይመልከቱ",
  savedOff: "ዕቃ ማስቀመጥ ለጥቂት ጊዜ ቆሟል። ያስቀመጡት አይጠፋም።",

  tick: (name) => `${name} ይዘዙ`,
  remove: (name) => `${name} ያውጡ`,
  delivery: (n) => (n === 1 ? "ማድረሻ" : `ማድረሻ፣ ${n} ሱቆች`),
  nextStep: "በሚቀጥለው ገጽ",
  ownOrder: "እያንዳንዱ ሱቅ የራሱን ትዕዛዝ ይቀበላል፣ ራሱም ይልካል።",
  go: (v) => `ቀጥል · ${v}`,
  pickOne: "ማዘዝ የሚፈልጉትን ይምረጡ።",
  shopClosed: "አሁን ትዕዛዝ አይቀበልም",
  notSoldNow: (names) => `አሁን ስለማይሸጡ ቀርተዋል፦ ${names}።`,

  checkout: "ትዕዛዝ መጨረሻ",
  you: "እርስዎ",
  place: (n, v) => (n === 1 ? `ይዘዙ · ${v}` : `${n} ትዕዛዞችን ይላኩ · ${v}`),
  areaFor: (shop) => `ለ${shop} አካባቢዎን ይምረጡ።`,
  total: "ጠቅላላ",
  ordered: (n) => (n === 1 ? "ትዕዛዙ ተልኳል" : `${n} ትዕዛዞች ተልከዋል`),
  orderedSub: "እያንዳንዱ ሱቅ የራሱን ትዕዛዝ ያረጋግጣል። በቴሌግራም እንነግርዎታለን።",
  orderedSubNoChat: "እያንዳንዱ ሱቅ የራሱን ትዕዛዝ ያረጋግጣል። በ«ትዕዛዞች» ውስጥ መከታተል ይችላሉ።",
  someLeft: "አንድ ወይም ከዚያ በላይ ሱቅ ትዕዛዙን መቀበል አልቻለም። ከታች ይመልከቱ።",
  myOrders: "ትዕዛዞቼን ይመልከቱ",

  all: "ሁሉም",
  onTheWay: "በመንገድ ላይ",
  delivered: "የደረሱ",
  problems: "ችግር ያለባቸው",
  noneHere: "እዚህ ትዕዛዝ የለም።",
  again: "እንደገና ይዘዙ",
  problem: "ችግር አለ?",
  seeProblem: "ችግሩን ይመልከቱ",
  review: "አስተያየት",
  ask: "ሱቁን ይጠይቁ",
  noneLeft: "ከእነዚህ ውስጥ አሁን የሚሸጥ የለም።",
};

export const tb = () => (language() === "am" ? am : en);
