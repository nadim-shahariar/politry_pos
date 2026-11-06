"use client";

import { useEffect, useRef, useState } from "react";
import { MENU, type MenuNode } from "@/lib/menu";

type Props = {
  onOpen: (menuId: number, title: string) => void;
  onExit: () => void;
};

export default function MenuBar({ onOpen, onExit }: Props) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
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
    onOpen(node.id, node.caption);
  }

  const openRoot = openIndex !== null ? MENU[openIndex] : null;

  return (
    <div ref={barRef} className="relative">
      <div className="win-menubar flex items-stretch px-1">
        {MENU.map((root, i) => (
          <div
            key={root.id}
            className={`menu-item ${openIndex === i ? "open" : ""}`}
            onMouseDown={(e) => {
              e.preventDefault();
              setOpenIndex(openIndex === i ? null : i);
            }}
            onMouseEnter={() => {
              if (openIndex !== null) setOpenIndex(i);
            }}
          >
            {root.caption}
          </div>
        ))}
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
}: {
  items: MenuNode[];
  onActivate: (n: MenuNode) => void;
  onClose: () => void;
  hoverId: number | null;
  setHoverId: (id: number | null) => void;
}) {
  const [submenuId, setSubmenuId] = useState<number | null>(null);

  return (
    <div className="dropdown" style={{ left: 4, top: "100%" }}>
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
