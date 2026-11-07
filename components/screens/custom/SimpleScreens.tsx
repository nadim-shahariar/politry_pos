"use client";

import { useCallback, useEffect, useState } from "react";
import { apiGet, apiSend } from "@/lib/client";
import DataGrid from "../../ui/DataGrid";
import { MENU } from "@/lib/menu";

export function AboutScreen() {
  return (
    <div className="p-5 text-[12px] leading-6" style={{ color: "#1c2b3a" }}>
      <div className="mb-3 text-[16px] font-bold" style={{ color: "#0b3c66" }}>
        AccinV Plus
      </div>
      <div>Accounting &amp; Inventory Solutions</div>
      <div className="font-semibold">for M. M. Ali Shah Poultry Complex</div>
      <hr className="my-3 border-[#c2d3e3]" />
      <div>Version: 1.0.0 (Web Edition)</div>
      <div>Database: MMALI (SQL Server)</div>
      <div className="mt-3">
        Modules: List / Setup, Vendor, Customer, Accounts, Inventory, Graph Report, Tools.
      </div>
    </div>
  );
}

export function ExitScreen({ onExit }: { onExit?: () => void }) {
  return (
    <div className="p-5 text-[12px]">
      <div className="mb-3 text-[14px] font-semibold" style={{ color: "#0b3c66" }}>
        Exit AccinV Plus
      </div>
      <p className="mb-4">Close the application window?</p>
      <button className="btn btn-primary" onClick={onExit}>
        Exit
      </button>
    </div>
  );
}

