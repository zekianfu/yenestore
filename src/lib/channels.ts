import { api, type Channel, type ChannelsPage } from "./api";
import { tc } from "./i18n-channels";
import { useLoad } from "./load";

/** The shop's own Telegram channels and groups (views/ChannelViews.tsx). */
export const many = (n: number | null) => (n === null ? null : n.toLocaleString("en-US"));
export const channelSays = (c: Channel) =>
  c.kind === "channel" ? tc().channelOf(many(c.members)) : tc().groupOf(many(c.members));
/** The channels and groups a post can go to right now; none when the plan or the switch says no. */
export function usePostPlaces(code: string, editor: boolean): Channel[] {
  const page = useLoad(
    () => (editor ? api<ChannelsPage>(`/manage/${code}/channels`) : Promise.resolve(null)),
    [code, editor],
  );
  const d = page.data;
  return d?.on && d.allowed && d.open ? d.channels.filter((c) => c.canPost) : [];
}
