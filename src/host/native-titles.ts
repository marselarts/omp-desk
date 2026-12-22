import { readdir } from "node:fs/promises";
import * as path from "node:path";
import { resolveNativeHistoryRoots } from "./native-history-roots.ts";
import { normalizeWorkspaceDirectory, readSessionFileHeader } from "./session-files.ts";
import type { RecordedHost, SessionIndexEntry } from "./session-model.ts";

type Row = Pick<SessionIndexEntry, "tabId" | "cwd" | "scope" | "sessionFile" | "title" | "deskTitle"> & {
	readonly host: Pick<RecordedHost, "transport" | "startedAt" | "sessionId"> | null;
};

/** Display hints only. Never use a time match to claim, edit, resume or delete a file. */
export async function nativeDraftTitles(rows: readonly Row[]): Promise<Map<string, string>> {
	const result = new Map<string, string>();
	const drafts = rows.filter(row => row.host?.transport === "native" && row.sessionFile === null);
	const pending = drafts.filter(row => !row.deskTitle && !row.title);
	if (!pending.length) return result;
	const roots = pending.some(row => !row.scope.sessionDir)
		? (await resolveNativeHistoryRoots([], pending.map(row => row.scope.profile))).roots : [];
	const listings = new Map<string, string[]>();
	for (const row of pending) {
		const host = row.host!;
		const cwd = normalizeWorkspaceDirectory(row.cwd);
		const bucket = `--${row.cwd.replace(/^[\\/]+/, "").replace(/[\\/:]/g, "-")}--`;
		const dirs = row.scope.sessionDir ? [row.scope.sessionDir] : roots
			.filter(root => (root.profile ?? "default") === (row.scope.profile ?? "default"))
			.map(root => path.join(root.root, bucket));
		const matches: string[] = [];
		for (const dir of dirs) {
			let names = listings.get(dir);
			if (!names) {
				names = await readdir(dir).catch(() => [] as string[]);
				listings.set(dir, names);
			}
			for (const name of names) {
				const parts = /^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z_([\w-]+)\.jsonl$/.exec(name);
				if (!parts) continue;
				const id = parts[6];
				if (host.sessionId !== null) {
					if (id !== host.sessionId) continue;
				} else {
					const time = Date.parse(`${parts[1]}T${parts[2]}:${parts[3]}:${parts[4]}.${parts[5]}Z`);
					const near = (start: string) => { const age = time - Date.parse(start); return age >= 0 && age <= 15_000; };
					if (!near(host.startedAt) || drafts.some(other => other !== row && normalizeWorkspaceDirectory(other.cwd) === cwd &&
						(other.host!.sessionId === id || (other.host!.sessionId === null && near(other.host!.startedAt))))) continue;
				}
				const file = path.join(dir, name);
				if (rows.some(other => other.sessionFile !== null && normalizeWorkspaceDirectory(other.sessionFile) === normalizeWorkspaceDirectory(file))) continue;
				const header = await readSessionFileHeader(file);
				if (header?.sessionId === id && header?.cwd && normalizeWorkspaceDirectory(header.cwd) === cwd) matches.push(header.title ?? header.promptTitle ?? "");
			}
		}
		if (matches.length === 1 && matches[0]) result.set(row.tabId, matches[0]);
	}
	return result;
}