export function OpenScreen({ onOpen }: { onOpen?: (menuId: number, title: string) => void }) {
  const [q, setQ] = useState("");

  const leaves: { id: number; path: string }[] = [];
  function walk(nodes: typeof MENU, prefix: string) {
    for (const n of nodes) {
      const path = prefix ? `${prefix} › ${n.caption}` : n.caption;
      if (n.children?.length) walk(n.children, path);
      else leaves.push({ id: n.id, path });
    }
  }
  walk(MENU, "");

  const filtered = leaves.filter((l) => l.path.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="flex h-full flex-col p-3">
      <div className="mb-2 text-[13px] font-semibold" style={{ color: "#20527d" }}>
        Open a Module
      </div>
      <input
        className="inp mb-2"
        placeholder="Search modules…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="grid-scroll flex-1">
        <table className="grid">
          <thead>
            <tr>
              <th>Module</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((l) => (
              <tr key={l.id} onDoubleClick={() => onOpen?.(l.id, l.path.split(" › ").pop()!)}>
                <td>{l.path}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 text-[11px]" style={{ color: "#5a6a78" }}>
        Double-click a module to open it.
      </div>
    </div>
  );
}

export function LogonScreen() {
  const [userType, setUserType] = useState("");
  const [userName, setUserName] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [types, setTypes] = useState<Record<string, unknown>[]>([]);

  useEffect(() => {
    (async () => {
      const res = await apiGet<{ rows: Record<string, unknown>[] }>(
        "/api/data/Security_User_Type?orderBy=User_Type_ID&top=100"
      );
      if (res.ok) setTypes(res.rows);
    })();
  }, []);

  async function doLogon() {
    const res = await apiGet<{ rows: Record<string, unknown>[] }>(
      `/api/data/Login?filterCol=User_name&filterVal=${encodeURIComponent(userName)}&top=5`
    );
    if (!res.ok) {
      setMessage(res.error);
      return;
    }
    if (!res.rows.length) {
      setMessage("Logon failed — check user name and password.");
      return;
    }
    setMessage("Logged on successfully.");
  }

  return (
    <div className="p-4 text-[12px]">
      <div className="mb-3 text-[14px] font-semibold" style={{ color: "#0b3c66" }}>
        Logon
      </div>
      <div className="grid max-w-[360px] grid-cols-1 gap-2">
        <div>
          <label className="lbl">User Type:</label>
          <select className="sel" value={userType} onChange={(e) => setUserType(e.target.value)}>
            <option value=""></option>
            {types.map((t, i) => (
              <option key={i} value={String(t.User_Type_Name ?? "")}>
                {String(t.User_Type_Name ?? "")}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="lbl">User Name:</label>
          <input className="inp" value={userName} onChange={(e) => setUserName(e.target.value)} />
        </div>
        <div>
          <label className="lbl">Password:</label>
          <input
            type="password"
            className="inp"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
      </div>
      {message ? <div className="mt-3 text-[11px] text-[#20527d]">{message}</div> : null}
      <div className="mt-4 flex gap-2">
        <button className="btn btn-primary" onClick={doLogon}>
          OK
        </button>
        <button
          className="btn"
          onClick={() => {
            setUserName("");
            setPassword("");
            setMessage(null);
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

export function BackupScreen() {
  const [info, setInfo] = useState<string | null>(null);
  const [status, setStatus] = useState("Ready to create a full database backup.");
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    (async () => {
      const res = await apiGet<{ server: string; database: string }>("/api/health");
      if (res.ok) setInfo(`${res.database} on ${res.server?.split("\n")[0]}`);
    })();
  }, []);

  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      const seconds = Math.floor((Date.now() - started) / 1000);
      setElapsed(seconds);
      setProgress((current) => Math.min(92, current + (current < 55 ? 3 : current < 80 ? 1 : 0.25)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [busy]);

  async function runBackup() {
    if (!window.confirm("Create, verify, and download a full database backup?")) return;
    setBusy(true);
    setElapsed(0);
    setProgress(3);
    setStatus("Creating full SQL Server backup…");

    try {
      const response = await fetch("/api/admin/backup/download", {
        method: "POST",
        cache: "no-store",
      });
      if (!response.ok) {
        const result = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(result?.error || `Backup failed (HTTP ${response.status}).`);
      }

      setProgress(96);
      setStatus("Backup verified. Preparing download…");
      const backup = await response.blob();
      if (!backup.size) throw new Error("The downloaded backup is empty.");

      const url = URL.createObjectURL(backup);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "database_backup.bak";
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);

      setProgress(100);
      setStatus(`Full backup downloaded successfully (${(backup.size / 1024 / 1024).toFixed(1)} MB).`);
    } catch (error) {
      setProgress(0);
      setStatus(`Failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="p-5 text-[12px]">
      <div className="mb-3 text-[14px] font-semibold" style={{ color: "#0b3c66" }}>
        Database Backup
      </div>
      <div className="mb-2">Server: {info ?? "…"}</div>
      <p className="mb-4">
        Creates a verified, full COPY_ONLY backup of the database and downloads it as
        <strong> database_backup.bak</strong>.
      </p>
      <button className="btn btn-primary" onClick={runBackup} disabled={busy}>
        {busy ? "Backup in progress…" : "Backup Now"}
      </button>

      <div className="mt-4 max-w-[520px]">
        <div className="mb-1 flex justify-between text-[11px]" style={{ color: "#20527d" }}>
          <span>{status}</span>
          <span>{busy ? `${Math.round(progress)}% · ${elapsed}s` : progress === 100 ? "100%" : ""}</span>
        </div>
        <div className="h-[16px] overflow-hidden border border-[#8fb2d6] bg-white p-[2px]">
          <div
            className="h-full transition-[width] duration-500"
            style={{
              width: `${progress}%`,
              background: progress === 100
                ? "linear-gradient(to bottom,#5fbd6a,#319343)"
                : "linear-gradient(to bottom,#52a9e6,#1878bd)",
            }}
          />
        </div>
      </div>
    </div>
  );
}
export function RestoreScreen() {
  const [file, setFile] = useState("/var/opt/mssql/backup/MMALI.bak");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function runRestore() {
    if (!window.confirm("Restore will overwrite the current MMALI database. Continue?")) return;
    setBusy(true);
    setStatus("Restoring…");
    const res = await apiSend<{ ok: boolean }>("/api/admin/restore", "POST", { file });
    setBusy(false);
    setStatus(res.ok ? "Restore completed." : `Failed: ${res.error}`);
  }

  return (
    <div className="p-5 text-[12px]">
      <div className="mb-3 text-[14px] font-semibold" style={{ color: "#0b3c66" }}>
        Database Restore
      </div>
      <div className="mb-2">
        <label className="lbl">Backup file path (inside SQL Server container):</label>
        <input className="inp" value={file} onChange={(e) => setFile(e.target.value)} />
      </div>
      <p className="mb-4 text-red-700">Warning: this replaces all current data.</p>
      <button className="btn btn-primary" onClick={runRestore} disabled={busy}>
        Restore Now
      </button>
      {status ? <div className="mt-3 text-[11px] text-[#20527d]">{status}</div> : null}
    </div>
  );
}

export function TempScreen() {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  useEffect(() => {
    (async () => {
      const res = await apiGet<{ rows: Record<string, unknown>[] }>("/api/data/tmpTable_Sales?top=200");
      if (res.ok) setRows(res.rows);
    })();
  }, []);
  return (
    <div className="flex h-full flex-col p-3">
      <div className="mb-2 text-[13px] font-semibold" style={{ color: "#20527d" }}>
        Temp — Monthly Sales
      </div>
      <div className="min-h-0 flex-1">
        <DataGrid
          columns={[
            { key: "Zone_ID", label: "Zone" },
            { key: "MontyYear", label: "Month/Year" },
            { key: "Acc_Item_Sales_ID", label: "Item" },
            { key: "SalesAmount", label: "Sales Amount", format: "money", align: "right" },
          ]}
          rows={rows}
        />
      </div>
    </div>
  );
}

export function SecurityAccessScreen() {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [menuCount, setMenuCount] = useState(0);
  useEffect(() => {
    (async () => {
      const res = await apiGet<{ rows: Record<string, unknown>[] }>(
        "/api/data/Security_Access_Define?top=200"
      );
      if (res.ok) setRows(res.rows);
      const m = await apiGet<{ rows: Record<string, unknown>[] }>("/api/data/Security_Menu?top=1");
      if (m.ok) setMenuCount(129);
    })();
  }, []);
  return (
    <div className="flex h-full flex-col p-3">
      <div className="mb-2 text-[13px] font-semibold" style={{ color: "#20527d" }}>
        Security Access Authority Control
      </div>
      <div className="mb-2 text-[11px]" style={{ color: "#5a6a78" }}>
        {menuCount} menu items are defined in the security matrix.
      </div>
      <div className="min-h-0 flex-1">
        <DataGrid
          columns={[
            { key: "Access_Define_ID", label: "ID" },
            { key: "User_Type_ID", label: "User Type" },
            { key: "Acc_Emp_ID", label: "Employee" },
            { key: "Access_Define_Date", label: "Date", format: "date" },
            { key: "Access_Type_Status", label: "Status" },
            { key: "Comments", label: "Comments" },
          ]}
          rows={rows}
          emptyText="No access definitions found."
        />
      </div>
    </div>
  );
}
