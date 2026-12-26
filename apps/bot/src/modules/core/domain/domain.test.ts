import { expect, test } from "vitest";
import { optionalDay, requireCode } from "./input.ts";
import { itemKey, readItemKey } from "./itemKey.ts";
import { readLinks, requireLinks } from "./links.ts";
import { writeChangelog, type FinishedWork } from "./writeChangelog.ts";

test("a short code is two to six letters or digits", () => {
  expect(requireCode(" fc ")).toBe("FC");
  for (const wrong of ["", "F", "1FC", "TOOLONG", "F-C"]) {
    expect(() => requireCode(wrong)).toThrow("The short code needs 2 to 6 letters or digits");
  }
});

test("a day has to exist in the calendar", () => {
  expect(optionalDay(" 2028-02-29 ")).toBe("2028-02-29");
  expect(optionalDay(" ")).toBeNull();
  for (const wrong of ["2027-02-29", "31.01.2027", "2027-1-5", "soon"]) {
    expect(() => optionalDay(wrong)).toThrow("like 2027-01-31");
  }
});

test("a key can be typed in any case", () => {
  expect(itemKey({ code: "FC" }, 12)).toBe("FC-12");
  expect(readItemKey(" fc-12 ")).toEqual({ code: "FC", number: 12 });
  for (const wrong of ["FC", "12", "FC-", "FC-12b", "01a0f381-159c-761e-bec4-7ede5b99b9ca"]) {
    expect(readItemKey(wrong)).toBeUndefined();
  }
});

test("a link may have a label, and has to be a web address", () => {
  const text = requireLinks("  My page https://a.example/x \n\nhttps://b.example");
  expect(readLinks(text)).toEqual([
    { label: "My page", address: "https://a.example/x" },
    { label: "b.example", address: "https://b.example" },
  ]);
  for (const wrong of ["Modrinth", "Bad javascript:alert(1)", "https://a.example and more"]) {
    expect(() => requireLinks(wrong)).toThrow("Write one link per line");
  }
});

test("release notes are sorted by kind, and say so when they don't fit", () => {
  const work: FinishedWork[] = [
    { title: "New boss", kind: "task" },
    { title: "Crash on start", kind: "bug" },
    { title: "Pets", kind: "idea" },
  ];
  expect(writeChangelog(work, 1_000)).toBe(
    "### New and improved\n- New boss\n\n### Suggested by you\n- Pets\n\n### Fixed\n- Crash on start",
  );
  expect(writeChangelog(work, 60)).toBe("### New and improved\n- New boss\n\nAnd 2 more.");
  expect(writeChangelog(work, 5)).toBe("");
  expect(writeChangelog([], 1_000)).toBe("");
});
