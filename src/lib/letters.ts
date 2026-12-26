/** Letters as the server counts them: spaces at the ends dropped, runs of spaces as one. */
export function letters(text: string): number {
  return text.replace(/\s+/g, " ").trim().length;
}

/** A transaction number as the server accepts it (spaces ignored, 4 to 40 of A-Z 0-9 - /). */
export function referenceOk(raw: string): boolean {
  return /^[A-Z0-9][A-Z0-9\-/]{3,39}$/.test(raw.toUpperCase().replace(/\s+/g, ""));
}
