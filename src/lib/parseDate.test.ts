import { describe, expect, it } from "vitest";
import { formatDueDate, parseDueDate } from "./parseDate";

// A fixed reference point: Wednesday, 2026-07-08.
const NOW = new Date(2026, 6, 8, 12, 0, 0);

describe("parseDueDate", () => {
  it("parses 'today' and strips it", () => {
    const r = parseDueDate("file taxes today", NOW);
    expect(r.text).toBe("file taxes");
    expect(r.dueDate).toBe("2026-07-08");
  });

  it("parses 'tomorrow' and abbreviations", () => {
    expect(parseDueDate("buy milk tomorrow", NOW).dueDate).toBe("2026-07-09");
    expect(parseDueDate("buy milk tmr", NOW).dueDate).toBe("2026-07-09");
  });

  it("parses the next occurrence of a weekday", () => {
    // Wed -> coming Friday is 2026-07-10
    expect(parseDueDate("standup fri", NOW).dueDate).toBe("2026-07-10");
    // Same weekday means next week (Wed -> next Wed 2026-07-15)
    expect(parseDueDate("review wednesday", NOW).dueDate).toBe("2026-07-15");
  });

  it("parses 'next <weekday>'", () => {
    const r = parseDueDate("call mum next mon", NOW);
    expect(r.text).toBe("call mum");
    expect(r.dueDate).toBe("2026-07-13");
  });

  it("leaves text untouched when nothing matches", () => {
    const r = parseDueDate("email the vendor", NOW);
    expect(r.text).toBe("email the vendor");
    expect(r.dueDate).toBeUndefined();
  });

  it("only matches a trailing token, not mid-title words", () => {
    const r = parseDueDate("today I learned something", NOW);
    expect(r.dueDate).toBeUndefined();
    expect(r.text).toBe("today I learned something");
  });
});

describe("formatDueDate", () => {
  it("labels relative days", () => {
    expect(formatDueDate("2026-07-08", NOW)).toBe("Today");
    expect(formatDueDate("2026-07-09", NOW)).toBe("Tomorrow");
    expect(formatDueDate("2026-07-07", NOW)).toBe("Yesterday");
  });

  it("labels a weekday within the coming week", () => {
    // 2026-07-10 is a Friday, 2 days out
    expect(formatDueDate("2026-07-10", NOW)).toBe("Friday");
  });
});
