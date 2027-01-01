import { initials } from "../lib/initials";

const COLOURS = ["#5856d6", "#0f766e", "#b45309", "#2a78c0", "#be185d", "#4d7c0f"];

/** A person's initials in a round colour, the same colour every time. */
export const Face = ({ p }: { p: { id: number; name: string } }) => (
  <div className="tile av face" style={{ background: COLOURS[p.id % COLOURS.length] }}>
    {initials(p.name)}
  </div>
);
