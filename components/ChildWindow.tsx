"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { triggerSaveShortcut, triggerPrintShortcut } from "@/lib/saveShortcut";

export type WindowState = {
  id: number;
  menuId: number;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  minimized: boolean;
  maximized: boolean;
};

type Props = {
  win: WindowState;
  active: boolean;
  children: ReactNode;
  onFocus: (id: number) => void;
  onClose: (id: number) => void;
  onMinimize: (id: number) => void;
  onMaximize: (id: number) => void;
  onGeometry: (id: number, patch: Partial<WindowState>) => void;
  statusText?: string;
};

export default function ChildWindow({
  win,
  active,
  children,
  onFocus,
  onClose,
  onMinimize,
  onMaximize,
  onGeometry,
  statusText,
}: Props) {
  const windowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!active || win.minimized) return;
    const onKeyDown = (event: KeyboardEvent) => { if (windowRef.current) { triggerSaveShortcut(event, windowRef.current); triggerPrintShortcut(event, windowRef.current); } };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [active, win.minimized]);

  const [dragging, setDragging] = useState(false);
  const dragOffset = useRef({ x: 0, y: 0 });

  const onMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (win.maximized) return;
      setDragging(true);
      dragOffset.current = { x: e.clientX - win.x, y: e.clientY - win.y };
      e.preventDefault();
    },
    [win.maximized, win.x, win.y]
  );

  useEffect(() => {
    if (!dragging) return;
    function onMove(e: MouseEvent) {
      const nx = e.clientX - dragOffset.current.x;
      const ny = e.clientY - dragOffset.current.y;
      onGeometry(win.id, { x: Math.max(0, nx), y: Math.max(0, ny) });
    }
    function onUp() {
      setDragging(false);
    }
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
  }, [dragging, onGeometry, win.id]);

  const style: React.CSSProperties = win.maximized
    ? { left: 0, top: 0, right: 0, bottom: 0, zIndex: win.z, position: "absolute" }
    : {
        left: `clamp(0px, ${win.x}px, calc(100% - min(${win.w}px, 100%)))`,
        top: `clamp(0px, ${win.y}px, calc(100% - min(${win.h}px, 100%)))`,
        width: win.w,
        height: win.h,
        maxWidth: "100%",
        maxHeight: "100%",
        zIndex: win.z,
        position: "absolute",
      };

  return (
    <div
      ref={windowRef}
      className="child-window win-window flex min-h-0 min-w-0 flex-col"
      style={{ ...style, display: win.minimized ? "none" : undefined }}
      aria-hidden={win.minimized || undefined}
      onMouseDown={() => {
        if (!active) onFocus(win.id);
      }}
    >
      <div
        className={`win-titlebar flex h-[26px] shrink-0 select-none items-center justify-between px-2 ${
          active ? "" : "inactive"
        }`}
        onMouseDown={onMouseDown}
        onDoubleClick={() => onMaximize(win.id)}
      >
        <span className="truncate text-[12px] font-semibold">{win.title}</span>
        <div className="flex items-center gap-1">
          <TitleButton label="–" onClick={() => onMinimize(win.id)} />
          <TitleButton label={win.maximized ? "❐" : "□"} onClick={() => onMaximize(win.id)} />
          <TitleButton label="✕" danger onClick={() => onClose(win.id)} />
        </div>
      </div>

      <div className="child-window-content min-h-0 flex-1 overflow-hidden bg-[#eef4fa]">{children}</div>

      <div className="statusbar flex h-[20px] shrink-0 items-center px-2 text-[11px]" style={{ color: "#3a5064" }}>
        {statusText ?? "Ready"}
      </div>
    </div>
  );
}

function TitleButton({
  label,
  onClick,
  danger,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      className="flex h-[17px] w-[21px] items-center justify-center rounded-[2px] border border-[#8fb2d6] text-[10px] leading-none"
      style={{
        background: danger
          ? "linear-gradient(to bottom,#f7c8c0,#e8897c)"
          : "linear-gradient(to bottom,#fbfdff,#dbe8f6)",
        color: danger ? "#fff" : "#2a3f52",
      }}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {label}
    </button>
  );
}
