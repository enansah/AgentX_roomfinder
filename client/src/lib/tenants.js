// Dates and rent status for the Tenants pages (same rules as the prototype)
const DAY = 864e5;

// first day of the month n months after d
export const addM = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
// "YYYY-MM-DD" from the server as a local date
export const fromYmd = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const fmtD = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtM = (d) => d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });

// "Mar 2026" or "Mar 2026 – May 2026"
export const coverText = (start, from, n) => (n === 1 ? fmtM(addM(start, from)) : fmtM(addM(start, from)) + ' – ' + fmtM(addM(start, from + n - 1)));

// Paid up, Due in N days or Late by N days, with its colours
export function tStat(t) {
  const due = addM(fromYmd(t.start), t.paid_months);
  const days = Math.ceil((due - new Date()) / DAY);
  const late = days < 0;
  const soon = !late && days <= 7;
  return {
    due,
    days,
    late,
    soon,
    label: late ? 'Late by ' + -days + ' days' : soon ? 'Due in ' + days + ' days' : 'Paid up',
    cls: late ? 'late' : soon ? 'soon' : 'ok',
  };
}

export const initialsOf = (n) =>
  n
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
export const firstOf = (n) => n.trim().split(/\s+/)[0];
