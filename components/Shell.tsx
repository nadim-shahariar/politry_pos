"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import MenuBar from "./MenuBar";
import ChildWindow, { type WindowState } from "./ChildWindow";
import ScreenHost from "./ScreenHost";
import LoginDialog from "./LoginDialog";
import { getScreen } from "@/lib/screens";
import type { AuthSession } from "@/lib/auth";

const APP_TITLE =
  "AccinV Plus (Accounting & Inventory Solutions for M. M. Ali Shah Poultry Complex)";

export default function Shell() {
  const [wins, setWins] = useState<WindowState[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [statuses, setStatuses] = useState<Record<number, string>>({});
  const [session, setSession] = useState<AuthSession | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loginOpen, setLoginOpen] = useState(false);
  const idRef = useRef(1);
  const zRef = useRef(10);

  useEffect(() => {
    fetch("/api/auth/session", { cache: "no-store" })
      .then((response) => response.json())
      .then((result) => {
        setSession(result.session ?? null);
        setLoginOpen(!result.session);
      })
      .catch(() => setLoginOpen(true))
      .finally(() => setAuthLoading(false));
  }, []);

  useEffect(() => {
    function resizeActiveWindow(event: Event) {
      const detail = (event as CustomEvent<{ width: number; height: number }>).detail;
      if (!detail || activeId === null) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = Math.min(detail.width, vw - 80);
      const height = Math.min(detail.height, vh - 140);
      setWins((current) =>
        current.map((win) =>
          win.id === activeId
            ? {
                ...win,
                w: width,
                h: height,
                x: Math.max(24, Math.round((vw - width) / 2)),
                y: Math.max(16, Math.round((vh - height) / 3)),
                maximized: false,
              }
            : win
        )
      );
    }

    window.addEventListener("accinv:resize-active-window", resizeActiveWindow);
    return () => window.removeEventListener("accinv:resize-active-window", resizeActiveWindow);
  }, [activeId]);

  const focus = useCallback((id: number) => {
    zRef.current += 1;
    setWins((w) => w.map((x) => (x.id === id ? { ...x, z: zRef.current, minimized: false } : x)));
    setActiveId(id);
  }, []);

  const openScreen = useCallback(
    (menuId: number, fallbackTitle: string) => {
      if (!session) {
        setLoginOpen(true);
        return;
      }
      const cfg = getScreen(menuId);
      const title = cfg?.title ?? fallbackTitle;
      setWins((current) => {
        const existing = current.find((w) => w.menuId === menuId);
        zRef.current += 1;
        if (existing) {
          setActiveId(existing.id);
          return current.map((w) =>
            w.id === existing.id ? { ...w, minimized: false, z: zRef.current } : w
          );
        }
        const id = idRef.current++;
        const idx = current.length % 8;
        const vw = typeof window !== "undefined" ? window.innerWidth : 1400;
        const vh = typeof window !== "undefined" ? window.innerHeight : 900;
        const preferredWidth = cfg?.kind === "custom" ? cfg.windowWidth : undefined;
        const preferredHeight = cfg?.kind === "custom" ? cfg.windowHeight : undefined;
        const w = Math.min(preferredWidth ?? 1040, vw - 80);
        const h = Math.min(preferredHeight ?? 680, vh - 140);
        setActiveId(id);
        return [
          ...current,
          {
            id,
            menuId,
            title,
            x: preferredWidth ? Math.max(24, Math.round((vw - w) / 2)) : 24 + idx * 26,
            y: preferredHeight ? Math.max(16, Math.round((vh - h) / 3)) : 16 + idx * 26,
            w,
            h,
            z: zRef.current,
            minimized: false,
            maximized: cfg?.kind === "custom" && ["salesInvoice", "creditVoucherCash", "paymentReceiveCash"].includes(cfg.componentKey),
          },
        ];
      });
    },
    [session]
  );

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setSession(null);
    setWins([]);
    setActiveId(null);
    setStatuses({});
    setLoginOpen(true);
  }, []);

  const close = useCallback((id: number) => {
    setWins((w) => w.filter((x) => x.id !== id));
    setActiveId((cur) => (cur === id ? null : cur));
  }, []);

  // Deep link: /?open=<menuId> opens that module on load.
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("open");
    if (authLoading || !session || !raw) return;
    const id = Number(raw);
    if (!Number.isNaN(id) && getScreen(id)) {
      openScreen(id, "Module");
    }
  }, [authLoading, openScreen, session]);

  const minimize = useCallback((id: number) => {
    setWins((w) => w.map((x) => (x.id === id ? { ...x, minimized: true } : x)));
    setActiveId((current) => (current === id ? null : current));
  }, []);

  const maximize = useCallback((id: number) => {
    setWins((w) => w.map((x) => (x.id === id ? { ...x, maximized: !x.maximized } : x)));
  }, []);

  const geometry = useCallback((id: number, patch: Partial<WindowState>) => {
    setWins((w) => w.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  }, []);

  const setStatusFor = useCallback((id: number, text: string) => {
    setStatuses((s) => (s[id] === text ? s : { ...s, [id]: text }));
  }, []);

  const activeStatus = activeId !== null ? statuses[activeId] ?? "Ready" : "Ready";

  return (
    <div className="flex h-screen w-screen flex-col p-1.5" style={{ background: "#0d2b4a" }}>
      <div className="win-window flex min-h-0 flex-1 flex-col">
        {/* application title bar */}
        <div className="win-titlebar flex h-[28px] items-center justify-between px-2">
          <span className="truncate text-[12px] font-bold">{APP_TITLE}</span>
          <div className="flex items-center gap-1 text-[11px]" style={{ color: "#2a3f52" }}>
            <span className="px-1">─</span>
            <span className="px-1">▢</span>
            <span className="px-1">✕</span>
          </div>
        </div>

        <MenuBar
          onOpen={openScreen}
          onExit={() => setWins([])}
          authenticated={Boolean(session)}
          onLoginRequest={() => setLoginOpen(true)}
          onLogout={logout}
        />

        {/* toolbar */}
        <div className="flex h-[26px] items-center gap-1 border-b border-[#8fb2d6] px-2"
          style={{
            background: "linear-gradient(to bottom,#f7fbff,#e4eef9)",
            pointerEvents: session ? "auto" : "none",
            opacity: session ? 1 : 0.55,
          }}>
          {[
            { icon: "⏮", title: "First" },
            { icon: "◀", title: "Previous" },
            { icon: "▶", title: "Next" },
            { icon: "⏭", title: "Last" },
          ].map((b) => (
            <ToolbarButton key={b.title} icon={b.icon} title={b.title} />
          ))}
          <span className="mx-1 h-[16px] w-px bg-[#c3d4e6]" />
          <ToolbarButton icon="▶" title="Play" />
          <ToolbarButton icon="⏸" title="Pause" />
          <ToolbarButton icon="■" title="Stop" />
          <span className="mx-1 h-[16px] w-px bg-[#c3d4e6]" />
          <ToolbarButton icon="＋" title="Add" />
          <ToolbarButton icon="🔍" title="Find" onClick={() => openScreen(3, "Open")} />
          <span className="mx-1 h-[16px] w-px bg-[#c3d4e6]" />
          <ToolbarButton icon="✕" title="Close" onClick={() => setWins([])} />
        </div>

        {/* workspace */}
        <div className="workspace relative min-h-0 flex-1 overflow-hidden">
          {wins.length === 0 ? (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center text-white/85">
              <div className="text-[20px] font-semibold drop-shadow">
                M. M. Ali Shah Poultry Complex
              </div>
              <div className="mt-1 text-[13px] drop-shadow">
                Use the menu bar above to open a module.
              </div>
            </div>
          ) : null}

          {wins.map((w) => (
            <ChildWindow
              key={w.id}
              win={w}
              active={activeId === w.id}
              onFocus={focus}
              onClose={close}
              onMinimize={minimize}
              onMaximize={maximize}
              onGeometry={geometry}
              statusText={statuses[w.id] ?? "Ready"}
            >
              <ScreenHost
                menuId={w.menuId}
                onStatus={(t) => setStatusFor(w.id, t)}
                onOpen={openScreen}
                onExit={() => setWins([])}
              />
            </ChildWindow>
          ))}
          {!authLoading && loginOpen && !session ? (
            <LoginDialog
              onAuthenticated={(authenticatedSession) => {
                setSession(authenticatedSession);
                setLoginOpen(false);
              }}
            />
          ) : null}
        </div>

        {wins.some((w) => w.minimized) ? (
          <div
            className="flex max-h-[112px] shrink-0 flex-wrap items-start gap-1 overflow-y-auto border-t border-[#8fb2d6] bg-[#dbe8f6] p-1"
            role="region"
            aria-label="Minimized tasks"
          >
            {wins.filter((w) => w.minimized).map((w) => (
              <button
                key={w.id}
                type="button"
                className="win-titlebar flex h-[28px] w-[200px] max-w-full items-center gap-2 rounded-[2px] border border-[#8fb2d6] px-2 text-left text-[11px] font-semibold hover:brightness-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#20527d]"
                title={`Restore ${w.title}`}
                aria-label={`Restore ${w.title}`}
                onClick={() => focus(w.id)}
              >
                <span className="min-w-0 flex-1 truncate">{w.title}</span>
                <span aria-hidden="true">❐</span>
              </button>
            ))}
          </div>
        ) : null}

        {/* taskbar */}
        <div className="statusbar flex h-[26px] items-center gap-2 px-2">
          <span className="text-[11px] font-semibold" style={{ color: "#20527d" }}>
            AccinV Plus
          </span>
          <div className="flex flex-1 items-center gap-1 overflow-hidden">
            {wins.filter((w) => !w.minimized).map((w) => (
              <button
                key={w.id}
                className="truncate rounded-[2px] border px-2 py-[2px] text-[11px]"
                style={{
                  maxWidth: 200,
                  borderColor: "#9bb5cf",
                  background:
                    activeId === w.id && !w.minimized
                      ? "linear-gradient(to bottom,#cfe4fb,#b3d3f4)"
                      : "linear-gradient(to bottom,#f4f8fc,#e2ebf4)",
                }}
                onClick={() => (w.minimized || activeId !== w.id ? focus(w.id) : minimize(w.id))}
              >
                {w.title}
              </button>
            ))}
          </div>
          <span className="text-[11px]" style={{ color: "#3a5064" }}>
            {session ? `${session.userName} (${session.userType}) · ${activeStatus}` : "Login required"}
          </span>
        </div>
      </div>
    </div>
  );
}

function ToolbarButton({
  icon,
  title,
  onClick,
}: {
  icon: string;
  title: string;
  onClick?: () => void;
}) {
  return (
    <button
      title={title}
      onClick={onClick}
      className="flex h-[20px] w-[24px] items-center justify-center rounded-[2px] border border-transparent text-[11px] leading-none hover:border-[#9cc0e6]"
      style={{ background: "transparent", color: "#2a4a68", cursor: onClick ? "pointer" : "default" }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = "linear-gradient(to bottom,#e6f1fc,#cfe3f8)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = "transparent";
      }}
    >
      {icon}
    </button>
  );
}
