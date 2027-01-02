import { describe, expect, it } from "vitest";
import { readLook, writeLook } from "./find";
import { AT_FIRST, FRAME_IN, inFrame, placed, within } from "./photo-find";

const box = { w: 400, h: 500 };
const wide = { w: 4000, h: 3000 };
const tall = { w: 1000, h: 3000 };

describe("the photo under the frame", () => {
  it("fills the box, in the middle", () => {
    const p = placed(AT_FIRST, box, wide);
    expect(p.height).toBeCloseTo(500);
    expect(p.top).toBeCloseTo(0);
    expect(p.left).toBeCloseTo((400 - p.width) / 2);
  });

  it("can't be moved off the box, or made smaller than it", () => {
    for (const photo of [wide, tall])
      for (const lie of [
        { x: 9999, y: 9999, zoom: 1 },
        { x: -9999, y: -9999, zoom: 0.2 },
        { x: 50, y: -700, zoom: 99 },
      ]) {
        const p = placed(within(lie, box, photo), box, photo);
        expect(p.left).toBeLessThanOrEqual(0.001);
        expect(p.top).toBeLessThanOrEqual(0.001);
        expect(p.left + p.width).toBeGreaterThanOrEqual(box.w - 0.001);
        expect(p.top + p.height).toBeGreaterThanOrEqual(box.h - 0.001);
      }
  });

  it("is cut to the square inside the frame, never past the photo's edge", () => {
    for (const photo of [wide, tall])
      for (const lie of [AT_FIRST, { x: 9999, y: 9999, zoom: 3 }, { x: -9999, y: -9999, zoom: 2 }]) {
        const c = inFrame(within(lie, box, photo), box, photo);
        expect(c.x).toBeGreaterThanOrEqual(0);
        expect(c.y).toBeGreaterThanOrEqual(0);
        expect(c.x + c.side).toBeLessThanOrEqual(photo.w);
        expect(c.y + c.side).toBeLessThanOrEqual(photo.h);
      }
    // At first: the frame is near the top, so the middle of the cut is above the photo's middle.
    const c = inFrame(AT_FIRST, box, wide);
    expect(c.side).toBeCloseTo((400 * (1 - 2 * FRAME_IN) * 3000) / 500);
    expect(c.x + c.side / 2).toBeCloseTo(2000);
    expect(c.y + c.side / 2).toBeLessThan(1500);
  });
});

it("a photo's numbers stay in the search's address, beside filters and words", () => {
  const v = "aB-_".repeat(128);
  const text = writeLook({ v, q: "leather", tags: ["cat:bags"] });
  expect(readLook(text)).toMatchObject({ v, q: "leather", tags: ["cat:bags"] });
  expect(readLook(text.slice(0, -1)).v).toBeNull();
  expect(readLook("q=bag").v).toBeNull();
});
