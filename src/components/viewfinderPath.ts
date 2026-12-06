// The veil over the camera on Scan (F11): the whole box, with a square hole with rounded
// corners. Draw it with fillRule "evenodd", so the hole is cut whatever the winding.
export type ViewfinderHole = { x: number; y: number; side: number };

export function overlayPath(width: number, height: number, hole: ViewfinderHole, radius: number): string {
  const { x, y, side: s } = hole;
  const r = Math.min(radius, s / 2);
  return [
    `M0 0H${width}V${height}H0Z`,
    `M${x + r} ${y}H${x + s - r}A${r} ${r} 0 0 1 ${x + s} ${y + r}V${y + s - r}` +
      `A${r} ${r} 0 0 1 ${x + s - r} ${y + s}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + s - r}` +
      `V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`,
  ].join(' ');
}
