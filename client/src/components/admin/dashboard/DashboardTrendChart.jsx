import { useState } from 'react';

function formatShortLabel(dateStr, granularity) {
  if (!dateStr) return '';
  if (granularity === 'monthly') {
    const [y, m] = dateStr.split('-');
    const dt = new Date(Number(y), Number(m) - 1, 1);
    return dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
  }
  const [y, m, d] = dateStr.split('-');
  const dt = new Date(Number(y), Number(m) - 1, Number(d));
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/**
 * Zero-dependency responsive SVG trend chart (bars + smooth area/line)
 * styled to match BIOVAULT's dark plum/violet/olive palette.
 */
export default function DashboardTrendChart({
  title,
  subtitle,
  data = [],
  granularity = 'daily',
  accentColor = '#9b72cf',
  emptyMessage = 'No activity recorded in this period.',
}) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const hasAnyValue = data.some((d) => (d.count || 0) > 0);
  const maxVal = Math.max(1, ...data.map((d) => d.count || 0));

  const width = 560;
  const height = 180;
  const padLeft = 28;
  const padRight = 12;
  const padTop = 16;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const count = data.length;
  const stepX = count > 1 ? plotW / count : plotW;
  const barW = Math.max(4, Math.min(26, stepX * 0.56));

  const points = data.map((item, idx) => {
    const x = padLeft + (count > 1 ? idx * stepX + stepX / 2 : plotW / 2);
    const y = padTop + plotH - ((item.count || 0) / maxVal) * plotH;
    return { x, y, ...item };
  });

  const linePath =
    points.length > 0
      ? points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
      : '';

  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const labelStep = count <= 8 ? 1 : count <= 16 ? 2 : Math.ceil(count / 6);

  return (
    <div className="rounded-xl border border-[#352440] bg-[#120B18]/85 p-5 flex flex-col justify-between space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-serif text-lg text-[#F5F2F8]">{title}</h3>
          {subtitle && <p className="text-xs text-[#AE9ABB] mt-0.5">{subtitle}</p>}
        </div>
        {hoveredIdx !== null && points[hoveredIdx] ? (
          <div className="text-right shrink-0 px-2.5 py-1 rounded-lg bg-[#0B0710] border border-[#352440]">
            <div className="text-[10px] text-[#AE9ABB]">
              {formatShortLabel(points[hoveredIdx].date, granularity)}
            </div>
            <div className="text-xs font-semibold text-[#F5F2F8]">
              {points[hoveredIdx].count} {points[hoveredIdx].count === 1 ? 'record' : 'records'}
            </div>
          </div>
        ) : null}
      </div>

      {data.length === 0 || !hasAnyValue ? (
        <div className="h-44 flex items-center justify-center rounded-lg border border-dashed border-[#352440]/70 bg-[#0B0710]/50 text-xs text-[#AE9ABB]">
          {emptyMessage}
        </div>
      ) : (
        <div className="w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-44 select-none"
            role="img"
            aria-label={title}
          >
            {/* Horizontal grid lines */}
            {[0, 0.5, 1].map((frac) => {
              const y = padTop + plotH * (1 - frac);
              const val = Math.round(maxVal * frac);
              return (
                <g key={frac}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    stroke="#352440"
                    strokeDasharray="3 3"
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft - 6}
                    y={y + 3}
                    textAnchor="end"
                    fill="#AE9ABB"
                    fontSize="9"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Area fill */}
            {areaPath && (
              <path d={areaPath} fill={accentColor} fillOpacity="0.12" />
            )}

            {/* Bars */}
            {points.map((pt, idx) => {
              const barH = Math.max(0, padTop + plotH - pt.y);
              const isHovered = hoveredIdx === idx;
              return (
                <g
                  key={pt.date}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className="cursor-pointer"
                >
                  <rect
                    x={pt.x - barW / 2}
                    y={pt.y}
                    width={barW}
                    height={barH}
                    rx="2"
                    fill={accentColor}
                    fillOpacity={isHovered ? 0.85 : 0.35}
                  />
                  {/* Invisible wider hit target */}
                  <rect
                    x={pt.x - stepX / 2}
                    y={padTop}
                    width={stepX}
                    height={plotH}
                    fill="transparent"
                  />
                </g>
              );
            })}

            {/* Trend line */}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke={accentColor}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* X-axis labels */}
            {points.map((pt, idx) => {
              if (idx % labelStep !== 0 && idx !== points.length - 1) return null;
              return (
                <text
                  key={`lbl-${pt.date}`}
                  x={pt.x}
                  y={height - 6}
                  textAnchor="middle"
                  fill="#AE9ABB"
                  fontSize="9"
                >
                  {formatShortLabel(pt.date, granularity)}
                </text>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}
