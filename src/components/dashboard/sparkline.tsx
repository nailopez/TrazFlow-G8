import type { SeriesPoint } from "@/lib/dashboard/home";

/**
 * Minigráfico de 30 días. Los días sin dato cortan la línea (no se interpolan). Es decorativo: la cifra y la
 * variación están en texto al lado, y el resumen accesible lo arma quien lo usa.
 */
export function Sparkline({ series, tone }: { series: SeriesPoint[]; tone: string }) {
  const values = series.flatMap((point) => point.value === null ? [] : [point.value]);
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const step = 100 / Math.max(1, series.length - 1);
  const position = (index: number, value: number) => [index * step, 27 - ((value - min) / span) * 22] as const;

  const segments: (readonly [number, number])[][] = [];
  let current: (readonly [number, number])[] = [];
  series.forEach((point, index) => {
    if (point.value === null) {
      if (current.length) segments.push(current);
      current = [];
      return;
    }
    current.push(position(index, point.value));
  });
  if (current.length) segments.push(current);

  const path = (points: (readonly [number, number])[]) =>
    points.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const last = segments[segments.length - 1];
  const [lastX, lastY] = last[last.length - 1];

  return (
    <svg className="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      {segments.map((points, index) => points.length > 1 ? (
        <g key={index}>
          <path d={`${path(points)} L${points[points.length - 1][0].toFixed(1)} 30 L${points[0][0].toFixed(1)} 30 Z`} fill={tone} opacity="0.08" />
          <path d={path(points)} fill="none" stroke={tone} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </g>
      ) : (
        <circle key={index} cx={points[0][0]} cy={points[0][1]} r="1.4" fill={tone} vectorEffect="non-scaling-stroke" />
      ))}
      <circle cx={lastX} cy={lastY} r="1.9" fill={tone} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
