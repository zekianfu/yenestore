import { useEffect, useRef } from "react";
import { setClosingConfirm } from "./telegram";

/**
 * "Leave without saving?": a form with unsaved changes says so here, and the app asks before
 * Back, the menu, a tab or another page takes it away. Telegram also asks before the app is
 * closed while it is on. One form at a time (the page on top).
 */
let check: (() => boolean) | null = null;

/**
 * `stillDirty`, when given, is asked at the moment of leaving too: for something that happens
 * between the last render and the tap (a quiet save started as the field lost focus).
 * `null` leaves the asking to the page around this one.
 */
export function useLeaveGuard(dirty: boolean | null, stillDirty?: () => boolean) {
  const off = dirty === null;
  const latest = useRef(dirty ?? false);
  const still = useRef(stillDirty);
  useEffect(() => {
    still.current = stillDirty;
  });
  useEffect(() => {
    if (dirty === null) return;
    latest.current = dirty;
    setClosingConfirm(dirty);
  }, [dirty]);
  useEffect(() => {
    if (off) return;
    const fn = () => latest.current && (still.current?.() ?? true);
    check = fn;
    return () => {
      if (check === fn) check = null;
      setClosingConfirm(false);
    };
  }, [off]);
}

/** Whether leaving now would lose what was typed. */
export function leaveBlocked(): boolean {
  return check?.() ?? false;
}

let asker: ((move: () => void) => void) | null = null;

/** The app's "Leave without saving?" question (set once by App). */
export function setLeaveAsker(fn: ((move: () => void) => void) | null) {
  asker = fn;
}

/** A move inside a page (such as a sign-up step's Back) asks first, like a page change does. */
export function confirmLeave(move: () => void) {
  if (asker) asker(move);
  else move();
}

/** After a save, or when they chose to leave: the next move goes ahead without asking. */
export function allowLeave() {
  check = null;
  setClosingConfirm(false);
}
