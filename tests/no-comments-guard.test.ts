import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import {
  evaluateToolCall,
  extractComments,
  findAddedComments,
  isCodebaseFile,
  scanGitRefDiff,
} from "../.agents/scripts/no-comments-guard.mjs";

const GUARD_SCRIPT_PATH = path.resolve(
  process.cwd(),
  ".agents/scripts/no-comments-guard.mjs",
);
const CI_WORKFLOW_PATH = path.resolve(
  process.cwd(),
  ".github/workflows/ci.yml",
);
const PACKAGE_JSON_PATH = path.resolve(process.cwd(), "package.json");
const ISOLATED_GIT_ENV: NodeJS.ProcessEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: os.devNull,
  GIT_CONFIG_NOSYSTEM: "1",
};

const createdTempDirs: string[] = [];

function createTempDir(prefix = "no-comments-guard-"): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  createdTempDirs.push(dir);
  return dir;
}

function runGit(cwd: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: ISOLATED_GIT_ENV,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function initGitRepo(repoDir: string): void {
  fs.mkdirSync(repoDir, { recursive: true });
  runGit(repoDir, ["init", "-b", "main"]);
  runGit(repoDir, ["config", "user.email", "tester@example.com"]);
  runGit(repoDir, ["config", "user.name", "Price Split Tester"]);
  runGit(repoDir, ["config", "commit.gpgsign", "false"]);
}

function writeRepoFiles(repoDir: string, files: Record<string, string>): void {
  for (const [relPath, content] of Object.entries(files)) {
    const absPath = path.join(repoDir, relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, content, "utf8");
  }
}

function commitAll(repoDir: string, message: string): string {
  runGit(repoDir, ["add", "-A"]);
  runGit(repoDir, ["commit", "-m", message]);
  return runGit(repoDir, ["rev-parse", "HEAD"]).trim();
}

function runGuardCli(cwd: string, args: string[]) {
  return spawnSync(process.execPath, [GUARD_SCRIPT_PATH, ...args], {
    cwd,
    encoding: "utf8",
    env: ISOLATED_GIT_ENV,
  });
}

function extractWorkflowRunBodies(yamlText: string): string[] {
  const lines = yamlText.split(/\r?\n/);
  const bodies: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const match = /^(\s*)run:\s*(.*)$/.exec(lines[i]);
    if (!match) {
      continue;
    }
    const baseIndent = match[1].length;
    const inlineValue = match[2].trim();
    if (inlineValue === "|" || inlineValue === ">") {
      const blockLines: string[] = [];
      let j = i + 1;
      while (j < lines.length) {
        const line = lines[j];
        if (line.trim() === "") {
          blockLines.push("");
          j += 1;
          continue;
        }
        const indent = line.length - line.trimStart().length;
        if (indent <= baseIndent) {
          break;
        }
        blockLines.push(line);
        j += 1;
      }
      bodies.push(blockLines.join("\n"));
      i = j - 1;
    } else {
      bodies.push(inlineValue);
    }
  }
  return bodies;
}

