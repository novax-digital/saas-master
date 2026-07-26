"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { formatMoney, formatDayShort, currencyMinorFactor } from "@/lib/format";

export interface RevenuePoint {
  /** YYYY-MM-DD */
  day: string;
  /** Minor Units (Cent) */
  amount: number;
}

interface Props {
  data: RevenuePoint[]; // aufsteigend sortiert, lückenlos (fehlende Tage = 0)
  currency: string;
}

const H = 200;
const PAD = { top: 14, right: 8, bottom: 22, left: 46 };

function niceCeil(v: number): number {
  if (v <= 0) return 1;
  const exp = Math.floor(Math.log10(v));
  const base = Math.pow(10, exp);
  for (const f of [1, 2, 2.5, 5, 10]) {
    if (v <= f * base) return f * base;
  }
  return 10 * base;
}

function compactNumber(minor: number, factor: number): string {
  return new Intl.NumberFormat("de-DE", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(minor / factor);
}

/**
 * 30-Tage-Umsatz als Säulenchart: eine Serie, Tooltip (Maus + Touch),
 * Tabellenansicht. Rendert in echten Containerpixeln (ResizeObserver) —
 * ein skaliertes viewBox würde Schrift und Linien auf Mobile schrumpfen.
 */
export default function RevenueChart({ data, currency }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const cw = entries[0]?.contentRect.width;
      if (cw) setW(Math.max(260, Math.round(cw)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const minorFactor = currencyMinorFactor(currency);
  const innerW = w - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const n = Math.max(data.length, 1);
  const slotW = innerW / n;
  const barW = Math.min(24, Math.max(2, slotW - 2)); // ≤24px dick, 2px Lücke
  const maxAmount = Math.max(...data.map((d) => d.amount), 0);
  const niceMax = niceCeil(maxAmount);
  const y = (v: number) => PAD.top + innerH * (1 - v / niceMax);
  const yBase = PAD.top + innerH;
  const ticks = [niceMax / 2, niceMax];
  const empty = maxAmount === 0;

  const barPath = (i: number, amount: number): string => {
    const x = PAD.left + i * slotW + (slotW - barW) / 2;
    const top = y(amount);
    const r = Math.min(4, barW / 2, (yBase - top) / 2);
    // 4px gerundetes Datenende oben, eckig an der Basislinie
    return [
      `M ${x} ${yBase}`,
      `L ${x} ${top + r}`,
      `Q ${x} ${top} ${x + r} ${top}`,
      `L ${x + barW - r} ${top}`,
      `Q ${x + barW} ${top} ${x + barW} ${top + r}`,
      `L ${x + barW} ${yBase}`,
      "Z",
    ].join(" ");
  };

  const hovered = hover != null ? data[hover] : null;
  const hoverCenterPct =
    hover != null ? ((PAD.left + (hover + 0.5) * slotW) / w) * 100 : 0;

  return (
    <div className="relative" ref={containerRef} onMouseLeave={() => setHover(null)}>
      {hovered && (
        <div
          className="pointer-events-none absolute -top-1 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg border border-border-soft bg-page px-3 py-1.5 text-xs shadow-lg"
          style={{
            // An den Rändern nicht aus dem Container ragen
            left: `clamp(60px, ${hoverCenterPct}%, calc(100% - 60px))`,
          }}
        >
          <span className="text-muted">{formatDayShort(hovered.day)}</span>{" "}
          <span className="font-medium text-ink">
            {formatMoney(hovered.amount, currency)}
          </span>
        </div>
      )}
      <svg
        width={w}
        height={H}
        viewBox={`0 0 ${w} ${H}`}
        className="block max-w-full"
        role="img"
        aria-label="Umsatz der letzten 30 Tage"
      >
        {/* Gridlines: hairline, solid, zurückhaltend */}
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={PAD.left}
              x2={w - PAD.right}
              y1={y(t)}
              y2={y(t)}
              stroke="var(--color-grid)"
              strokeWidth={1}
            />
            <text
              x={PAD.left - 8}
              y={y(t) + 3}
              textAnchor="end"
              fontSize={10}
              fill="var(--color-muted)"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {compactNumber(t, minorFactor)}
            </text>
          </g>
        ))}
        {/* Basislinie */}
        <line
          x1={PAD.left}
          x2={w - PAD.right}
          y1={yBase}
          y2={yBase}
          stroke="var(--color-baseline)"
          strokeWidth={1}
        />
        {/* Hover-Markierung der Spalte (verankert den Tooltip visuell) */}
        {hover != null && (
          <rect
            x={PAD.left + hover * slotW}
            y={PAD.top}
            width={slotW}
            height={innerH}
            fill="rgba(255,255,255,0.05)"
          />
        )}
        {/* Balken */}
        {data.map((d, i) =>
          d.amount > 0 ? (
            <path
              key={d.day}
              d={barPath(i, d.amount)}
              fill={
                hover === i ? "var(--color-accent-strong)" : "var(--color-accent)"
              }
            />
          ) : null
        )}
        {/* X-Beschriftung: sparsam, vom heutigen Tag aus rückwärts alle 7 Tage —
            so kollidiert das letzte Label nie mit einem Nachbarn */}
        {data.map((d, i) =>
          (n - 1 - i) % 7 === 0 ? (
            <text
              key={`x-${d.day}`}
              x={i === n - 1 ? w - PAD.right : PAD.left + (i + 0.5) * slotW}
              y={H - 6}
              textAnchor={i === n - 1 ? "end" : "middle"}
              fontSize={10}
              fill="var(--color-muted)"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {formatDayShort(d.day)}
            </text>
          ) : null
        )}
        {/* Hover-/Touch-Ziele: ganze Spalte, größer als der Balken */}
        {data.map((d, i) => (
          <rect
            key={`h-${d.day}`}
            x={PAD.left + i * slotW}
            y={PAD.top}
            width={slotW}
            height={innerH}
            fill="transparent"
            onPointerEnter={() => setHover(i)}
            onPointerDown={() => setHover(i)}
          />
        ))}
        {empty && (
          <text
            x={PAD.left + innerW / 2}
            y={PAD.top + innerH / 2}
            textAnchor="middle"
            fontSize={12}
            fill="var(--color-muted)"
          >
            Noch keine Umsätze in den letzten 30 Tagen
          </text>
        )}
      </svg>
      {/* Tabellenansicht (Barrierefreiheit) */}
      <details className="mt-2">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-xs text-muted hover:text-ink-2">
          Als Tabelle anzeigen
        </summary>
        <table className="mt-2 w-full text-xs" style={{ fontVariantNumeric: "tabular-nums" }}>
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1 font-medium">Tag</th>
              <th className="py-1 text-right font-medium">Umsatz</th>
            </tr>
          </thead>
          <tbody>
            {data
              .filter((d) => d.amount > 0)
              .map((d) => (
                <tr key={d.day} className="border-t border-border-soft text-ink-2">
                  <td className="py-1">{formatDayShort(d.day)}</td>
                  <td className="py-1 text-right">{formatMoney(d.amount, currency)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
