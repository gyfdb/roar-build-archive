// Adds new builds to the archive and commits them.
//
// Unpacked it's over 8 GB, so this never checks out any builds. Everything goes
// straight through git's index instead.

import { type Build, type Metadata, checkDump, merge, pacific, sorted } from "./merge.ts";

const UPSTREAM = process.env.UPSTREAM ?? "https://github.com/setup-rbxcdn/build-archive";
const CURRENT = "https://clientsettingscdn.roblox.com/v2/client-version/WindowsStudio64";
const SETUP = "https://setup.rbxcdn.com";
const DUMPS = ["API-Dump.json", "Full-API-Dump.json"];

// ─ Git ───────────────────────────────────────────────────────────────────────
function git(args: string[], input?: string | Uint8Array): string {
	const stdin = input === undefined ? "ignore" : Buffer.from(input);
	const run = Bun.spawnSync(["git", ...args], { stdin, stderr: "inherit" });
	if (!run.success) throw new Error(`git ${args[0]} failed`);
	return run.stdout.toString();
}

const read = (path: string) => git(["cat-file", "blob", `:${path}`]);
const readJson = (path: string) => JSON.parse(read(path));

/** Puts objects git already has into the index. */
function stage(entries: { path: string; sha: string }[]) {
	if (!entries.length) return;
	git(["update-index", "--add", "--index-info"], entries.map((e) => `100644 ${e.sha}\t${e.path}\n`).join(""));
}

function write(path: string, data: string | Uint8Array) {
	stage([{ path, sha: git(["hash-object", "-w", "--stdin"], data).trim() }]);
}

const writeJson = (path: string, value: unknown) => write(path, `${JSON.stringify(value, null, "\t")}\n`);

function writeMetadata(group: string, metadata: Metadata) {
	writeJson(`data/${group}/metadata.json`, metadata);
	writeJson(`data/${group}/latest.json`, metadata.Builds.at(-1));
}

function commit(message: string) {
	if (!git(["diff", "--cached", "--name-only"])) return;
	git(["commit", "-q", "-m", message]);
	console.log(message);
}

const warn = (text: string) => console.log(process.env.GITHUB_ACTIONS ? `::warning::${text}` : `warning: ${text}`);

// ─ Upstream ──────────────────────────────────────────────────────────────────
/** Gets what setup-rbxcdn has that we don't, like repaired dumps or builds that came and went within the hour. */
function sync() {
	const latest = git(["ls-remote", UPSTREAM, "HEAD"]).split("\t")[0];
	if (!/^[0-9a-f]{40}$/.test(latest)) throw new Error("upstream has no commits");
	if (latest === read("data/upstream.txt").trim()) return;
	git(["fetch", "-q", "--depth=1", UPSTREAM, latest]);

	const list = (command: string[]) => {
		const lines = git([...command, "--format=%(objectname) %(path)"]).split("\n").filter(Boolean);
		return new Map(lines.map((line) => [line.slice(41), line.slice(0, 40)]));
	};
	const ours = list(["ls-files", "data"]);
	const theirs = list(["ls-tree", "-r", latest, "data"]);
	const builds = [...theirs].filter(([path, sha]) => path.includes("/builds/") && ours.get(path) !== sha);
	for (const [path, sha] of builds) {
		if (/\/(Full-)?API-Dump\.json$/.test(path)) checkDump(git(["cat-file", "blob", sha]), path);
	}
	stage(builds.map(([path, sha]) => ({ path, sha })));
	for (const group of readJson("data/groups.json") as string[]) {
		const theirMetadata = JSON.parse(git(["cat-file", "blob", `${latest}:data/${group}/metadata.json`]));
		writeMetadata(group, merge(readJson(`data/${group}/metadata.json`), theirMetadata));
	}
	write("data/upstream.txt", `${latest}\n`);
	commit(`chore(data): sync ${builds.length} files with setup-rbxcdn`);
}

// ─ Roblox ────────────────────────────────────────────────────────────────────
async function get(url: string): Promise<Response> {
	for (let attempt = 1; ; attempt++) {
		try {
			const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
			if (response.ok || response.status === 403 || response.status === 404 || attempt === 4) return response;
		} catch (error) {
			if (attempt === 4) throw error;
		}
		await Bun.sleep(1000 * 2 ** attempt);
	}
}

/** Adds the build Roblox has out right now. It's the only one they still give the guid of. */
async function latest() {
	const response = await get(CURRENT);
	if (!response.ok) throw new Error(`current version: http ${response.status}`);
	const { version, clientVersionUpload: guid } = (await response.json()) as Record<string, string>;
	if (!/^version-[0-9a-f]{16}$/.test(guid) || !/^\d+(\.\d+){3}$/.test(version)) throw new Error("bad current version");

	const groups = readJson("data/groups.json") as string[];
	const has = (group: string) => (readJson(`data/${group}/metadata.json`) as Metadata).Builds.some((b) => b.GUID === guid);
	if (groups.some(has)) return console.log(`already have ${version}`);

	const files = await Promise.all(DUMPS.map((name) => get(`${SETUP}/${guid}-${name}`)));
	if (files.some((f) => !f.ok)) return warn(`${version} doesn't have its dumps yet, trying again next time`);
	const [api, full] = await Promise.all(files.map((f) => f.text()));
	checkDump(api, DUMPS[0]);
	checkDump(full, DUMPS[1]);
	// happened from 0.726 to 0.729, makes it look like hundreds of members got removed
	if (api === full) return warn(`the full dump of ${version} is only the normal one, leaving it for setup-rbxcdn to repair`);

	const metadata: Metadata = readJson("data/production/metadata.json");
	const uploaded = files[0].headers.get("last-modified");
	const build: Build = { GUID: guid, Date: pacific(uploaded ? new Date(uploaded) : new Date()), Version: version };
	write(`data/production/builds/${guid}/${DUMPS[0]}`, api);
	write(`data/production/builds/${guid}/${DUMPS[1]}`, full);
	const missing = { ...metadata.Missing, [guid]: metadata.Files.filter((f) => !DUMPS.includes(f)) };
	writeMetadata("production", { ...metadata, Builds: sorted([...metadata.Builds, build]), Missing: missing });
	commit(`chore(data): add ${version}`);
}

// ─ Run ───────────────────────────────────────────────────────────────────────
// one being down shouldn't stop the other
let failed = false;
for (const step of [sync, latest]) {
	try {
		await step();
	} catch (error) {
		git(["read-tree", "HEAD"]);
		console.log(`${process.env.GITHUB_ACTIONS ? "::error::" : "error: "}${step.name}: ${(error as Error).message}`);
		failed = true;
	}
}
process.exit(failed ? 1 : 0);
