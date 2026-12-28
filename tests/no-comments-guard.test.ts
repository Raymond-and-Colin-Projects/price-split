import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  evaluateToolCall,
  extractComments,
  findAddedComments,
  isCodebaseFile,
} from "../.agents/scripts/no-comments-guard.mjs";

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
