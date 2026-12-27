/** The shop link without its code and https://, e.g. "yenestore.net/" or "t.me/yenestorebot?startapp=". */
export const linkPrefix = (link: string, code: string) => {
  const bare = link.replace(/^https:\/\//, "");
  return bare.endsWith(code) ? bare.slice(0, bare.length - code.length) : bare;
};
