/**
 * A deliberately small natural-language date parser.
 *
 * It only looks at the END of the text (e.g. "buy milk tomorrow", "call mum
 * next fri") so it can't accidentally mangle the middle of a title. This is the
 * MVP slice of the "quick-add" idea; a fuller Todoist-style parser (times,
 * recurrence, #project/@label) is on the Later list.
 */

const WEEKDAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];
const WEEKDAY_ABBR: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  tues: 2,
  wed: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  fri: 5,
  sat: 6,
};

function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function nextWeekday(from: Date, target: number): Date {
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  let delta = (target - d.getDay() + 7) % 7;
  if (delta === 0) delta = 7; // "monday" on a Monday means the next Monday
  d.setDate(d.getDate() + delta);
  return d;
}

export interface ParsedDate {
  /** The text with the recognised date phrase removed. */
  text: string;
  /** ISO date (YYYY-MM-DD), or undefined if nothing was recognised. */
  dueDate?: string;
}

export function parseDueDate(input: string, now: Date = new Date()): ParsedDate {
  const trimmed = input.replace(/\s+$/, "");
  const lower = trimmed.toLowerCase();

  const strip = (phrase: string): string =>
    trimmed.slice(0, trimmed.length - phrase.length).replace(/\s+$/, "");

  // "next <weekday>"
  const nextMatch = lower.match(/\s(next)\s+([a-z]+)$/);
  if (nextMatch) {
    const dayName = nextMatch[2];
    const idx = resolveWeekday(dayName);
    if (idx !== null) {
      return { text: strip(nextMatch[0]), dueDate: toISO(nextWeekday(now, idx)) };
    }
  }

  // trailing single token
  const tokenMatch = lower.match(/\s([a-z]+)$/);
  if (tokenMatch) {
    const token = tokenMatch[1];
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);

    if (token === "today" || token === "tod") {
      return { text: strip(tokenMatch[0]), dueDate: toISO(today) };
    }
    if (token === "tomorrow" || token === "tom" || token === "tmr") {
      const t = new Date(today);
      t.setDate(t.getDate() + 1);
      return { text: strip(tokenMatch[0]), dueDate: toISO(t) };
    }
    const idx = resolveWeekday(token);
    if (idx !== null) {
      return { text: strip(tokenMatch[0]), dueDate: toISO(nextWeekday(now, idx)) };
    }
  }

  return { text: input };
}

function resolveWeekday(name: string): number | null {
  const full = WEEKDAYS.indexOf(name);
  if (full !== -1) return full;
  if (name in WEEKDAY_ABBR) return WEEKDAY_ABBR[name];
  return null;
}

/** Urgency bucket for styling the due chip. */
export function dueStatus(iso: string, now: Date = new Date()): "over" | "soon" | "later" {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((date.getTime() - today.getTime()) / 86_400_000);
  if (diffDays < 0) return "over";
  if (diffDays <= 1) return "soon";
  return "later";
}

/** Human-friendly label for a due date chip, relative to today. */
export function formatDueDate(iso: string, now: Date = new Date()): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((date.getTime() - today.getTime()) / 86_400_000);

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Tomorrow";
  if (diffDays === -1) return "Yesterday";
  if (diffDays > 1 && diffDays < 7) {
    return date.toLocaleDateString(undefined, { weekday: "long" });
  }
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
