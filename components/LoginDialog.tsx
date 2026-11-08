"use client";

import { useState, type FormEvent } from "react";
import type { AuthSession } from "@/lib/auth";

export default function LoginDialog({ onAuthenticated }: { onAuthenticated: (session: AuthSession) => void }) {
  const [userType, setUserType] = useState("Administrator");
  const [userName, setUserName] = useState("Mr. Mamun");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userType, userName, password }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok || !result.session) {
        setError(
          typeof result?.error === "string"
            ? result.error
            : "Login could not be completed. Please try again."
        );
        return;
      }
      setPassword("");
      onAuthenticated(result.session);
    } catch {
      setError("Unable to reach the login server. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="absolute inset-0 z-[3000] flex items-center justify-center bg-[#174b7d]/35">
      <form className="win-window w-[520px]" onSubmit={submit}>
        <div className="win-titlebar flex h-[27px] items-center px-2 text-[12px] font-semibold">Log on</div>
        <div className="bg-[#eef4fa] px-10 py-7">
          <div className="mb-5 text-right text-[22px] font-semibold tracking-[8px] text-white drop-shadow">Log on...</div>
          <div className="mx-auto grid max-w-[390px] grid-cols-[90px_1fr] items-center gap-x-3 gap-y-2">
            <label className="lbl text-right">Type:</label>
            <select className="sel" value={userType} onChange={(e) => setUserType(e.target.value)} autoFocus>
              <option>Administrator</option>
              <option>User- Asst. Manager</option>
              <option>User</option>
            </select>
            <label className="lbl text-right">Name:</label>
            <input className="inp" value={userName} onChange={(e) => setUserName(e.target.value)} />
            <label className="lbl text-right">Password:</label>
            <input className="inp" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <label className="lbl text-right">Date:</label>
            <input className="inp" type="date" readOnly value={new Date().toISOString().slice(0, 10)} />
          </div>
          {error ? <div className="mt-3 text-center text-[11px] text-red-700">{error}</div> : null}
          <div className="mt-5 flex justify-center gap-2">
            <button className="btn btn-primary min-w-[100px]" type="submit" disabled={loading}>{loading ? "Logging in..." : "Log in"}</button>
            <button className="btn min-w-[100px]" type="button" onClick={() => { setPassword(""); setError(null); }}>Cancel</button>
          </div>
        </div>
      </form>
    </div>
  );
}
