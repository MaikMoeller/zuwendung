import { expect, it } from "vitest";
import {
  afterCheck,
  aggregator,
  manualCheckDue,
  manualOnly,
  nextCheck,
  partDue,
  runOverdue,
  sourceAddress,
  sourceDue,
} from "./search.ts";

const plan = {
  rhythm: "monatlich",
  checkedOn: "2027-01-01",
  nextCheckOn: "2027-02-01",
  failures: 0,
  hash: "alt",
} as const;

it("moves a date by the rhythm and keeps short months", () => {
  expect(nextCheck("2027-01-31", "woechentlich")).toBe("2027-02-07");
  expect(nextCheck("2027-01-31", "monatlich")).toBe("2027-02-28");
  expect(nextCheck("2027-11-30", "vierteljaehrlich")).toBe("2028-02-29");
  expect(nextCheck("2027-01-31", "aus")).toBeNull();
});

it("knows when a source is due", () => {
  expect(sourceDue("2027-01-31", plan)).toBe(false);
  expect(sourceDue("2027-02-01", plan)).toBe(true);
  expect(sourceDue("2027-01-31", { ...plan, nextCheckOn: null })).toBe(false);
  expect(sourceDue("2027-02-01", { ...plan, nextCheckOn: null })).toBe(true);
  expect(sourceDue("2027-01-01", { ...plan, checkedOn: null })).toBe(true);
  expect(sourceDue("2027-01-01", { ...plan, checkedOn: null, failures: 1 })).toBe(false);
  expect(sourceDue("2030-01-01", { ...plan, rhythm: "aus" })).toBe(false);
});

it("reminds of a manual check only with a reached date", () => {
  expect(manualCheckDue("2027-02-01", { ...plan, rhythm: "aus" })).toBe(true);
  expect(manualCheckDue("2027-01-31", { ...plan, rhythm: "aus" })).toBe(false);
  expect(manualCheckDue("2027-02-01", { rhythm: "aus", nextCheckOn: null })).toBe(false);
  expect(manualCheckDue("2027-02-01", plan)).toBe(false);
});

it("keeps date and hash when a page could not be checked", () => {
  expect(afterCheck("2027-02-01", plan, { result: "nicht_pruefbar", hash: null })).toEqual({
    checkedOn: "2027-01-01",
    hash: "alt",
    nextCheckOn: "2027-02-08",
    failures: 1,
  });
  expect(
    afterCheck("2027-02-01", { ...plan, failures: 3 }, { result: "geaendert", hash: "neu" }),
  ).toEqual({ checkedOn: "2027-02-01", hash: "neu", nextCheckOn: "2027-03-01", failures: 0 });
});

it("recognizes hosts with subdomains and a trailing dot, but no lookalikes", () => {
  for (const url of [
    "https://foerderdatenbank.d-s-e-e.de/programm/1",
    "https://www.deutsche-stiftung-engagement-und-ehrenamt.de./x",
    "https://REFLECTA.network/a",
    "https://app.reflecta.org",
    "https://www.stiftungssuche.de/stiftung/1",
  ]) {
    expect(manualOnly(url)).toBe(true);
    expect(aggregator(url)).toBe(true);
  }
  expect(manualOnly("https://www.foerderdatenbank.de/x")).toBe(false);
  expect(aggregator("https://www.foerderdatenbank.de/x")).toBe(true);
  expect(aggregator("https://nicht-d-s-e-e.de/")).toBe(false);
  expect(aggregator("https://d-s-e-e.de.example.org/")).toBe(false);
});

it("gives one spelling per page and refuses other protocols and credentials", () => {
  expect(sourceAddress("HTTPS://Stiftung.example/Antrag#frist")).toBe(
    "https://stiftung.example/Antrag",
  );
  expect(sourceAddress("ftp://stiftung.example/")).toBeNull();
  expect(sourceAddress("https://ich:geheim@stiftung.example/")).toBeNull();
});

it("knows when a part and when a whole run is due", () => {
  expect(partDue("2027-01-07", "2027-01-01", "woechentlich")).toBe(false);
  expect(partDue("2027-01-08", "2027-01-01", "woechentlich")).toBe(true);
  expect(partDue("2027-01-01", null, "monatlich")).toBe(true);
  expect(runOverdue("2027-01-11", "2027-01-01")).toBe(false);
  expect(runOverdue("2027-01-12", "2027-01-01")).toBe(true);
  expect(runOverdue("2027-01-12", null)).toBe(false);
});

it("spells an address so that it is safe between quotes and stays the same page", () => {
  const address = sourceAddress("https://foerderer.example/a'$(b)'?c=`d`\\&e=f");
  expect(address).toBe("https://foerderer.example/a%27%24%28b%29%27?c=%60d%60%5C&e=f");
  expect(sourceAddress(address ?? "")).toBe(address);
  expect(sourceAddress("http://[2001:db8::1]:8080/x")).toBe("http://[2001:db8::1]:8080/x");
  expect(sourceAddress("https://förderer.example/")).toBe("https://xn--frderer-90a.example/");
  for (const host of ["a'b", "a$(b)", "a`b`", "a;b", "a&b"])
    expect(sourceAddress(`https://${host}.example/`)).toBeNull();
});
