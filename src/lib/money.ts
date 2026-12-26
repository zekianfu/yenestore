const fmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/** 6200000 santim → "62,000" (for places that say ETB in the label) */
export function amount(santim: number): string {
  return fmt.format(santim / 100);
}

/** 6200000 santim → "ETB 62,000", the way picture 1 writes prices. */
export function etb(santim: number): string {
  return `ETB ${fmt.format(santim / 100)}`;
}
