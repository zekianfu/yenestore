import { useEffect, useState } from "react";
import { t } from "../lib/i18n";

/** A thin grey line under the top bar while the phone has no internet. */
export function OfflineBar() {
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  if (!offline) return null;
  return (
    <div className="offline" role="status">
      {t().offlineBar}
    </div>
  );
}
