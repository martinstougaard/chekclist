import { CATEGORY_KEYS, CATEGORIES, hypercareOf } from '../lib/inquiries';
import { formatDate } from '../lib/format';

const W = 1000;
const H = 280;
const M = { l: 34, r: 10, t: 12, b: 64 };

/** Stablede søjler pr. dag (A/B/C) med go-live-markeringer og hypercare-felter. */
export default function InquiryChart({ days, markers, from, to, today }) {
  if (days.length === 0) return <p className="muted">Vælg et gyldigt tidsrum.</p>;
  const n = days.length;
  const bw = (W - M.l - M.r) / n;
  const plotH = H - M.t - M.b;
  const maxTotal = Math.max(5, ...days.map((d) => d.total));
  const step = maxTotal > 30 ? 10 : maxTotal > 12 ? 5 : maxTotal > 6 ? 2 : 1;
  const top = Math.ceil(maxTotal / step) * step;
  const y = (v) => M.t + plotH * (1 - v / top);
  const index = new Map(days.map((d, i) => [d.date, i]));
  const x = (date) => M.l + index.get(date) * bw;
  const labelEvery = Math.max(1, Math.ceil(n / 14));

  // Markeringer i tidsrummet (hypercare kan række ind i tidsrummet fra et go-live før det)
  const visible = markers
    .map((m) => ({ ...m, hc: hypercareOf(m) }))
    .filter((m) => (m.date >= from && m.date <= to) || (m.hc.from <= to && m.hc.to >= from));
  const clamp = (d) => (d < from ? from : d > to ? to : d);

  return (
    <svg className="inq-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Henvendelser pr. dag fordelt på kategori, med go-live og hypercare">
      {Array.from({ length: top / step + 1 }, (_, i) => i * step).map((v) => (
        <g key={v}>
          <line className="grid" x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} />
          <text className="axis" x={M.l - 6} y={y(v) + 4} textAnchor="end">{v}</text>
        </g>
      ))}

      {visible.map((m) => {
        const a = clamp(m.hc.from);
        const b = clamp(m.hc.to);
        const overlap = m.hc.to >= from && m.hc.from <= to;
        if (!overlap) return null;
        return (
          <rect
            key={`hc-${m.siteId}`}
            className={m.done ? 'hypercare' : 'hypercare planned'}
            x={x(a)}
            y={M.t}
            width={(index.get(b) - index.get(a) + 1) * bw}
            height={plotH}
          >
            <title>{`${m.name}: hypercare ${formatDate(m.hc.from)} – ${formatDate(m.hc.to)}${m.done ? '' : ' (planlagt)'}`}</title>
          </rect>
        );
      })}

      {days.map((d, i) => {
        let base = 0;
        return (
          <g key={d.date}>
            {CATEGORY_KEYS.map((k) => {
              if (!d[k]) return null;
              const rect = (
                <rect key={k} className={`bar cat-${k}`} x={M.l + i * bw + bw * 0.12} width={bw * 0.76} y={y(base + d[k])} height={y(base) - y(base + d[k])}>
                  <title>{`${formatDate(d.date)} – ${k} (${CATEGORIES[k].title}): ${d[k]}`}</title>
                </rect>
              );
              base += d[k];
              return rect;
            })}
            {i % labelEvery === 0 && (
              <text className="axis" x={M.l + i * bw + bw / 2} y={H - M.b + 14} textAnchor="middle">
                {d.date.slice(8)}/{d.date.slice(5, 7)}
              </text>
            )}
          </g>
        );
      })}

      {today >= from && today <= to && (
        <g>
          <line className="today" x1={x(today) + bw / 2} x2={x(today) + bw / 2} y1={M.t} y2={H - M.b} />
          <text className="axis" x={x(today) + bw / 2 + 4} y={M.t + 10}>i dag</text>
        </g>
      )}

      {visible
        .filter((m) => m.date >= from && m.date <= to)
        .map((m, i) => (
          <g key={`m-${m.siteId}`}>
            <line className={m.done ? 'golive' : 'golive planned'} x1={x(m.date)} x2={x(m.date)} y1={M.t} y2={H - M.b + 6} />
            <text className="golive-label" x={Math.min(x(m.date) + 4, W - 120)} y={H - M.b + 28 + (i % 3) * 13}>
              {m.name}{m.done ? '' : ' (planlagt)'}
            </text>
          </g>
        ))}
    </svg>
  );
}
