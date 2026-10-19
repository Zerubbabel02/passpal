"use client";
import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { Icon } from "./Icon";

// Page header for full-screen pages: back arrow (or close cross), title, optional right-hand action.
export function PageHead({ title, right, back, close }: { title: string; right?: ReactNode; back?: string; close?: boolean }) {
  return (
    <div className="flex items-center justify-between" style={{ minHeight: 48, marginBottom: 6, gap: 10 }}>
      <div className="flex items-center gap-2" style={{ minWidth: 0 }}>
        {back && (
          <Link href={back} className={close ? "fa" : "ib"} style={close ? { padding: 6 } : { width: 40, height: 40 }} aria-label={close ? "Close" : "Back"}>
            <Icon name={close ? "close" : "chevl"} size={close ? 26 : 20} sw={3} />
          </Link>
        )}
        {title && <h1 className="h1" style={{ fontSize: back ? 24 : 30, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</h1>}
      </div>
      {right}
    </div>
  );
}

// Slide-up sheet with a dimmed background. Tap outside or press Escape to close.
export function BottomSheet({ open, onClose, children, style }: { open: boolean; onClose?: () => void; children: ReactNode; style?: React.CSSProperties }) {
  useEffect(() => {
    if (!open || !onClose) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet sheet-up" role="dialog" style={style}>{children}</div>
    </>
  );
}
