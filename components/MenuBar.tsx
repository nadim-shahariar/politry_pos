"use client";

import { useEffect, useRef, useState } from "react";
import { MENU, type MenuNode } from "@/lib/menu";

type Props = {
  onOpen: (menuId: number, title: string) => void;
  onExit: () => void;
  authenticated: boolean;
  onLoginRequest: () => void;
  onLogout: () => void;
};

export default function MenuBar({ onOpen, onExit, authenticated, onLoginRequest, onLogout }: Props) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [dropdownLeft, setDropdownLeft] = useState(4);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenIndex(null);
        setHoverIndex(null);
      }
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  function activate(node: MenuNode) {
    if (node.children?.length) {
      setHoverIndex(node.id);
      return;
    }
    setOpenIndex(null);
    setHoverIndex(null);
    if (node.caption === "Exit") {
      onExit();
      return;
    }
    if (node.id === 2) {
      onLoginRequest();
      return;
    }
    if (node.screen === "databaseBackupDownload") {
      onOpen(119, node.caption);
      return;
    }
    onOpen(node.id, node.caption);
  }

  const visibleMenu = authenticated
    ? MENU
    : MENU.filter((root) => root.id === 1).map((root) => ({
        ...root,
        children: root.children?.filter((child) => child.id === 2),
      }));
  const openRoot = openIndex !== null ? visibleMenu[openIndex] : null;

  return (
    <div ref={barRef} className="relative">
      <div className="win-menubar flex items-stretch px-1">
        {visibleMenu.map((root, i) => (
          <div
            key={root.id}
            className={`menu-item ${openIndex === i ? "open" : ""}`}
            onMouseDown={(e) => {
              e.preventDefault();
              if (!root.children?.length) {
                activate(root);
                return;
              }
              setDropdownLeft(e.currentTarget.offsetLeft);
              setOpenIndex(openIndex === i ? null : i);
            }}
            onMouseEnter={(e) => {
              if (openIndex !== null) {
                setDropdownLeft(e.currentTarget.offsetLeft);
                setOpenIndex(i);
              }
            }}
          >
            {root.caption}
          </div>
        ))}
        {authenticated ? (
          <div
            className="menu-item ml-auto"
            onMouseDown={(e) => {
              e.preventDefault();
              setOpenIndex(null);
              onLogout();
            }}
          >
            Logout
          </div>
        ) : null}
      </div>

      {openRoot && (
        <Dropdown
          items={openRoot.children ?? []}
          onActivate={activate}
          onClose={() => {
            setOpenIndex(null);
            setHoverIndex(null);
          }}
          hoverId={hoverIndex}
          setHoverId={setHoverIndex}
          left={dropdownLeft}
        />
      )}
    </div>
  );
}

function Dropdown({
  items,
  onActivate,
  onClose,
  hoverId,
  setHoverId,
  left,
}: {
  items: MenuNode[];
  onActivate: (n: MenuNode) => void;
  onClose: () => void;
  hoverId: number | null;
  setHoverId: (id: number | null) => void;
  left: number;
}) {
  const [submenuId, setSubmenuId] = useState<number | null>(null);

  return (
    <div className="dropdown" style={{ left, top: "100%" }}>
      {items.map((item) => (
        <div key={item.id} className="relative">
          <div
            className="dropdown-item"
            onMouseEnter={() => {
              setSubmenuId(item.children?.length ? item.id : null);
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onActivate(item);
            }}
          >
            <span>{item.caption}</span>
            {item.children?.length ? <span className="text-[10px]">▶</span> : null}
          </div>
          {submenuId === item.id && item.children?.length ? (
            <SubMenu
              items={item.children}
              onActivate={onActivate}
              onClose={onClose}
              hoverId={hoverId}
              setHoverId={setHoverId}
            />
          ) : null}
        </div>
      ))}
    </div>
  );
}

function SubMenu({
  items,
  onActivate,
  onClose,
  hoverId,
  setHoverId,
}: {
  items: MenuNode[];
  onActivate: (n: MenuNode) => void;
  onClose: () => void;
  hoverId: number | null;
  setHoverId: (id: number | null) => void;
}) {
  const [submenuId, setSubmenuId] = useState<number | null>(null);
  return (
    <div className="dropdown" style={{ left: "100%", top: -3 }}>
      {items.map((item) => (
        <div key={item.id} className="relative">
          <div
            className="dropdown-item"
            onMouseEnter={() => setSubmenuId(item.children?.length ? item.id : null)}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onActivate(item);
            }}
          >
            <span>{item.caption}</span>
            {item.children?.length ? <span className="text-[10px]">▶</span> : null}
          </div>
          {submenuId === item.id && item.children?.length ? (
            <SubMenu
              items={item.children}
              onActivate={onActivate}
              onClose={onClose}
              hoverId={hoverId}
              setHoverId={setHoverId}
            />
          ) : null}
        </div>
      ))}
    </div>
  );
}
