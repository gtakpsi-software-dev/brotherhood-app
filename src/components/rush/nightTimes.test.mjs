import test from "node:test";
import assert from "node:assert/strict";
import { addDays, fromTimes, nextNight, nightText, toTimes } from "./nightTimes.js";

const same = (start, end) => assert.deepEqual(fromTimes(toTimes(start, end)), { startsAt: start, endsAt: end });

test("saved times survive the trip through date, from and to", () => {
  same("2027-01-25T18:00", "2027-01-25T21:00");
  same("2027-01-31T22:00", "2027-02-01T01:30");
  same("2027-01-18T09:00", "2027-01-22T17:00");
  same("2027-01-18T09:00", "2027-01-19T17:00");
  same("2027-01-18T09:00", "");
  same("", "2027-01-18T09:00");
  same("", "");
});

test("a night past midnight ends the next day without asking", () => {
  assert.equal(fromTimes({ date: "2026-12-31", from: "20:00", to: "00:30", endDate: "" }).endsAt, "2027-01-01T00:30");
  assert.equal(toTimes("2026-12-31T20:00", "2027-01-01T00:30").endDate, "");
});

test("the next night copies the last one, a day later", () => {
  const next = nextNight([{ kind: "open", date: "2027-01-31", from: "18:00", to: "21:00", location: "CULC 102" }, { kind: "event", date: "2027-02-10", from: "09:00", to: "10:00", location: "Skiles" }]);
  assert.deepEqual([next.name, next.date, next.from, next.to, next.location], ["Night 2", "2027-02-01", "18:00", "21:00", "CULC 102"]);
  assert.deepEqual([nextNight([]).name, nextNight([]).date], ["Night 1", ""]);
});

test("summaries read like a schedule", () => {
  assert.equal(nightText({ date: "2027-01-25", from: "18:00", to: "21:00" }), "Mon, Jan 25, 6:00 PM to 9:00 PM");
  assert.equal(nightText({ date: "2027-01-25", from: "", to: "21:00" }), "");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
});
