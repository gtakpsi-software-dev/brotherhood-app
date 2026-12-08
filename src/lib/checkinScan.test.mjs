import { test } from "node:test";
import assert from "node:assert/strict";
import { tokenFromScan, recentFilter } from "./checkinScan.js";

const TOKEN = "Ab3_dE-fGhIjKlMnOpQrSt";

test("accepts the rushee check-in url", () => {
  assert.equal(tokenFromScan(`https://brothers.gtakpsi.org/rush/checkin/${TOKEN}`), TOKEN);
  assert.equal(tokenFromScan(`  https://brothers.gtakpsi.org/rush/checkin/${TOKEN}/\n`), TOKEN);
  assert.equal(tokenFromScan(`http://localhost:3000/rush/checkin/${TOKEN}?ref=qr#x`), TOKEN);
});

test("rejects other paths and malformed tokens", () => {
  for (const text of [
    TOKEN,
    `https://brothers.gtakpsi.org/rush/${TOKEN}`,
    `https://brothers.gtakpsi.org/rush/checkin/`,
    `https://brothers.gtakpsi.org/rush/checkin`,
    `https://brothers.gtakpsi.org/rush/checkin/${TOKEN}/extra`,
    `https://brothers.gtakpsi.org/x/rush/checkin/${TOKEN}`,
    `https://brothers.gtakpsi.org/rush/checkin/${TOKEN.slice(1)}`,
    `https://brothers.gtakpsi.org/rush/checkin/${TOKEN}A`,
    `https://brothers.gtakpsi.org/rush/checkin/${TOKEN.slice(1)}%`,
    `javascript:alert(1)//rush/checkin/${TOKEN}`,
    `ftp://brothers.gtakpsi.org/rush/checkin/${TOKEN}`,
    "WIFI:S:door;T:WPA;P:secret;;",
    "",
    null,
    undefined,
    42,
  ]) {
    assert.equal(tokenFromScan(text), null, String(text));
  }
});

test("recent filter ignores a code until it has been out of view for the window", () => {
  const { fresh } = recentFilter(4000);
  assert.equal(fresh("a", 0), true);
  assert.equal(fresh("a", 1000), false);
  assert.equal(fresh("b", 1500), true);
  assert.equal(fresh("a", 4500), false);
  assert.equal(fresh("b", 5499), false);
  assert.equal(fresh("a", 8500), true);
  assert.equal(fresh("b", 9499), true);
});

test("forget lets a code through again right away", () => {
  const seen = recentFilter(4000);
  assert.equal(seen.fresh("a", 0), true);
  seen.forget("a");
  assert.equal(seen.fresh("a", 100), true);
  assert.equal(seen.fresh("a", 200), false);
});
