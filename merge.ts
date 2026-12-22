// ─ Metadata ──────────────────────────────────────────────────────────────────
export type Build = { GUID: string; Date: string; Version: string };

export type Metadata = {
	Files: string[];
	Builds: Build[];
	Missing?: Record<string, string[]>;
};

/** Adds everything of theirs to ours. They win where both have a build, but nothing of ours goes away. */
export function merge(ours: Metadata, theirs: Metadata): Metadata {
	const known = new Set(theirs.Builds.map((b) => b.GUID));
	const files = [...new Set([...ours.Files, ...theirs.Files])].sort();
	const missing: Record<string, string[]> = {};
	for (const [from, keep] of [[ours, (g: string) => !known.has(g)], [theirs, (g: string) => known.has(g)]] as const) {
		// files the other side doesn't know about are missing too
		const extra = files.filter((f) => !from.Files.includes(f));
		for (const guid of new Set(from.Builds.map((b) => b.GUID))) {
			const list = [...(from.Missing?.[guid] ?? []), ...extra].sort();
			if (keep(guid) && list.length) missing[guid] = list;
		}
	}
	const builds = [...ours.Builds.filter((b) => !known.has(b.GUID)), ...theirs.Builds];
	const merged: Metadata = { Files: files, Builds: sorted(builds) };
	if (Object.keys(missing).length) {
		merged.Missing = Object.fromEntries(Object.entries(missing).sort(([a], [b]) => (a < b ? -1 : 1)));
	}
	return merged;
}

/** Ordered by date. */
export const sorted = (builds: Build[]) => builds.toSorted((a, b) => Date.parse(a.Date) - Date.parse(b.Date));

// ─ Dumps ─────────────────────────────────────────────────────────────────────
/** Throws unless it's a whole API dump, and not an error page or half a file. */
export function checkDump(data: string, name: string) {
	let classes: unknown;
	try {
		classes = JSON.parse(data).Classes;
	} catch {
		throw new Error(`${name} isn't json`);
	}
	if (!Array.isArray(classes) || classes.length < 100) throw new Error(`${name} isn't an api dump`);
}

/** Formats a date like the rest of the archive, in Roblox's timezone. */
export function pacific(date: Date): string {
	const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", timeZoneName: "longOffset" });
	const offset = parts.formatToParts(date).find((p) => p.type === "timeZoneName")!.value.replace("GMT", "");
	const [hours, minutes] = offset.split(":").map(Number);
	const local = new Date(date.getTime() + (hours * 60 - minutes) * 60_000);
	return local.toISOString().slice(0, 19) + offset;
}
