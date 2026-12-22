export function formatCents(value: number): string {
  const sign = value < 0 ? "-" : "";
  const absolute = Math.abs(Math.trunc(value));
  const yuan = Math.floor(absolute / 100);
  const fen = absolute % 100;

  return `${sign}${yuan}.${fen.toString().padStart(2, "0")}`;
}
