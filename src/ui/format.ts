export function fmt(n: number, digits = 3): string {
  if (!isFinite(n)) return "∞";
  if (n === 0) return "0";
  const abs = Math.abs(n);
  if (abs >= 1000 || abs < 0.001) return n.toExponential(2);
  return Number(n.toFixed(digits)).toString();
}

export function signed(n: number, digits = 3): string {
  const s = fmt(Math.abs(n), digits);
  return (n < 0 ? "−" : "+") + s;
}

export const statusClass = (s: string): string =>
  s === "pass" || s === "acceptable" || s === "capable" || s === "good"
    ? "good"
    : s === "warn" || s === "marginal"
      ? "warn"
      : s === "fail" || s === "unacceptable" || s === "incapable" || s === "bad"
        ? "bad"
        : "na";
