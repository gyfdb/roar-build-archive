import { expect, test } from "bun:test";
import { checkDump, merge, pacific } from "./merge.ts";

const build = (GUID: string, day: number) => ({ GUID, Date: `2020-01-0${day}T00:00:00-08:00`, Version: "0.1.0.1" });

test("merging keeps ours, and takes theirs where both have it", () => {
	const ours = { Files: ["A", "B"], Builds: [build("a", 1), build("mine", 2), build("b", 4)], Missing: { mine: ["B"], b: ["B"] } };
	const theirs = { Files: ["A", "B", "C"], Builds: [build("a", 1), build("b", 3), build("c", 5)], Missing: { c: ["C"] } };
	expect(merge(ours, theirs)).toEqual({
		Files: ["A", "B", "C"],
		Builds: [build("a", 1), build("mine", 2), build("b", 3), build("c", 5)],
		Missing: { c: ["C"], mine: ["B", "C"] },
	});
});

test("builds that came out twice stay twice", () => {
	const theirs = { Files: ["A"], Builds: [build("a", 1), build("a", 2)] };
	expect(merge({ Files: ["A"], Builds: [build("a", 1)] }, theirs)).toEqual(theirs);
});

test("only takes real dumps", () => {
	const dump = (count: number) => JSON.stringify({ Version: 1, Classes: Array(count).fill({}) });
	expect(() => checkDump(dump(900), "x")).not.toThrow();
	for (const bad of [dump(2), "<html>", "{}", dump(900).slice(0, -5)]) expect(() => checkDump(bad, "x")).toThrow();
});

test("dates are in Roblox's timezone", () => {
	expect(pacific(new Date("2026-12-18T01:14:14Z"))).toBe("2026-12-17T17:14:14-08:00");
	expect(pacific(new Date("2026-07-13T18:53:07Z"))).toBe("2026-07-13T11:53:07-07:00");
});
