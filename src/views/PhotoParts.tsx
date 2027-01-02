import { useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { apiBlob } from "../lib/api";
import { t } from "../lib/i18n";
import { ts } from "../lib/i18n-sell";

/** Photos people add to a thing they sell, a review or a problem, and how those are looked at. */
export interface Picked {
  key: string;
  url: string | null;
}

/** A row of photos with a place to add more. Tap a photo to make it the first one or remove it. */
export function PhotoPicks({
  photos,
  onChange,
  max,
  upload,
  onBusy,
  onError,
}: {
  photos: Picked[];
  onChange: (fn: (p: Picked[]) => Picked[]) => void;
  max: number;
  upload: (file: File) => Promise<{ key: string; preview: string }>;
  onBusy?: (busy: boolean) => void;
  onError: (text: string) => void;
}) {
  const w = t();
  const input = useRef<HTMLInputElement>(null);
  const [waiting, setWaiting] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const at = photos.findIndex((p) => p.key === picked);
  const add = async (files: FileList | null) => {
    const list = Array.from(files ?? []).slice(0, Math.max(0, max - photos.length - waiting));
    if (!list.length) return;
    setWaiting((n) => n + list.length);
    onBusy?.(true);
    // One after the other: kinder to a slow connection, and they stay in the order chosen.
    for (const file of list) {
      try {
        const up = await upload(file);
        onChange((p) => [...p, { key: up.key, url: up.preview }]);
      } catch (err) {
        onError(err instanceof Error ? err.message : w.tryAgain);
      } finally {
        setWaiting((n) => n - 1);
      }
    }
    onBusy?.(false);
  };
  return (
    <>
      <div className="pstrip">
        {photos.map((p, i) => (
          <button
            key={p.key}
            className={`pthumb${picked === p.key ? " sel" : ""}`}
            aria-label={ts().photoN(i + 1)}
            onClick={() => setPicked(picked === p.key ? null : p.key)}
          >
            {p.url && <img src={p.url} alt="" />}
            {i === 0 && max > 3 && <span className="main">{w.mainPhoto}</span>}
          </button>
        ))}
        {Array.from({ length: waiting }, (_, i) => (
          <div key={i} className="pthumb skel">
            {w.uploading}
          </div>
        ))}
        {photos.length + waiting < max && (
          <button className="pthumb add" disabled={waiting > 0} onClick={() => input.current?.click()}>
            <Icon name="camera" size={22} />
            {w.photo}
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            void add(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {at >= 0 && (
        <div className="pactions">
          {at > 0 && (
            <button
              onClick={() => {
                onChange((p) => [p[at]!, ...p.filter((_, i) => i !== at)]);
                setPicked(null);
              }}
            >
              {w.makeMain}
            </button>
          )}
          <button
            style={{ color: "var(--red)" }}
            onClick={() => {
              onChange((p) => p.filter((_, i) => i !== at));
              setPicked(null);
            }}
          >
            {w.remove}
          </button>
        </div>
      )}
    </>
  );
}

/** A strip of small photos; a tap shows one large over the page, another tap closes it. */
export function PhotoStrip({ srcs, small }: { srcs: string[]; small?: boolean }) {
  const s = ts();
  const [open, setOpen] = useState<string | null>(null);
  if (!srcs.length) return null;
  return (
    <>
      <div className={`sl-strip${small ? " small" : ""}`}>
        {srcs.map((src, i) => (
          <button key={src} aria-label={s.photoN(i + 1)} onClick={() => setOpen(src)}>
            <img src={src} alt="" loading="lazy" />
          </button>
        ))}
      </div>
      {open && (
        <button className="sl-big" aria-label={s.shut} onClick={() => setOpen(null)}>
          <img src={open} alt="" />
        </button>
      )}
    </>
  );
}

/** Private photos (a problem with an order): read through the server, forgotten on leaving. */
export function PrivatePhotos({ path, count }: { path: string; count: number }) {
  const [srcs, setSrcs] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    const made: string[] = [];
    void Promise.all(
      Array.from({ length: count }, (_, i) =>
        apiBlob(`${path}/${i}`).then(
          (b) => {
            const url = URL.createObjectURL(b);
            made.push(url);
            return url;
          },
          () => null, // one that can't be read is left out
        ),
      ),
    ).then((all) => {
      if (alive) setSrcs(all.filter((x) => x !== null));
      else made.forEach((u) => URL.revokeObjectURL(u));
    });
    return () => {
      alive = false;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [path, count]);
  return <PhotoStrip srcs={srcs} />;
}