afterEach(() => {
  while (createdTempDirs.length > 0) {
    const dir = createdTempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("no-comments-guard", () => {
  it("identifies codebase files and ignores markdown and json", () => {
    expect(isCodebaseFile("lib/split-engine.ts")).toBe(true);
    expect(isCodebaseFile("components/session/item-row.tsx")).toBe(true);
    expect(isCodebaseFile("app/globals.css")).toBe(true);
    expect(isCodebaseFile("supabase/migrations/0003_test.sql")).toBe(true);
    expect(isCodebaseFile(".agents/scripts/pre-tool-no-comments.mjs")).toBe(true);
    expect(isCodebaseFile(".team/tasks/BOARD.md")).toBe(false);
    expect(isCodebaseFile("package.json")).toBe(false);
    expect(isCodebaseFile(".agents/hooks.json")).toBe(false);
    expect(isCodebaseFile("next-env.d.ts")).toBe(false);
    expect(isCodebaseFile("node_modules/pkg/index.js")).toBe(false);
  });

  it("extracts TS/TSX comments while ignoring strings, regex literals, and URLs", () => {
    const clean = [
      'const url = "https://example.com/a//b/*not-a-comment*/";',
      "const re = /https?:\\/\\/foo\\/bar/;",
      'const el = <div>https://example.com</div>;',
      "export { url, re, el };",
    ].join("\n");
    expect(extractComments("sample.tsx", clean)).toHaveLength(0);

    const commented = [
      "const a = 1; " + "/" + "/ inline",
      "const b = <div>{" + "/" + "* jsx *" + "/}</div>;",
      "/" + "* block\nline *" + "/",
    ].join("\n");
    const found = extractComments("sample.tsx", commented);
    expect(found).toHaveLength(3);
    expect(found[0].startLine).toBe(1);
    expect(found[1].startLine).toBe(2);
    expect(found[2].startLine).toBe(3);
    expect(found[2].endLine).toBe(4);
  });

  it("extracts SQL comments while ignoring single-quoted and dollar-quoted strings", () => {
    const cleanSql = [
      "select '-- not a comment', '/* also not */';",
      "create function f() returns text language sql as $$ select '-- ok'; $$;",
    ].join("\n");
    expect(extractComments("migration.sql", cleanSql)).toHaveLength(0);

    const commentedSql = [
      "select 1; -- trailing",
      "/* outer /* nested */ still */ select 2;",
    ].join("\n");
    const found = extractComments("migration.sql", commentedSql);
    expect(found).toHaveLength(2);
  });

  it("extracts CSS comments while allowing url() and string values", () => {
    const cleanCss = [
      'body { background: url(https://example.com/bg.png); content: "/* ok */"; }',
    ].join("\n");
    expect(extractComments("app/globals.css", cleanCss)).toHaveLength(0);

    const commentedCss = "/* header */\nbody { color: red; }";
    expect(extractComments("app/globals.css", commentedCss)).toHaveLength(1);
  });

  it("extracts shell and python comments while permitting line-1 shebangs", () => {
    const cleanSh = "#!/usr/bin/env bash\necho \"# not comment\"\nlen=${#HOME}\n";
    expect(extractComments("script.sh", cleanSh)).toHaveLength(0);

    const commentedSh = "#!/usr/bin/env bash\n# actual comment\necho ok\n";
    expect(extractComments("script.sh", commentedSh)).toHaveLength(1);

    const cleanPy = '#!/usr/bin/env python3\nx = "# literal"\ny = """# multi"""\n';
    expect(extractComments("script.py", cleanPy)).toHaveLength(0);
  });

  it("allows untouched legacy comments while blocking added or edited comments", () => {
    const before = [
      "/" + "/ legacy comment",
      "export const a = 1;",
      "export const b = 2;",
    ].join("\n");

    const safeEdit = [
      "/" + "/ legacy comment",
      "export const a = 1;",
      "export const b = 3;",
    ].join("\n");
    expect(findAddedComments("lib/demo.ts", before, safeEdit)).toHaveLength(0);

    const addedComment = [
      "/" + "/ legacy comment",
      "export const a = 1;",
      "export const b = 3; " + "/" + "/ new",
    ].join("\n");
    expect(findAddedComments("lib/demo.ts", before, addedComment)).toHaveLength(1);

    const modifiedLegacy = [
      "/" + "/ edited legacy comment",
      "export const a = 1;",
      "export const b = 2;",
    ].join("\n");
    expect(findAddedComments("lib/demo.ts", before, modifiedLegacy)).toHaveLength(1);

    const removedLegacy = [
      "export const a = 1;",
      "export const b = 2;",
    ].join("\n");
    expect(findAddedComments("lib/demo.ts", before, removedLegacy)).toHaveLength(0);
  });

  it("evaluates PreToolUse write_file and edit_file payloads accurately", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "no-comments-test-"));
    try {
      const targetFile = path.join(tmpDir, "example.ts");
      fs.writeFileSync(
        targetFile,
        ["/" + "/ existing", "export const n = 1;"].join("\n"),
        "utf8",
      );

      const allowedEdit = evaluateToolCall(
        {
          name: "edit_file",
          args: {
            Path: targetFile,
            Target: ["/" + "/ existing", "export const n = 1;"].join("\n"),
            Replacement: ["/" + "/ existing", "export const n = 2;"].join("\n"),
          },
        },
        tmpDir,
      );
      expect(allowedEdit.allowed).toBe(true);

      const deniedEdit = evaluateToolCall(
        {
          name: "edit_file",
          args: {
            Path: targetFile,
            Target: "export const n = 1;",
            Replacement: "export const n = 2; " + "/" + "/ forbidden",
          },
        },
        tmpDir,
      );
      expect(deniedEdit.allowed).toBe(false);
      expect(deniedEdit.violations).toHaveLength(1);

      const deniedNewFile = evaluateToolCall(
        {
          name: "write_file",
          args: {
            Path: path.join(tmpDir, "fresh.ts"),
            Content: "/" + "* forbidden *" + "/\nexport const x = 1;\n",
          },
        },
        tmpDir,
      );
      expect(deniedNewFile.allowed).toBe(false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("enforces PreToolUse hook stdin/stdout JSON contract", () => {
    const hooksDir = path.resolve(process.cwd(), ".agents");
    const hooksConfig = JSON.parse(
      fs.readFileSync(path.join(hooksDir, "hooks.json"), "utf8"),
    );
    expect(hooksConfig["no-code-comments"].enabled).toBe(true);

    const denyRun = spawnSync("node", ["./scripts/pre-tool-no-comments.mjs"], {
      cwd: hooksDir,
      encoding: "utf8",
      input: JSON.stringify({
        cwd: process.cwd(),
        toolCall: {
          name: "write_file",
          args: {
            Path: path.join(process.cwd(), "lib/hypothetical.ts"),
            Content: "/" + "/ nope\nexport const ok = true;\n",
          },
        },
      }),
    });
    expect(denyRun.status).toBe(0);
    const denyOut = JSON.parse(denyRun.stdout);
    expect(denyOut.decision).toBe("deny");
    expect(denyOut.reason).toContain("Blocked by no-code-comments guardrail");

    const allowRun = spawnSync("node", ["./scripts/pre-tool-no-comments.mjs"], {
      cwd: hooksDir,
      encoding: "utf8",
      input: JSON.stringify({
        cwd: process.cwd(),
        toolCall: {
          name: "write_file",
          args: {
            Path: path.join(process.cwd(), "lib/hypothetical.ts"),
            Content: "export const ok = true;\n",
          },
        },
      }),
    });
    expect(allowRun.status).toBe(0);
    const allowOut = JSON.parse(allowRun.stdout);
    expect(allowOut.decision).toBe("allow");
  });
});

describe("scanGitRefDiff and --base CLI mode", () => {
  it("passes on a clean PR branch and modified files with untouched legacy comments", () => {
    const repoDir = createTempDir();
    initGitRepo(repoDir);

    writeRepoFiles(repoDir, {
      "lib/legacy.ts": [
        "/" + "/ legacy untouched note",
        "export const a = 1;",
        "export const b = 2;",
      ].join("\n"),
    });
    commitAll(repoDir, "initial main commit");

    runGit(repoDir, ["checkout", "-b", "feat/clean"]);
    writeRepoFiles(repoDir, {
      "lib/legacy.ts": [
        "/" + "/ legacy untouched note",
        "export const a = 1;",
        "export const b = 3;",
      ].join("\n"),
      "lib/helper.ts": "export const helper = (n: number) => n * 2;\n",
      "docs/notes.md": "<!-- markdown note -->\n" + "/" + "/ prose\n",
    });
    commitAll(repoDir, "clean feature changes");

    expect(scanGitRefDiff(repoDir, "main")).toHaveLength(0);

    const spaceArg = runGuardCli(repoDir, ["--base", "main"]);
    expect(spaceArg.status).toBe(0);
    expect(spaceArg.stdout).toContain("0 added comments since main");

    const equalsArg = runGuardCli(repoDir, ["--base=main"]);
    expect(equalsArg.status).toBe(0);
    expect(equalsArg.stdout).toContain("0 added comments since main");
  });

  it("detects added comments across multi-commit PRs and modified legacy comments", () => {
    const repoDir = createTempDir();
    initGitRepo(repoDir);

    writeRepoFiles(repoDir, {
      "lib/legacy.ts": [
        "/" + "/ original legacy note",
        "export const a = 1;",
      ].join("\n"),
    });
    commitAll(repoDir, "base commit");

    runGit(repoDir, ["checkout", "-b", "feat/commented"]);
    writeRepoFiles(repoDir, {
      "lib/added.ts": [
        "/" + "/ brand new comment",
        "export const added = true;",
      ].join("\n"),
    });
    commitAll(repoDir, "first feature commit with new comment");

    writeRepoFiles(repoDir, {
      "lib/legacy.ts": [
        "/" + "/ edited legacy note",
        "export const a = 1;",
      ].join("\n"),
      "lib/clean.ts": "export const clean = 42;\n",
    });
    commitAll(repoDir, "second feature commit modifying legacy comment");

    const violations = scanGitRefDiff(repoDir, "main");
    const flaggedPaths = violations.map((item) => item.filePath).sort();
    expect(flaggedPaths).toEqual(["lib/added.ts", "lib/legacy.ts"]);

    const spaceRun = runGuardCli(repoDir, ["--base", "main"]);
    expect(spaceRun.status).toBe(1);
    expect(spaceRun.stderr).toContain("lib/added.ts");
    expect(spaceRun.stderr).toContain("lib/legacy.ts");
    expect(spaceRun.stderr).not.toContain("lib/clean.ts");

    const equalsRun = runGuardCli(repoDir, ["--base=main"]);
    expect(equalsRun.status).toBe(1);
    expect(equalsRun.stderr).toContain("lib/added.ts");
    expect(equalsRun.stderr).toContain("lib/legacy.ts");
  });

  it("uses three-dot merge-base semantics so comments added only on base after fork do not false-positive", () => {
    const repoDir = createTempDir();
    initGitRepo(repoDir);

    writeRepoFiles(repoDir, {
      "lib/shared.ts": "export const version = 1;\n",
    });
    commitAll(repoDir, "fork point");

    runGit(repoDir, ["checkout", "-b", "feat/isolated"]);
    writeRepoFiles(repoDir, {
      "lib/feature.ts": "export const feature = true;\n",
    });
    commitAll(repoDir, "clean feature commit");

    runGit(repoDir, ["checkout", "main"]);
    writeRepoFiles(repoDir, {
      "lib/base-only.ts": [
        "/" + "/ comment committed directly on main after fork",
        "export const baseOnly = 1;",
      ].join("\n"),
      "lib/shared.ts": [
        "/" + "/ main branch change after fork",
        "export const version = 2;",
      ].join("\n"),
    });
    commitAll(repoDir, "main diverges after fork");

    runGit(repoDir, ["checkout", "feat/isolated"]);

    expect(scanGitRefDiff(repoDir, "main")).toHaveLength(0);
    const cleanRun = runGuardCli(repoDir, ["--base", "main"]);
    expect(cleanRun.status).toBe(0);

    writeRepoFiles(repoDir, {
      "lib/feature.ts": [
        "/" + "/ comment on feature branch",
        "export const feature = true;",
      ].join("\n"),
    });
    commitAll(repoDir, "feature adds comment");

    const detected = scanGitRefDiff(repoDir, "main");
    expect(detected.map((item) => item.filePath)).toEqual(["lib/feature.ts"]);

    const failRun = runGuardCli(repoDir, ["--base", "main"]);
    expect(failRun.status).toBe(1);
    expect(failRun.stderr).toContain("lib/feature.ts");
    expect(failRun.stderr).not.toContain("lib/base-only.ts");
    expect(failRun.stderr).not.toContain("lib/shared.ts");
  });

  it("blocks copy-detection bypasses even when git config diff.renames=copies is set", () => {
    const repoDir = createTempDir();
    initGitRepo(repoDir);

    const legacyBody = [
      "/" + "/ legacy comment that must not be copied",
      "export const alpha = 1;",
      "export const beta = 2;",
      "export const gamma = 3;",
      "export const delta = 4;",
    ].join("\n");

    writeRepoFiles(repoDir, {
      "lib/legacy.ts": legacyBody,
    });
    commitAll(repoDir, "seed legacy file");

    runGit(repoDir, ["config", "diff.renames", "copies"]);
    runGit(repoDir, ["checkout", "-b", "feat/copy-bypass"]);

    writeRepoFiles(repoDir, {
      "lib/legacy.ts": legacyBody.replace("delta = 4;", "delta = 5;"),
      "lib/copied-from-modified.ts": legacyBody,
    });
    commitAll(repoDir, "modify source and copy legacy file");

    const rawNameStatusWithoutM = runGit(repoDir, [
      "diff",
      "--name-status",
      "main",
      "HEAD",
    ]);
    expect(rawNameStatusWithoutM).toMatch(
      /^C\d+\tlib\/legacy\.ts\tlib\/copied-from-modified\.ts$/m,
    );

    const results = scanGitRefDiff(repoDir, "main");
    expect(results.map((item) => item.filePath)).toEqual([
      "lib/copied-from-modified.ts",
    ]);

    const cliRun = runGuardCli(repoDir, ["--base", "main"]);
    expect(cliRun.status).toBe(1);
    expect(cliRun.stderr).toContain("lib/copied-from-modified.ts");
    expect(cliRun.stderr).not.toContain("lib/legacy.ts");
  });

  it("allows renamed codebase files with untouched legacy comments but flags non-codebase or ignored renames", () => {
    const repoDir = createTempDir();
    initGitRepo(repoDir);

    writeRepoFiles(repoDir, {
      "lib/old-module.ts": [
        "/" + "/ preserved legacy comment",
        "export const keep = 1;",
      ].join("\n"),
      "notes/scratch.txt": [
        "/" + "/ comment in text file",
        "export const fromText = 1;",
      ].join("\n"),
      "docs/draft.md": [
        "/" + "/ comment in markdown file",
        "export const fromMd = 2;",
      ].join("\n"),
      "dist/ignored.ts": [
        "/" + "/ comment in ignored dist dir",
        "export const fromDist = 3;",
      ].join("\n"),
    });
    commitAll(repoDir, "initial files");

    runGit(repoDir, ["checkout", "-b", "feat/renames"]);
    runGit(repoDir, ["mv", "lib/old-module.ts", "lib/renamed-module.ts"]);
    commitAll(repoDir, "rename codebase file cleanly");

    expect(scanGitRefDiff(repoDir, "main")).toHaveLength(0);
    expect(runGuardCli(repoDir, ["--base", "main"]).status).toBe(0);

    runGit(repoDir, ["mv", "notes/scratch.txt", "lib/from-txt.ts"]);
    runGit(repoDir, ["mv", "docs/draft.md", "lib/from-md.ts"]);
    runGit(repoDir, ["mv", "dist/ignored.ts", "lib/from-dist.ts"]);
    commitAll(repoDir, "rename non-codebase and ignored files into codebase");

    const results = scanGitRefDiff(repoDir, "main");
    expect(results.map((item) => item.filePath).sort()).toEqual([
      "lib/from-dist.ts",
      "lib/from-md.ts",
      "lib/from-txt.ts",
    ]);

    const cliRun = runGuardCli(repoDir, ["--base", "main"]);
    expect(cliRun.status).toBe(1);
    expect(cliRun.stderr).toContain("lib/from-txt.ts");
    expect(cliRun.stderr).toContain("lib/from-md.ts");
    expect(cliRun.stderr).toContain("lib/from-dist.ts");
    expect(cliRun.stderr).not.toContain("lib/renamed-module.ts");
  });

  it("detects changed files across the repo when invoked from a nested subdirectory", () => {
    const repoDir = createTempDir();
    initGitRepo(repoDir);

    writeRepoFiles(repoDir, {
      "root.ts": "export const rootVal = 1;\n",
      "sub/nested/child.ts": "export const childVal = 1;\n",
    });
    commitAll(repoDir, "initial");

    writeRepoFiles(repoDir, {
      "root.ts": "/" + "/ root violation\nexport const rootVal = 2;\n",
      "sub/nested/child.ts":
        "/" + "/ child violation\nexport const childVal = 2;\n",
    });
    commitAll(repoDir, "add comments in root and nested subdirectory");

    const nestedCwd = path.join(repoDir, "sub", "nested");
    const apiResults = scanGitRefDiff(nestedCwd, "HEAD~1");
    expect(apiResults.map((item) => item.filePath).sort()).toEqual([
      "root.ts",
      "sub/nested/child.ts",
    ]);

    const cliRun = runGuardCli(nestedCwd, ["--base", "HEAD~1"]);
    expect(cliRun.status).toBe(1);
    expect(cliRun.stderr).toContain("root.ts");
    expect(cliRun.stderr).toContain("sub/nested/child.ts");
  });

  it("scans repos located under host parent directories named build or dist without false-skipping", () => {
    const parentRoot = createTempDir("no-comments-host-");

    for (const hostSegment of ["build", "dist"]) {
      const repoDir = path.join(parentRoot, hostSegment, "price-split-clone");
      initGitRepo(repoDir);

      writeRepoFiles(repoDir, {
        "src/app.ts": "export const ok = true;\n",
      });
      commitAll(repoDir, "initial");

      writeRepoFiles(repoDir, {
        "src/app.ts": "/" + "/ must be detected\nexport const ok = true;\n",
        "build/generated.ts":
          "/" + "/ ignored inside repo\nexport const gen = 1;\n",
      });
      commitAll(repoDir, "add comment inside repo under host ignored segment");

      const results = scanGitRefDiff(repoDir, "HEAD~1");
      expect(results.map((item) => item.filePath)).toEqual(["src/app.ts"]);

      const cliRun = runGuardCli(repoDir, ["--base", "HEAD~1"]);
      expect(cliRun.status).toBe(1);
      expect(cliRun.stderr).toContain("src/app.ts");
      expect(cliRun.stderr).not.toContain("build/generated.ts");
    }
  });

  it("handles Next.js bracket routes, file deletions, and symlink type changes accurately", () => {
    const repoDir = createTempDir();
    initGitRepo(repoDir);

    writeRepoFiles(repoDir, {
      "app/s/[code]/page.tsx": "export default function Page() { return null; }\n",
      "lib/obsolete.ts": "export const old = 1;\n",
      "lib/regular-to-link.ts": "export const target = 1;\n",
    });
    fs.symlinkSync("obsolete.ts", path.join(repoDir, "lib/link-to-regular.ts"));
    commitAll(repoDir, "seed routes and symlinks");

    writeRepoFiles(repoDir, {
      "app/s/[code]/page.tsx": [
        "/" + "/ dynamic route comment",
        "export default function Page() { return null; }",
      ].join("\n"),
    });
    fs.unlinkSync(path.join(repoDir, "lib/obsolete.ts"));
    fs.unlinkSync(path.join(repoDir, "lib/link-to-regular.ts"));
    writeRepoFiles(repoDir, {
      "lib/link-to-regular.ts": [
        "/" + "/ converted from symlink",
        "export const converted = true;",
      ].join("\n"),
    });
    fs.unlinkSync(path.join(repoDir, "lib/regular-to-link.ts"));
    fs.symlinkSync(
      "../app/s/[code]/page.tsx",
      path.join(repoDir, "lib/regular-to-link.ts"),
    );
    commitAll(repoDir, "update route, delete file, swap symlinks");

    const results = scanGitRefDiff(repoDir, "HEAD~1");
    expect(results.map((item) => item.filePath).sort()).toEqual([
      "app/s/[code]/page.tsx",
      "lib/link-to-regular.ts",
    ]);
  });

  it("supports explicit headRef and simulated GitHub PR merge commits accurately", () => {
    const repoDir = createTempDir();
    initGitRepo(repoDir);

    writeRepoFiles(repoDir, { "lib/base.ts": "export const v = 1;\n" });
    commitAll(repoDir, "fork point");

    runGit(repoDir, ["checkout", "-b", "feat/pr"]);
    writeRepoFiles(repoDir, { "lib/pr.ts": "export const pr = 1;\n" });
    const cleanPrSha = commitAll(repoDir, "clean pr commit");

    runGit(repoDir, ["checkout", "main"]);
    writeRepoFiles(repoDir, {
      "lib/main-only.ts":
        "/" + "/ comment on main after fork\nexport const mainOnly = 1;\n",
    });
    const baseSha = commitAll(repoDir, "main advances");

    expect(scanGitRefDiff(repoDir, baseSha, cleanPrSha)).toHaveLength(0);

    runGit(repoDir, ["checkout", "-b", "pr-merge-sim", baseSha]);
    runGit(repoDir, ["merge", "--no-ff", cleanPrSha, "-m", "merge pr"]);
    expect(scanGitRefDiff(repoDir, baseSha, "HEAD")).toHaveLength(0);

    runGit(repoDir, ["checkout", "feat/pr"]);
    writeRepoFiles(repoDir, {
      "lib/pr.ts": "/" + "/ pr violation\nexport const pr = 2;\n",
    });
    const dirtyPrSha = commitAll(repoDir, "pr adds comment");

    const dirtyResults = scanGitRefDiff(repoDir, baseSha, dirtyPrSha);
    expect(dirtyResults.map((item) => item.filePath)).toEqual(["lib/pr.ts"]);
    expect(() => scanGitRefDiff(repoDir, baseSha, "nonexistent-head")).toThrow();
    expect(() => scanGitRefDiff(repoDir, baseSha, "--bad-head")).toThrow();
  });

  it("fails closed with exit 2 on non-git directories and unborn HEAD", () => {
    const nonGitDir = createTempDir("no-comments-nongit-");
    expect(() => scanGitRefDiff(nonGitDir, "HEAD~1")).toThrow();
    const nonGitRun = runGuardCli(nonGitDir, ["--base", "HEAD~1"]);
    expect(nonGitRun.status).toBe(2);
    expect(nonGitRun.stderr).toContain("No-code-comments guardrail error:");

    const unbornRepo = createTempDir("no-comments-unborn-");
    initGitRepo(unbornRepo);
    expect(() => scanGitRefDiff(unbornRepo, "HEAD~1")).toThrow();
    const unbornRun = runGuardCli(unbornRepo, ["--base", "HEAD~1"]);
    expect(unbornRun.status).toBe(2);
    expect(unbornRun.stderr).toContain("No-code-comments guardrail error:");
  });

  it("fails closed with exit 2 on invalid symbolic refs, dash-prefixed refs, short invalid refs, and malformed CLI args", () => {
    const repoDir = createTempDir();
    initGitRepo(repoDir);
    writeRepoFiles(repoDir, { "lib/a.ts": "export const a = 1;\n" });
    commitAll(repoDir, "first commit");
    writeRepoFiles(repoDir, { "lib/a.ts": "export const a = 2;\n" });
    commitAll(repoDir, "second commit");

    for (const badRef of ["origin/mian", "--bad", "0", "HEAD~99", ""]) {
      expect(() => scanGitRefDiff(repoDir, badRef)).toThrow();
    }

    for (const badArgs of [
      ["--base", "origin/mian"],
      ["--base", "--bad"],
      ["--base=--bad"],
      ["--base", "0"],
      ["--base"],
      ["--base="],
      ["--base", "HEAD~1", "extra"],
    ]) {
      const cliRun = runGuardCli(repoDir, badArgs);
      expect(cliRun.status).toBe(2);
      expect(cliRun.stderr.trim().length).toBeGreaterThan(0);
    }
  });

  it("handles single-commit root repo CI fallbacks (HEAD~1, HEAD^, all-zero SHA, unreachable SHA) with Warning on stderr", () => {
    const zeroSha = "0".repeat(40);
    const missingSha = "a".repeat(40);

    const singleCleanRepo = createTempDir("no-comments-root-clean-");
    initGitRepo(singleCleanRepo);
    writeRepoFiles(singleCleanRepo, { "src/index.ts": "export const ok = 1;\n" });
    commitAll(singleCleanRepo, "single clean root commit");

    for (const ref of ["HEAD~1", "HEAD^", zeroSha, missingSha]) {
      const cliRun = runGuardCli(singleCleanRepo, ["--base", ref]);
      expect(cliRun.status).toBe(0);
      expect(cliRun.stderr).toContain("Warning:");
    }

    const singleCommentedRepo = createTempDir("no-comments-root-comment-");
    initGitRepo(singleCommentedRepo);
    writeRepoFiles(singleCommentedRepo, {
      "src/init.ts": "/" + "/ comment in root commit\nexport const init = 1;\n",
    });
    commitAll(singleCommentedRepo, "single root commit with comment");

    for (const ref of ["HEAD~1", zeroSha, missingSha]) {
      const cliRun = runGuardCli(singleCommentedRepo, ["--base", ref]);
      expect(cliRun.status).toBe(1);
      expect(cliRun.stderr).toContain("Warning:");
      expect(cliRun.stderr).toContain("src/init.ts");
    }
  });

  it("handles multi-commit CI fallbacks (all-zero SHA, unreachable force-push SHA, unrelated histories) with Warning on stderr", () => {
    const zeroSha = "0".repeat(40);
    const missingSha = "f".repeat(40);

    const multiRepo = createTempDir("no-comments-fallback-multi-");
    initGitRepo(multiRepo);
    writeRepoFiles(multiRepo, {
      "src/legacy.ts": "/" + "/ untouched legacy\nexport const legacy = 1;\n",
    });
    commitAll(multiRepo, "commit 1 with legacy comment");

    writeRepoFiles(multiRepo, {
      "src/clean.ts": "export const clean = 1;\n",
    });
    commitAll(multiRepo, "commit 2 clean");

    for (const ref of [zeroSha, missingSha]) {
      const cleanFallback = runGuardCli(multiRepo, ["--base", ref]);
      expect(cleanFallback.status).toBe(0);
      expect(cleanFallback.stderr).toContain("Warning:");
    }

    writeRepoFiles(multiRepo, {
      "src/new-violation.ts": "/" + "/ force-push added comment\nexport const bad = 1;\n",
    });
    commitAll(multiRepo, "commit 3 adds comment");

    for (const ref of [zeroSha, missingSha]) {
      const failFallback = runGuardCli(multiRepo, ["--base", ref]);
      expect(failFallback.status).toBe(1);
      expect(failFallback.stderr).toContain("Warning:");
      expect(failFallback.stderr).toContain("src/new-violation.ts");
      expect(failFallback.stderr).not.toContain("src/legacy.ts");
    }

    runGit(multiRepo, ["checkout", "--orphan", "unrelated-base"]);
    runGit(multiRepo, ["rm", "-rf", "."]);
    writeRepoFiles(multiRepo, { "src/other.ts": "export const other = 1;\n" });
    commitAll(multiRepo, "orphan commit");
    runGit(multiRepo, ["checkout", "main"]);

    const unrelatedRun = runGuardCli(multiRepo, ["--base", "unrelated-base"]);
    expect(unrelatedRun.status).toBe(1);
    expect(unrelatedRun.stderr).toContain("Warning:");
    expect(unrelatedRun.stderr).toContain("no common merge-base");
    expect(unrelatedRun.stderr).toContain("src/new-violation.ts");
  });
});

describe("GitHub Actions CI workflow (.github/workflows/ci.yml)", () => {
  it("contains zero code comments and defines required triggers, least-privilege permissions, concurrency, and steps", () => {
    expect(fs.existsSync(CI_WORKFLOW_PATH)).toBe(true);
    const workflowText = fs.readFileSync(CI_WORKFLOW_PATH, "utf8");

    expect(extractComments(CI_WORKFLOW_PATH, workflowText)).toHaveLength(0);
    const filesCheck = runGuardCli(process.cwd(), [
      "--files",
      ".github/workflows/ci.yml",
    ]);
    expect(filesCheck.status).toBe(0);

    expect(workflowText).toMatch(/^on:\s*\n\s+pull_request:\s*\n\s+push:\s*\n\s+branches:\s*\n\s+-\s+main$/m);
    expect(workflowText).toMatch(/^permissions:\s*\n\s+contents:\s+read$/m);
    expect(workflowText).not.toMatch(/:\s*write\b/);
    expect(workflowText).toMatch(
      /^concurrency:\s*\n\s+group:\s+\$\{\{\s*github\.workflow\s*\}\}-\$\{\{\s*github\.ref\s*\}\}\s*\n\s+cancel-in-progress:\s+\$\{\{\s*github\.ref != 'refs\/heads\/main'\s*\}\}$/m,
    );

    expect(workflowText).toContain("uses: actions/checkout@v4");
    expect(workflowText).toMatch(/fetch-depth:\s*0\b/);
    expect(workflowText).toContain("uses: actions/setup-node@v4");
    expect(workflowText).toMatch(/node-version:\s*22\b/);
    expect(workflowText).toMatch(/cache:\s*npm\b/);
    expect(workflowText).toMatch(/run:\s*npm ci\b/);

    expect(workflowText).toContain("EVENT_NAME: ${{ github.event_name }}");
    expect(workflowText).toContain(
      "PR_BASE_SHA: ${{ github.event.pull_request.base.sha }}",
    );
    expect(workflowText).toContain("PUSH_BEFORE_SHA: ${{ github.event.before }}");
    expect(workflowText).toContain(
      'node .agents/scripts/no-comments-guard.mjs --base "$BASE_REF"',
    );

    const orderedCommands = [
      'node .agents/scripts/no-comments-guard.mjs --base "$BASE_REF"',
      "npm run lint",
      "npm run typecheck",
      "npm test",
      "npm run build",
    ];
    let lastIndex = -1;
    for (const command of orderedCommands) {
      const idx = workflowText.indexOf(command);
      expect(idx).toBeGreaterThan(lastIndex);
      lastIndex = idx;
    }

    const packageJson = JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, "utf8")) as {
      scripts?: Record<string, string>;
    };
    expect(packageJson.scripts?.typecheck).toContain("next typegen");
    expect(packageJson.scripts?.typecheck).toContain("tsc --noEmit");
    expect(packageJson.scripts?.verify).toContain("npm run check:no-comments");
    expect(packageJson.scripts?.verify).toContain("npm run lint");
    expect(packageJson.scripts?.verify).toContain("npm run typecheck");
    expect(packageJson.scripts?.verify).toContain("npm test");

    expect(workflowText).toContain(
      "NEXT_PUBLIC_SUPABASE_URL: https://placeholder.supabase.co",
    );
    expect(workflowText).toContain(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: sb_publishable_ci_placeholder",
    );
    expect(workflowText).not.toContain("secrets.");
  });

  it("never interpolates GitHub Actions expressions directly inside shell run blocks", () => {
    const workflowText = fs.readFileSync(CI_WORKFLOW_PATH, "utf8");
    const runBodies = extractWorkflowRunBodies(workflowText);
    expect(runBodies.length).toBeGreaterThanOrEqual(6);
    for (const body of runBodies) {
      expect(body).not.toContain("${{");
    }
  });
});
