"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChartScreen as ChartScreenConfig } from "@/lib/screens";
import { apiGet } from "@/lib/client";

type Props = {
  config: ChartScreenConfig;
  onStatus?: (text: string) => void;
};

type Series = { key: string; label: string };

const COLORS = ["#2f7cc4", "#e08a1e", "#4caf50", "#c0392b", "#8e44ad"];

export default function ChartScreen({ config, onStatus }: Props) {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [series, setSeries] = useState<Series[]>([]);
  const [yLabel, setYLabel] = useState("Value");
  const [xLabel, setXLabel] = useState("Category");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onStatusRef = useRef(onStatus);
  useEffect(() => {
    onStatusRef.current = onStatus;
  }, [onStatus]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiGet<{
      rows: Record<string, unknown>[];
      series: Series[];
      xLabel: string;
      yLabel: string;
    }>(`/api/charts/${encodeURIComponent(config.chartKey)}`);
    if (res.ok) {
      setRows(res.rows);
      setSeries(res.series);
      setXLabel(res.xLabel);
      setYLabel(res.yLabel);
      onStatusRef.current?.(`${res.rows.length} point(s)`);
    } else {
      setError(res.error);
      onStatusRef.current?.("Chart failed");
    }
    setLoading(false);
  }, [config]);

  useEffect(() => {
    load();
  }, [load]);

  const W = 900;
  const H = 380;
  const padL = 90;
  const padB = 110;
  const padT = 20;
  const padR = 20;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const values = rows.flatMap((r) => series.map((s) => Number(r[s.key]) || 0));
  const max = Math.max(1, ...values);
  const niceMax = niceCeil(max);

  const groupW = rows.length ? plotW / rows.length : plotW;
  const barGap = 3;
  const barW = series.length ? Math.max(4, (groupW * 0.7) / series.length - barGap) : 10;

  const yTicks = 5;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-3 pt-2">
        <span className="text-[13px] font-semibold" style={{ color: "#20527d" }}>
          {config.title}
        </span>
        <button className="btn btn-sm" onClick={load}>
          Refresh
        </button>
      </div>

      {error ? <div className="px-3 pt-2 text-[11px] text-red-700">⚠ {error}</div> : null}

      <div className="min-h-0 flex-1 overflow-auto p-3">
        {loading ? (
          <div className="text-[12px]" style={{ color: "#5a6a78" }}>
            Loading…
          </div>
        ) : rows.length === 0 ? (
          <div className="text-[12px]" style={{ color: "#5a6a78" }}>
            No data available for this chart.
          </div>
        ) : (
          <div className="rounded border border-[#c2d3e3] bg-white p-2">
            <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img">
              {/* Y axis grid + labels */}
              {Array.from({ length: yTicks + 1 }).map((_, i) => {
                const val = (niceMax / yTicks) * (yTicks - i);
                const y = padT + (plotH / yTicks) * i;
                return (
                  <g key={i}>
                    <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#e2ebf4" />
                    <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#5a6a78">
                      {val.toLocaleString("en-US", { maximumFractionDigits: 0 })}
                    </text>
                  </g>
                );
              })}
              <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#9db1c4" />
              <line x1={padL} y1={padT + plotH} x2={W - padR} y2={padT + plotH} stroke="#9db1c4" />

              {/* bars */}
              {rows.map((r, gi) => {
                const gx = padL + gi * groupW + groupW * 0.15;
                return (
                  <g key={gi}>
                    {series.map((s, si) => {
                      const v = Number(r[s.key]) || 0;
                      const h = (v / niceMax) * plotH;
                      const x = gx + si * (barW + barGap);
                      const y = padT + plotH - h;
                      return (
                        <rect
                          key={s.key}
                          x={x}
                          y={y}
                          width={barW}
                          height={Math.max(0, h)}
                          fill={COLORS[si % COLORS.length]}
                          rx={1}
                        >
                          <title>{`${String(r.label)} — ${s.label}: ${v.toLocaleString()}`}</title>
                        </rect>
                      );
                    })}
                    <text
                      x={padL + gi * groupW + groupW / 2}
                      y={padT + plotH + 14}
                      textAnchor="end"
                      fontSize="11"
                      fill="#3a5064"
                      transform={`rotate(-35, ${padL + gi * groupW + groupW / 2}, ${padT + plotH + 14})`}
                    >
                      {String(r.label)}
                    </text>
                  </g>
                );
              })}

              <text x={16} y={padT + plotH / 2} textAnchor="middle" fontSize="12" fill="#20527d"
                transform={`rotate(-90, 16, ${padT + plotH / 2})`}>
                {yLabel}
              </text>
              <text x={padL + plotW / 2} y={H - 6} textAnchor="middle" fontSize="12" fill="#20527d">
                {xLabel}
              </text>
            </svg>

            <div className="mt-1 flex flex-wrap gap-4 px-2 text-[11px]">
              {series.map((s, i) => (
                <span key={s.key} className="flex items-center gap-1">
                  <span style={{ width: 12, height: 12, background: COLORS[i % COLORS.length], display: "inline-block" }} />
                  {s.label}
                </span>
              ))}
            </div>
          </div>
        )}

        {rows.length ? (
          <table className="grid mt-3">
            <thead>
              <tr>
                <th>{xLabel}</th>
                {series.map((s) => (
                  <th key={s.key} style={{ textAlign: "right" }}>
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>{String(r.label)}</td>
                  {series.map((s) => (
                    <td key={s.key} style={{ textAlign: "right" }}>
                      {(Number(r[s.key]) || 0).toLocaleString("en-US", { maximumFractionDigits: 2 })}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>
    </div>
  );
}

function niceCeil(v: number): number {
  const exp = Math.floor(Math.log10(v));
  const base = Math.pow(10, exp);
  const n = v / base;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return nice * base;
}
