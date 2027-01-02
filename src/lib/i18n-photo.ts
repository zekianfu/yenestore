import { language } from "./i18n";

/**
 * Words of the search with a photo (2 January 2027), in both languages.
 * The Amharic is a first draft: a native speaker should read it before buyers rely on it.
 */
const en = {
  title: "Search with a photo",
  frame: "Put the item inside the frame.",
  find: "Find this",
  finding: "Looking…",
  another: "Choose another photo",
  choose: "Choose a photo",
  private: "Your photo is only used to search. It isn't kept.",
  unreadable: "This photo can't be read. Please try another one.",
  looksLike: (category: string) => `Looks like: ${category}`,
  alike: "What looks like it",
  help: "Not it? Type a word to help",
  word: "For example: brown leather",
  mostAlike: "Most alike",
  nothing: "No shop has anything that looks like this today. Try another photo, or search with words.",
};

const am: typeof en = {
  title: "በፎቶ ይፈልጉ",
  frame: "ዕቃውን በክፈፉ ውስጥ ያድርጉት።",
  find: "ይህን ፈልግ",
  finding: "በመፈለግ ላይ…",
  another: "ሌላ ፎቶ ይምረጡ",
  choose: "ፎቶ ይምረጡ",
  private: "ፎቶዎ ለመፈለግ ብቻ ይጠቅማል። አይቀመጥም።",
  unreadable: "ይህ ፎቶ ሊነበብ አልቻለም። እባክዎ ሌላ ይሞክሩ።",
  looksLike: (category) => `የሚመስለው፦ ${category}`,
  alike: "ይህን የሚመስሉ",
  help: "አይደለም? ለመርዳት ቃል ይጻፉ",
  word: "ለምሳሌ፦ ቡናማ ቆዳ",
  mostAlike: "በጣም የሚመስል",
  nothing: "ዛሬ ይህን የሚመስል ዕቃ ያለው ሱቅ የለም። ሌላ ፎቶ ይሞክሩ፣ ወይም በቃላት ይፈልጉ።",
};

export const tph = () => (language() === "am" ? am : en);
