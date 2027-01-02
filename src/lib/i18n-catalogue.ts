import { language } from "./i18n";

/** Words of a shop's categories and of copying a product (2 Jan 2027). The Amharic is a first draft. */
const en = {
  categories: "Categories",
  items: (n: number) => (n === 0 ? "No items" : n === 1 ? "1 item" : `${n} items`),
  empty: "Categories help buyers find things in your shop. Add one, then choose it on each product.",
  add: "New category",
  name: "Name",
  save: "Save",
  remove: "Remove this category",
  removeAsk: (name: string) => `Remove ${name}?`,
  move: (n: number) => (n === 1 ? "Its item goes to" : `Its ${n} items go to`),
  noCategory: "No category",
  stays: "The items stay in your shop.",
  yes: "Remove",
  keep: "Keep it",
  copy: "Copy this product",
  copySub: "Words, options, price and photos",
  copySave: "Save your changes first",
  copying: "Copying…",
  copied: "This is the copy. Change what is different, add the stock, then show it in the shop.",
  missing: (n: number) => (n === 1 ? "One photo couldn't be copied." : `${n} photos couldn't be copied.`),
};

const am: typeof en = {
  categories: "ምድቦች",
  items: (n) => (n === 0 ? "ዕቃ የለውም" : `${n} ዕቃ`),
  empty: "ምድቦች ገዢዎች በሱቅዎ ዕቃ በቀላሉ እንዲያገኙ ይረዳሉ። አንድ ይጨምሩና በእያንዳንዱ ምርት ላይ ይምረጡት።",
  add: "አዲስ ምድብ",
  name: "ስም",
  save: "አስቀምጥ",
  remove: "ይህን ምድብ አስወግድ",
  removeAsk: (name) => `${name} ይወገድ?`,
  move: (n) => `${n} ዕቃ የሚዛወረው ወደ`,
  noCategory: "ያለ ምድብ",
  stays: "ዕቃዎቹ በሱቅዎ ውስጥ ይቆያሉ።",
  yes: "አስወግድ",
  keep: "ይቆይ",
  copy: "ይህን ምርት ቅዳ",
  copySub: "ጽሑፍ፣ አማራጮች፣ ዋጋና ፎቶዎች",
  copySave: "መጀመሪያ ለውጦችዎን ያስቀምጡ",
  copying: "በመቅዳት ላይ…",
  copied: "ይህ ቅጂው ነው። የተለየውን ይቀይሩ፣ ብዛቱን ያስገቡ፣ ከዚያ በሱቁ ያሳዩት።",
  missing: (n) => `${n} ፎቶ መቅዳት አልተቻለም።`,
};

export const tca = () => (language() === "am" ? am : en);
