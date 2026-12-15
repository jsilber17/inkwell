export const RATING_LABEL: Record<string, string> = { missed: "Missed", partly: "Partly", nailed: "Nailed it" };
export const KIND_LABEL: Record<string, string> = {
  journal: "Journal",
  prompt: "Prompt",
  free: "Free",
  exercise: "Exercise",
  project: "Project",
};

export function localDate(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function fromIso(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function prettyDate(date: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) {
  return fromIso(date).toLocaleDateString(undefined, opts);
}

export function longDate(date: string) {
  return prettyDate(date, { weekday: "long", month: "long", day: "numeric" });
}

export function clock(ms: number): string {
  const total = Math.floor(Math.abs(ms) / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function countWords(text: string): number {
  const m = text.match(/\S+/g);
  return m ? m.length : 0;
}

export function plural(n: number, word: string) {
  return `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
}

export function addDays(date: string, n: number): string {
  const d = fromIso(date);
  d.setDate(d.getDate() + n);
  return localDate(d);
}
