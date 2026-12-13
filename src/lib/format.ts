export const money = (n: number, digits = 1): string => {
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(digits)}M`;
  if (a >= 1e3) return `${sign}$${Math.round(a / 1e3)}K`;
  return `${sign}$${Math.round(a)}`;
};

export const signedMoney = (n: number, digits = 1): string => (n > 0 ? '+' : '') + money(n, digits);

export const pct = (n: number, digits = 1): string => `${(n * 100).toFixed(digits)}%`;

export const idx = (n: number | null | undefined): string =>
  n == null || !isFinite(n) ? 'n/a' : n.toFixed(2);

export const num = (n: number): string => n.toLocaleString('en-US');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Date for a (possibly fractional) project week. Week 1 starts on `week1`. */
export function weekDate(week1: string, week: number, dayOffset = 0): Date {
  const d = new Date(`${week1}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Math.round((week - 1) * 7) + dayOffset);
  return d;
}

export const shortDate = (d: Date): string => `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
export const longDate = (d: Date): string => `${shortDate(d)}, ${d.getUTCFullYear()}`;
