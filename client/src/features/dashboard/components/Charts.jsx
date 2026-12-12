import { format, parseISO } from "date-fns";

const BAR = "#c2410c"; // orange-700

// One bar per day. Drawn with plain SVG (no chart package). The text below
// gives the same facts for people who cannot see the picture.
export const DayBars = ({ points, field, label, formatValue, color = BAR, dateLabel = (d) => format(parseISO(d), "d MMM"), unit = "days" }) => {
  const values = points.map((p) => Number(p[field]) || 0);
  const max = Math.max(1, ...values);
  const total = values.reduce((a, b) => a + b, 0);
  const width = 600;
  const height = 140;
  const gap = 3;
  const barWidth = (width - gap * (points.length - 1)) / points.length;
  const first = points[0]?.date;
  const last = points[points.length - 1]?.date;
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${width} ${height + 20}`} role="img" aria-label={`${label}, last ${points.length} ${unit}. Total ${formatValue(total)}.`} className="w-full h-auto">
        <line x1="0" y1={height} x2={width} y2={height} stroke="#d6d3d1" />
        {points.map((p, i) => {
          const h = (values[i] / max) * (height - 6);
          return (
            <rect key={p.date} x={i * (barWidth + gap)} y={height - h} width={barWidth} height={Math.max(h, values[i] ? 2 : 0)} fill={color} rx="1.5">
              <title>{`${dateLabel(p.date)}: ${formatValue(values[i])}`}</title>
            </rect>
          );
        })}
        <text x="0" y={height + 15} fontSize="11" fill="#57534e">{first ? dateLabel(first) : ""}</text>
        <text x={width} y={height + 15} fontSize="11" fill="#57534e" textAnchor="end">{last ? dateLabel(last) : ""}</text>
      </svg>
      <figcaption className="text-xs text-gray-600 mt-1">
        Total {formatValue(total)} · busiest day {formatValue(max)}
      </figcaption>
    </figure>
  );
};

// A list of names with a bar behind each number.
// barClass(row, index): a colour class for that row's bar
export const NameBars = ({ rows, valueOf, formatValue = (v) => v, empty, barClass }) => {
  const max = Math.max(1, ...rows.map(valueOf));
  if (!rows.length) return <p className="text-sm text-gray-600">{empty}</p>;
  return (
    <ul className="space-y-2">
      {rows.map((row, i) => (
        <li key={row.name} className="text-sm">
          <div className="flex justify-between gap-3">
            <span className="truncate">{row.name}</span>
            <span className="font-semibold shrink-0">{formatValue(valueOf(row))}</span>
          </div>
          <div className="h-2 rounded bg-stone-100" aria-hidden="true">
            <div className={`h-2 rounded ${barClass?.(row, i) || "bg-orange-700"}`} style={{ width: `${(valueOf(row) / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
};
