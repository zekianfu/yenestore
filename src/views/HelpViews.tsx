import { useState } from "react";
import { Icon } from "../components/Icon";
import { api, type ReportReason } from "../lib/api";
import { t } from "../lib/i18n";
import { ts } from "../lib/i18n-sell";
import { useLoad } from "../lib/load";
import { haptic, hapticNotify, openTelegram } from "../lib/telegram";
import { Center, Chev, Notice, PageTitle } from "./common";
import { useLeaveGuard } from "../lib/leave-guard";

const REASONS: ReportReason[] = ["fake", "misleading", "scam", "offensive", "other"];

/** Help (☰ → Help): Yene Store's Telegram contact when one is set, and short answers. */
export function HelpView() {
  const w = t();
  // The contact is optional: the answers show even if it can't be loaded.
  const help = useLoad(() => api<{ contact: string | null }>("/help"), []);
  const contact = help.data?.contact ?? null;
  return (
    <div className="app">
      <PageTitle text={w.help} />
      {contact && (
        <div className="g">
          <button
            className="it tall"
            onClick={() => {
              haptic();
              openTelegram(`https://t.me/${contact}`);
            }}
          >
            <div className="tile" style={{ background: "#007aff" }}>
              <Icon name="chat" size={18} />
            </div>
            <span>
              {w.helpContact}
              <small className="sub">{w.helpContactSub}</small>
            </span>
            <Chev />
          </button>
        </div>
      )}
      <div className="gl">{w.helpQuestions}</div>
      <div className="g">
        {w.helpFaq.map(([q, a]) => (
          <div className="it tall" key={q}>
            <span>
              {q}
              <small className="sub" style={{ whiteSpace: "normal" }}>
                {a}
              </small>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Reporting a shop, or one of its items: a reason, optional words, Send. */
export function ReportView({
  code,
  product,
  title,
  path = `/shops/${code}/reports`,
}: {
  code?: string;
  product?: string;
  title: string;
  /** Something a person sells, or a conversation: these have an address of their own. */
  path?: string;
}) {
  const w = t();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<"sent" | "already" | null>(null);
  useLeaveGuard(!busy && !done && note.trim() !== "");
  const secret = code ? w.reportPrivate : ts().reportSecret;

  if (done) return <Center title={done === "sent" ? w.reportSent : w.reportAlready} text={secret} />;

  const send = async () => {
    if (!reason || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ already: boolean }>(path, {
        method: "POST",
        body: { reason, ...(product ? { product } : {}), ...(note.trim() ? { note: note.trim() } : {}) },
      });
      hapticNotify("success");
      setDone(res.already ? "already" : "sent");
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : w.tryAgain);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app">
      <PageTitle text={w.reportTitle} />
      <p className="lead">{title}</p>
      <div className="gl">{w.reportWhat}</div>
      <div className="g">
        {REASONS.map((r) => (
          <button
            key={r}
            className="it"
            onClick={() => {
              haptic();
              setReason(r);
            }}
          >
            <span>{w.reportReason[r]}</span>
            {reason === r && (
              <span style={{ color: "var(--a-ink, var(--a))", flex: "none" }}>
                <Icon name="check" size={20} />
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="gl">{w.reportNote}</div>
      <div style={{ padding: "0 16px" }}>
        <textarea
          className="reason"
          rows={3}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <p className="gl">{secret}</p>
      {error && <Notice text={error} error />}
      <div className="bar">
        <button className="pill blue" disabled={!reason || busy} onClick={() => void send()}>
          {busy ? w.loading : w.reportSend}
        </button>
      </div>
    </div>
  );
}
