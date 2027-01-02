import { kindIcon, useKinds } from "../lib/kinds";
/** Small line icons in the style of the pictures (SF Symbols-like, 1.8 px strokes). */
const PATHS: Record<string, string> = {
  search:
    "M11 4a7 7 0 1 0 4.2 12.6L20 21.4 21.4 20l-4.8-4.8A7 7 0 0 0 11 4Zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z",
  bag: "M6 8h12l-1 12H7L6 8Zm3 0V6a3 3 0 0 1 6 0v2",
  shop: "M4 9 6 4h12l2 5M4 9v11h16V9M4 9h16M9 20v-6h6v6",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  cash: "M3 7h18v10H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z",
  truck: "M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  pin: "M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  phone:
    "M6.6 3h2.6l1.6 4.2-2 1.4a11 11 0 0 0 5.6 5.6l1.4-2 4.2 1.6v2.6A2.6 2.6 0 0 1 17.4 19 14.4 14.4 0 0 1 4 5.6 2.6 2.6 0 0 1 6.6 3Z",
  chat: "M4 5h16v11H9l-5 4V5Z",
  check: "M5 12.5 10 17 19 7",
  pause: "M9 5v14M15 5v14",
  block: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM5.6 5.6l12.8 12.8",
  tag: "M4 4h8l8 8-8 8-8-8zM8 8h.01",
  chev: "M9 6l6 6-6 6",
  device: "M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm3 15h2",
  shirt: "M8 4 4 7l2 4 2-1v10h8V10l2 1 2-4-4-3a4 4 0 0 1-8 0Z",
  box: "M4 8l8-4 8 4v8l-8 4-8-4V8Zm0 0 8 4 8-4M12 12v8",
  car: "M5 16V12l2-5h10l2 5v4M3 12h18M5 16h14v2H5zM7.5 14h.01M16.5 14h.01M6 18v2M18 18v2",
  key: "M14.5 4a5.5 5.5 0 1 1-3.9 9.4L4 20H2v-2l1-1h2v-2h2l1.6-1.6A5.5 5.5 0 0 1 14.5 4Zm2 3.5h.01",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v5l3 2",
  globe:
    "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c2.5 2.7 3.5 5.7 3.5 9s-1 6.3-3.5 9c-2.5-2.7-3.5-5.7-3.5-9S9.5 5.7 12 3Z",
  share: "M12 3v12M7 8l5-5 5 5M5 13v7h14v-7",
  brush: "M14.5 4.5 19.5 9.5 11 18H6v-5l8.5-8.5ZM12.5 6.5l5 5",
  camera: "M4 8h3l2-3h6l2 3h3v11H4V8Zm8 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  people:
    "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9a6 6 0 0 1 12 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.3A6 6 0 0 1 21 20",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  up: "M12 20V5M6 11l6-6 6 6",
  plus: "M12 5v14M5 12h14",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-2.5-11.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.5V14m0 3h.01",
  flag: "M6 21V4m0 0h11l-2.5 4L17 12H6",
  trash: "M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13",
  home: "M3 11l9-7 9 7v9h-6v-6H9v6H3z",
  bell: "M6 16v-5a6 6 0 0 1 12 0v5l2 2H4l2-2Zm4 4a2 2 0 0 0 4 0",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9Z",
  menu: "M4 7h16M4 12h16M4 17h16",
  sliders: "M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4",
  alert: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v5m0 3.5h.01",
  doc: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  book: "M6 3h12v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM4 19a2 2 0 0 1 2-2h12M9 7h5",
  lock: "M6 11h12v9H6zM9 11V7.5a3 3 0 0 1 6 0V11",
  chart: "M5 20v-8M10 20V5M15 20v-6M20 20V9",
  // A loudspeaker, for ads.
  megaphone: "M4 10v4h3l7 4V6l-7 4H4Zm13-1.5a4.5 4.5 0 0 1 0 7M7 14l1 5h2.5l-1-5",
  // The search (1 Jan 2027)
  x: "M6.5 6.5l11 11M17.5 6.5l-11 11",
  down: "M6 9.5l6 6 6-6",
  fill: "M17 17 7.5 7.5M7.5 15V7.5H15",
  grid: "M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z",
  shoe: "M3 7v10.5h18V15a3 3 0 0 0-2.3-2.9L14 11l-3-4-2.5 2L6 7H3Zm0 7.5h18M11.5 9.8l2-1M13.2 12l1.8-1",
  dress: "M9 3l3 3 3-3 1.2 4.5L14 11l4.5 9.5h-13L10 11 7.8 7.5 9 3Zm1 8h4",
  drop: "M12 3.5c3.4 4 5.5 6.9 5.5 10a5.5 5.5 0 0 1-11 0c0-3.1 2.1-6 5.5-10Zm-2.6 10.3a2.7 2.7 0 0 0 2.3 2.7",
  food: "M4 11.5h16a8 8 0 0 1-5 7.2V20H9v-1.3a8 8 0 0 1-5-7.2ZM8.5 8.5v-3M12 8.5v-4M15.5 8.5v-3",
  fridge: "M6.5 3.5h11v17h-11zM6.5 10h11M9.5 6v1.5M9.5 12.5v3",
  gift: "M4 8.5h16v4H4zM5.5 12.5v8h13v-8M12 8.5v12M12 8.5C10.5 4.5 6.5 4 7 6.5c.3 1.4 2.5 2 5 2Zm0 0c1.5-4 5.5-4.5 5-2-.3 1.4-2.5 2-5 2Z",
  laptop: "M5.5 5h13v10h-13zM2.5 19h19l-3-4h-13l-3 4Z",
  plug: "M9 3.5V8M15 3.5V8M6.5 8h11v3a5.5 5.5 0 0 1-11 0V8Zm5.5 8.5v4",
  pot: "M5 10h14v6.5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V10ZM3.5 10h17M9.5 6.5h5M2.5 13.5H5M19 13.5h2.5",
  ring: "M12 20.5a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM9.5 3.5h5l1.5 2-4 3-4-3 1.5-2Z",
  sofa: "M5.5 11V8a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v3M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v4.5H3V13ZM6 17.5v2M18 17.5v2",
  tool: "M20.5 7.5 17 11l-2.5-.5L14 8l3.5-3.5a4.5 4.5 0 0 0-6 5.5l-7.3 7.3a1.9 1.9 0 0 0 2.7 2.7L14.2 12.7a4.5 4.5 0 0 0 6.3-5.2Z",
  toy: "M12 20.5a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM7.4 10.7a2.7 2.7 0 1 1 2.3-4.4M16.6 10.7a2.7 2.7 0 1 0-2.3-4.4M10 13.5h.01M14 13.5h.01M10.5 16.5c1 .7 2 .7 3 0",
  tv: "M3.5 5h17v11.5h-17zM8.5 20h7",
  wheel:
    "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-6a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM12 3v6M12 15v6M3 12h6M15 12h6",
  ball: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13 3.8 2.8-1.5 4.4H9.7l-1.5-4.4L12 8Zm0-5v5M20.6 9.5l-4.8 1.3M17.3 19.3l-3-4.1M6.7 19.3l3-4.1M3.4 9.5l4.8 1.3",
  // Auctions and buy together (2 Jan 2027)
  gavel: "M13.5 4.5l6 6M11.5 6.5l6 6M12.5 5.5l-5 5 6 6 5-5M10 13.5 3.5 20M12 20.5h8.5",
  trophy: "M7 4h10v6a5 5 0 0 1-10 0V4ZM7 6H4c0 3 1 4.5 3 5M17 6h3c0 3-1 4.5-3 5M12 15v3.5M8.5 20h7",
  again: "M19 12a7 7 0 1 1-2.1-5M19 4v4h-4",
  heart: "M12 20.3C6.4 16.2 3.3 13 3.3 9.3a4.6 4.6 0 0 1 8.7-2.1 4.6 4.6 0 0 1 8.7 2.1c0 3.7-3.1 6.9-8.7 11Z",
  warn: "M12 4 3 19.5h18L12 4ZM12 10v4.5M12 17h.01",
  // A shopping cart, as the picture's Cart tab.
  cart: "M3 4h2.2l2.3 10.6a1.2 1.2 0 0 0 1.2.9h8.5a1.2 1.2 0 0 0 1.2-.9L20.2 8H6.1M8.5 20a1 1 0 1 0 2 0a1 1 0 1 0-2 0M16 20a1 1 0 1 0 2 0a1 1 0 1 0-2 0",
};

export function Icon({ name, size = 20, stroke = 1.8 }: { name: string; size?: number; stroke?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name] ?? ""} />
    </svg>
  );
}

/** Product picture, or a simple drawing of the shop type while the shop has no photo yet. */
export function ProductArt({ src, type, size = 56 }: { src?: string | null; type: string; size?: number }) {
  const kinds = useKinds();
  if (src) return <img src={src} alt="" loading="lazy" />;
  return <Icon name={kindIcon(type, kinds)} size={size} stroke={1.2} />;
}
