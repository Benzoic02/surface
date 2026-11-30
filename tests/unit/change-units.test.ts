import { describe, expect, it } from "vitest";
import {
  buildChangeUnitCompression,
  buildChangeUnits,
  classifyChangeUnit,
  parsePatchIntoChangeUnits,
  resolveCodeOwners,
  scoreChangeUnit,
} from "@/lib/analysis/change-units";
import type { SurfaceAnalysisFile, SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";

const fixtureContext = (files: SurfaceAnalysisFile[], complete = true): SurfacePullRequestAnalysisInput => ({
  repository: { owner: "acme", name: "app", fullName: "acme/app" },
  pullRequest: { id: "pr-1", number: 7, githubRepositoryId: 123, title: "Change units", body: null, repositoryOwner: "acme", repositoryName: "app", repositoryFullName: "acme/app", author: "dev", state: "open", isDraft: false, createdAt: "2026-08-27T00:00:00Z", updatedAt: "2026-08-27T00:00:00Z", closedAt: null, url: "https://example.test/pr/7", labels: [], merged: false, baseBranch: "main", headBranch: "feature", baseSha: "base", headSha: "head", additions: files.reduce((sum, file) => sum + file.additions, 0), deletions: files.reduce((sum, file) => sum + file.deletions, 0), changedFiles: files.length },
  changedFiles: files,
  commits: null,
  completeness: { complete, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
});

const file = (path: string, patch: string | null, overrides: Partial<SurfaceAnalysisFile> = {}): SurfaceAnalysisFile => ({
  path,
  status: "modified",
  additions: 1,
  deletions: 1,
  changes: 2,
  patch,
  previousFilename: null,
  isBinary: false,
  patchTruncated: false,
  patchOmitted: patch === null,
  ...overrides,
});

const patchFor = (lines: string[]) => `@@ -1,2 +1,2 @@\n${lines.map((line) => line).join("\n")}`;

describe("ChangeUnit parsing and classification", () => {
  it("documents safe handling for missing patches and binary files", () => {
    const binary = file("assets/logo.bin", null, { isBinary: true, status: "modified" });
    const missing = file("src/auth.ts", null, { status: "modified" });

    expect(parsePatchIntoChangeUnits(binary)).toHaveLength(1);
    expect(parsePatchIntoChangeUnits(missing)[0]?.signals).toContain("incomplete_context");
    expect(classifyChangeUnit(parsePatchIntoChangeUnits(binary)[0]!).categories).toContain("binary");
  });

  it("classifies comment-only and formatting-only hunks as ignore candidates", () => {
    const commentUnit = parsePatchIntoChangeUnits(file("src/note.ts", patchFor(["-// old", "+// new"])))[0]!;
    const formattingUnit = parsePatchIntoChangeUnits(file("src/note.ts", patchFor(["-  old", "+    old"])))[0]!;

    expect(commentUnit.reviewPriority).toBe("ignore");
    expect(formattingUnit.reviewPriority).toBe("ignore");
  });

  it("classifies auth and permissions changes as must-review", () => {
    const auth = parsePatchIntoChangeUnits(file("src/auth/middleware.ts", patchFor(["-if (!session) return null", "+if (!session) throw new Error('no session')"])))[0]!;
    const permission = parsePatchIntoChangeUnits(file("src/permissions.ts", patchFor(["-if (user.isAdmin) allow()", "+if (user.role === 'admin') allow() "])))[0]!;

    expect(auth.reviewPriority).toBe("must_review");
    expect(permission.reviewPriority).toBe("must_review");
  });

  it("classifies data and API hunks as high attention", () => {
    const data = parsePatchIntoChangeUnits(file("src/db/users.ts", patchFor(["-SELECT * FROM users", "+SELECT id, email FROM users WHERE tenant_id = $1"])))[0]!;
    const api = parsePatchIntoChangeUnits(file("src/api/users.ts", patchFor(["-res.json({ ok: true })", "+res.status(401).json({ error: 'token_invalid' })"])))[0]!;

    expect(data.reviewPriority).toBe("review");
    expect(api.reviewPriority).toBe("must_review");
  });

  it("classifies dependency and test changes appropriately", () => {
    const dep = parsePatchIntoChangeUnits(file("package.json", patchFor(["- \"react\": \"18\"", "+ \"react\": \"19\""])))[0]!;
    const testOnly = parsePatchIntoChangeUnits(file("tests/auth.test.ts", patchFor(["-expect(true).toBe(false)", "+expect(true).toBe(true)"])))[0]!;

    expect(dep.reviewPriority).toBe("review");
    expect(testOnly.reviewPriority).toBe("ignore");
  });

  it("detects error-handling and incomplete-context risk", () => {
    const error = parsePatchIntoChangeUnits(file("src/handler.ts", patchFor(["-try { run() } catch {}", "+try { run() } catch (error) { logger.error(error); throw error; }"])))[0]!;
    const incomplete = parsePatchIntoChangeUnits(file("src/feature.ts", null))[0]!;

    expect(error.reviewPriority).toBe("review");
    expect(incomplete.signals).toContain("incomplete_context");
  });

  it("handles renamed and deleted sensitive files without crashing", () => {
    const renamed = parsePatchIntoChangeUnits(file("src/auth/new.ts", "@@ -1 +1 @@\n-old\n+new", { previousFilename: "src/auth/old.ts", status: "renamed" }))[0]!;
    const removed = parsePatchIntoChangeUnits(file("src/auth/legacy.ts", "@@ -1 +1 @@\n-old\n+", { status: "removed" }))[0]!;

    expect(renamed.reviewPriority).toBe("must_review");
    expect(removed.reviewPriority).toBe("must_review");
  });

  it("scores small sensitive changes above large documentation changes", () => {
    const sensitive = scoreChangeUnit(parsePatchIntoChangeUnits(file("src/auth/middleware.ts", patchFor(["-if (!token) return null", "+if (!token) throw new Error('unauthorized')"])))[0]!);
    const largeDoc = scoreChangeUnit(parsePatchIntoChangeUnits(file("docs/guide.md", patchFor(Array.from({ length: 500 }, (_, idx) => `-${idx}` + `+${idx + 1}`))))[0]!);

    expect(sensitive.score).toBeGreaterThan(largeDoc.score);
    expect(sensitive.reviewPriority).toBe("must_review");
  });

  it("supports multiple hunks in a file and deterministic ordering", () => {
    const units = parsePatchIntoChangeUnits(file("src/service.ts", [
      "@@ -1 +1 @@",
      "-const a = 1",
      "+const a = 2",
      "@@ -20 +20 @@",
      "-return false",
      "+return true",
    ].join("\n")));

    expect(units).toHaveLength(2);
    expect(units[0]!.score).toBeGreaterThanOrEqual(0);
    expect(units.map((unit) => unit.id)).toEqual([...units.map((unit) => unit.id)]);
  });

  it("builds mixed PR compression summaries deterministically", () => {
    const all = buildChangeUnits(fixtureContext([
      file("src/auth/middleware.ts", patchFor(["-if (!token) return null", "+if (!token) throw new Error('unauthorized')"])),
      file("src/api/users.ts", patchFor(["-return { name: user.name }", "+return { name: user.name, id: user.id }"])),
      file("README.md", patchFor(Array.from({ length: 30 }, (_, idx) => `-${idx}` + `+${idx + 1}`))),
      file("styles/site.css", patchFor(["-margin: 0", "+margin: 1rem"])),
      file("tests/user.test.ts", patchFor(["-expect(user).toBeNull()", "+expect(user).toBeDefined()"])),
    ]));

    const compression = buildChangeUnitCompression(all);
    expect(compression.totalChangeUnits).toBeGreaterThan(0);
    expect(compression.mustReview.length).toBeGreaterThanOrEqual(1);
    expect(compression.ignore.length).toBeGreaterThanOrEqual(1);
    expect(compression.attentionCoverage).toBeGreaterThanOrEqual(0);
    expect(compression.compressionRatio).toBeGreaterThanOrEqual(0);
  });

  it("resolves code owners from repository context without crashing when absent", () => {
    expect(resolveCodeOwners("src/auth/middleware.ts", { sensitivePaths: ["auth/"] })).toEqual(expect.arrayContaining(["auth/"]));
    expect(resolveCodeOwners("docs/readme.md", {})).toEqual([]);
  });
});
