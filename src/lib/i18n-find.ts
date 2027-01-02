import { language } from "./i18n";

/**
 * Words of the search (1 Jan 2027), in both languages.
 * The Amharic is a first draft: a native speaker should read it before buyers rely on it.
 */
const en = {
  // The field
  looking: "What are you looking for?",
  example: "Shoes, iPhone 13, 2-bedroom in Bole",
  inShop: (shop: string) => `Search ${shop}`,
  clearField: "Clear the words",
  cancel: "Cancel",
  openSearch: "Search",
  // Before typing
  recent: "Recent",
  popular: "Popular",
  lookedAt: "You looked at",
  clear: "Clear",
  clearLooked: "Forget what you looked at?",
  clearLookedSay:
    "This clears everything Yene Store learned about what you like, so “For you” starts again too.",
  useWords: (words: string) => `Put “${words}” in the box`,
  // While typing
  searchFor: (words: string) => `Search for “${words}”`,
  inCategory: (category: string, items: number) => `in ${category} · ${count(items)}`,
  items: "Items",
  shops: "Shops",
  // Results
  count,
  sort: "Sort",
  sorts: {
    best: "Best match",
    up: "Lowest price first",
    down: "Highest price first",
    new: "Newest first",
  },
  filters: "Filters",
  /** Said around the words, which show bold. */
  showing: ["Showing ", "."] as [string, string],
  searchInstead: ["Search for ", " instead"] as [string, string],
  takeOff: (filter: string) => `Take off: ${filter}`,
  upTo: (price: string) => `Up to ${price}`,
  fromPrice: (price: string) => `From ${price}`,
  more: "Show more",
  nothing: "No shop has these today.",
  nothingFor: (words: string) => `Nothing for “${words}”.`,
  tryOther: "Try fewer words, or other words for the same thing.",
  seeAll: "See all",
  seeAllCount: (n: number) => `See all ${n.toLocaleString("en-US")}`,
  tellMe: "Tell me when one comes in",
  tellMeMore: "Tell me when new ones come in",
  // In a shop
  thisShop: "This shop",
  allShops: "All shops",
  nothingAt: (shop: string): [string, string] => ["Nothing for ", ` at ${shop}.`],
  fromOthers: "From other shops",
  // Filters page
  price: "Price",
  from: "From",
  to: "To",
  lowest: "Lowest price",
  highest: "Highest price",
  onSale: "On sale",
  rated: "4 stars and up",
  verified: "Verified shops only",
  inStock: "In stock",
  show: (n: number) => (n === 1 ? "Show 1 item" : `Show ${n.toLocaleString("en-US")} items`),
  showClosest: "Show the closest items",
  allOf: (n: number, group: string) => `All ${n}: ${group.toLowerCase()}`,
  // Home
  drops: "Price drops",
  all: "All",
  categories: "Categories",
};
function count(n: number) {
  return n === 1 ? "1 item" : `${n.toLocaleString("en-US")} items`;
}

const countAm = (n: number) => `${n.toLocaleString("en-US")} ዕቃ`;
const am: typeof en = {
  looking: "ምን ይፈልጋሉ?",
  example: "ጫማ፣ አይፎን 13፣ ባለ 2 መኝታ ቦሌ",
  inShop: (shop) => `${shop} ውስጥ ይፈልጉ`,
  clearField: "ቃላቱን አጥፋ",
  cancel: "ተው",
  openSearch: "ፈልግ",
  recent: "የቅርብ ጊዜ",
  popular: "ተፈላጊ",
  lookedAt: "ያዩዋቸው",
  clear: "አጥፋ",
  clearLooked: "ያዩዋቸው ይጥፉ?",
  clearLookedSay: "የኔ ስቶር ስለ ምርጫዎ የተማረውን ሁሉ ያጠፋል፤ “ለእርስዎ” የሚለውም እንደገና ይጀምራል።",
  useWords: (words) => `“${words}” ሳጥኑ ውስጥ አስገባ`,
  searchFor: (words) => `“${words}” ፈልግ`,
  inCategory: (category, items) => `${category} ውስጥ · ${countAm(items)}`,
  items: "ዕቃዎች",
  shops: "ሱቆች",
  count: countAm,
  sort: "ቅደም ተከተል",
  sorts: {
    best: "የሚስማማው በቅድሚያ",
    up: "ዝቅተኛ ዋጋ በቅድሚያ",
    down: "ከፍተኛ ዋጋ በቅድሚያ",
    new: "አዲስ በቅድሚያ",
  },
  filters: "ማጣሪያ",
  showing: ["የሚታየው፦ ", ""],
  searchInstead: ["በምትኩ ", " ፈልግ"],
  takeOff: (filter) => `አንሳ፦ ${filter}`,
  upTo: (price) => `እስከ ${price}`,
  fromPrice: (price) => `ከ${price} ጀምሮ`,
  more: "ተጨማሪ አሳይ",
  nothing: "ዛሬ ይህ ያለው ሱቅ የለም።",
  nothingFor: (words) => `ለ“${words}” ምንም አልተገኘም።`,
  tryOther: "ቃላት ይቀንሱ ወይም በሌላ ቃል ይሞክሩ።",
  seeAll: "ሁሉንም ይዩ",
  seeAllCount: (n) => `ሁሉንም ${n.toLocaleString("en-US")} ይዩ`,
  tellMe: "ሲገባ ንገሩኝ",
  tellMeMore: "አዲስ ሲገባ ንገሩኝ",
  thisShop: "ይህ ሱቅ",
  allShops: "ሁሉም ሱቆች",
  nothingAt: (shop) => [`${shop} ውስጥ `, " የለም።"],
  fromOthers: "ከሌሎች ሱቆች",
  price: "ዋጋ",
  from: "ከ",
  to: "እስከ",
  lowest: "ዝቅተኛ ዋጋ",
  highest: "ከፍተኛ ዋጋ",
  onSale: "በቅናሽ",
  rated: "4 ኮከብና ከዚያ በላይ",
  verified: "የተረጋገጡ ሱቆች ብቻ",
  inStock: "ያለ ዕቃ",
  show: (n) => `${n.toLocaleString("en-US")} ዕቃ አሳይ`,
  showClosest: "የሚቀርቡትን አሳይ",
  allOf: (n, group) => `ሁሉም ${n}፦ ${group}`,
  drops: "ዋጋ የቀነሱ",
  all: "ሁሉም",
  categories: "ዓይነቶች",
};

export type FindWords = typeof en;
export const tf = (): FindWords => (language() === "am" ? am : en);
