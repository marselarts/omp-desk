import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { it } from "node:test";
import { nativeDraftTitles } from "./native-titles.ts";

it("finds a unique old terminal title, refuses ambiguous matches and prefers an exact launch ID", async () => {
	const cwd = await mkdtemp(path.join(tmpdir(), "desk-names-"));
	try {
		const row = { tabId: "a", cwd, title: null, scope: { sessionDir: cwd, profile: null }, sessionFile: null, host: { transport: "native" as const, startedAt: "2026-01-01T10:00:00.000Z", sessionId: null } };
		const add = async (id: string, title: string) => writeFile(path.join(cwd, `2026-01-01T10-00-03-000Z_${id}.jsonl`), JSON.stringify({ type: "session", cwd, id, title }));
		await add("one", "Кисть");
		assert.equal((await nativeDraftTitles([row])).get("a"), "Кисть");
		assert.equal((await nativeDraftTitles([row, { ...row, tabId: "b" }])).size, 0);
		await add("two", "Риг");
		assert.equal((await nativeDraftTitles([row])).size, 0);
		assert.equal((await nativeDraftTitles([{ ...row, host: { ...row.host, sessionId: "two" } }])).get("a"), "Риг");
		assert.equal((await nativeDraftTitles([{ ...row, cwd: path.dirname(cwd), host: { ...row.host, sessionId: "two" } }])).size, 0);
	} finally { await rm(cwd, { recursive: true, force: true }); }
});
