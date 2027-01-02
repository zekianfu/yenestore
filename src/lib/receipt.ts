import { useState } from "react";
import type { PayMethod } from "./api";
import { t } from "./i18n";
import { referenceOk } from "./letters";
import { hapticNotify } from "./telegram";

/** What PayForm needs to send a payment made by hand: how, the number, and the receipt's photo. */
export function useReceipt(
  methods: PayMethod[],
  upload: (f: File) => Promise<{ key: string; preview: string }>,
) {
  const [method, setMethod] = useState<PayMethod | null>(null);
  const [reference, setReference] = useState("");
  const [receipt, setReceipt] = useState<{ key: string; preview: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = async (f: File) => {
    setUploading(true);
    setError(null);
    try {
      setReceipt(await upload(f));
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : t().errSomething);
    } finally {
      setUploading(false);
    }
  };
  const m = method ?? methods[0] ?? null;
  const ready = m !== null && referenceOk(reference) && receipt !== null && !uploading;
  return {
    error,
    ready,
    /** What is still missing, in words; null while a photo is on its way. */
    missing: uploading || ready ? null : !referenceOk(reference) ? t().needReference : t().needReceipt,
    dirty: reference !== "" || receipt !== null,
    /** Handed to PayForm as it is. */
    form: {
      method,
      onMethod: setMethod,
      reference,
      onReference: setReference,
      hasReceipt: receipt !== null,
      preview: receipt?.preview ?? null,
      uploading,
      onPickReceipt: (f: File) => void pick(f),
    },
    body: () => ({ method: m!, reference: reference.trim(), receiptKey: receipt!.key }),
  };
}
