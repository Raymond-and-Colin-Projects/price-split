import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import ts from "typescript";

const IGNORED_PATH_SEGMENTS = new Set([
  "node_modules",
  ".next",
  ".git",
  "out",
  "build",
  "dist",
  "coverage",
]);

const JS_TS_SCRIPT_KINDS = new Map([
  [".ts", ts.ScriptKind.TS],
  [".mts", ts.ScriptKind.TS],
  [".cts", ts.ScriptKind.TS],
  [".tsx", ts.ScriptKind.TSX],
  [".js", ts.ScriptKind.JS],
  [".mjs", ts.ScriptKind.JS],
  [".cjs", ts.ScriptKind.JS],
  [".jsx", ts.ScriptKind.JSX],
]);

const CSS_EXTENSIONS = new Set([".css", ".scss", ".less"]);
const SQL_EXTENSIONS = new Set([".sql"]);
const PYTHON_EXTENSIONS = new Set([".py"]);
const SHELL_EXTENSIONS = new Set([".sh", ".bash", ".zsh"]);
const YAML_EXTENSIONS = new Set([".yml", ".yaml"]);
const HTML_EXTENSIONS = new Set([".html", ".htm"]);

export function isCodebaseFile(filePath) {
  if (!filePath || typeof filePath !== "string") {
    return false;
  }
  const normalized = filePath.replaceAll("\\", "/");
  const segments = normalized.split("/");
  for (const seg of segments) {
    if (IGNORED_PATH_SEGMENTS.has(seg)) {
      return false;
    }
  }
  const base = path.basename(normalized);
  if (base === "next-env.d.ts") {
    return false;
  }
  const ext = path.extname(base).toLowerCase();
  return (
    JS_TS_SCRIPT_KINDS.has(ext) ||
    CSS_EXTENSIONS.has(ext) ||
    SQL_EXTENSIONS.has(ext) ||
    PYTHON_EXTENSIONS.has(ext) ||
    SHELL_EXTENSIONS.has(ext) ||
    YAML_EXTENSIONS.has(ext) ||
    HTML_EXTENSIONS.has(ext)
  );
}

function buildLineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) {
      starts.push(i + 1);
    }
  }
  return starts;
}

function offsetToLine(lineStarts, offset) {
  let low = 0;
  let high = lineStarts.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lineStarts[mid] <= offset) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return Math.max(1, high + 1);
}

function makeComment(text, lineStarts, startOffset, endOffset) {
  const safeEnd = Math.max(startOffset, endOffset - 1);
  const raw = text.slice(startOffset, endOffset).trim();
  const preview = raw.length > 80 ? `${raw.slice(0, 77)}...` : raw;
  return {
    startOffset,
    endOffset,
    startLine: offsetToLine(lineStarts, startOffset),
    endLine: offsetToLine(lineStarts, safeEnd),
    preview,
  };
}

function extractJsTsComments(filePath, text, scriptKind) {
  const sourceFile = ts.createSourceFile(
    filePath,
    text,
    ts.ScriptTarget.Latest,
    true,
    scriptKind,
  );
  const lineStarts = buildLineStarts(text);
  const seen = new Set();
  const comments = [];

  function recordRanges(ranges) {
    if (!ranges) {
      return;
    }
    for (const range of ranges) {
      const key = `${range.pos}:${range.end}`;
      if (!seen.has(key)) {
        seen.add(key);
        comments.push(makeComment(text, lineStarts, range.pos, range.end));
      }
    }
  }

  function visit(node) {
    recordRanges(ts.getLeadingCommentRanges(text, node.pos));
    recordRanges(ts.getTrailingCommentRanges(text, node.end));
    const children = node.getChildren(sourceFile);
    for (let i = 0; i < children.length; i += 1) {
      visit(children[i]);
    }
  }

  visit(sourceFile);
  comments.sort((a, b) => a.startOffset - b.startOffset);
  return comments;
}

function extractCssComments(text, allowLineComments) {
  const lineStarts = buildLineStarts(text);
  const comments = [];
  let i = 0;
  const n = text.length;

  while (i < n) {
    const ch = text[i];

    if (ch === "'" || ch === '"') {
      const quote = ch;
      i += 1;
      while (i < n) {
        if (text[i] === "\\") {
          i += 2;
          continue;
        }
        if (text[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    if (
      (ch === "u" || ch === "U") &&
      text.slice(i, i + 4).toLowerCase() === "url("
    ) {
      i += 4;
      while (i < n && /\s/.test(text[i])) {
        i += 1;
      }
      if (i < n && text[i] !== "'" && text[i] !== '"') {
        while (i < n && text[i] !== ")") {
          if (text[i] === "\\") {
            i += 2;
            continue;
          }
          i += 1;
        }
      }
      continue;
    }

    if (ch === "/" && text[i + 1] === "*") {
      const start = i;
      i += 2;
      while (i < n && !(text[i] === "*" && text[i + 1] === "/")) {
        i += 1;
      }
      const end = i < n ? i + 2 : n;
      comments.push(makeComment(text, lineStarts, start, end));
      i = end;
      continue;
    }

    if (allowLineComments && ch === "/" && text[i + 1] === "/") {
      const start = i;
      i += 2;
      while (i < n && text[i] !== "\n") {
        i += 1;
      }
      comments.push(makeComment(text, lineStarts, start, i));
      continue;
    }

    i += 1;
  }

  return comments;
}

function extractSqlComments(text) {
  const lineStarts = buildLineStarts(text);
  const comments = [];
  let i = 0;
  const n = text.length;

  while (i < n) {
    const ch = text[i];

    if (ch === "'") {
      const isEscape = i > 0 && (text[i - 1] === "E" || text[i - 1] === "e");
      i += 1;
      while (i < n) {
        if (isEscape && text[i] === "\\") {
          i += 2;
          continue;
        }
        if (text[i] === "'") {
          if (text[i + 1] === "'") {
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    if (ch === '"') {
      i += 1;
      while (i < n) {
        if (text[i] === '"') {
          if (text[i + 1] === '"') {
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    if (ch === "$") {
      const match = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(text.slice(i));
      if (match) {
        const tag = match[0];
        const closeIdx = text.indexOf(tag, i + tag.length);
        i = closeIdx === -1 ? n : closeIdx + tag.length;
        continue;
      }
    }

    if (ch === "-" && text[i + 1] === "-") {
      const start = i;
      i += 2;
      while (i < n && text[i] !== "\n") {
        i += 1;
      }
      comments.push(makeComment(text, lineStarts, start, i));
      continue;
    }

    if (ch === "/" && text[i + 1] === "*") {
      const start = i;
      i += 2;
      let depth = 1;
      while (i < n && depth > 0) {
        if (text[i] === "/" && text[i + 1] === "*") {
          depth += 1;
          i += 2;
          continue;
        }
        if (text[i] === "*" && text[i + 1] === "/") {
          depth -= 1;
          i += 2;
          continue;
        }
        i += 1;
      }
      comments.push(makeComment(text, lineStarts, start, i));
      continue;
    }

    i += 1;
  }

  return comments;
}

function extractHashComments(text, mode) {
  const lineStarts = buildLineStarts(text);
  const comments = [];
  let i = 0;
  const n = text.length;

  if ((mode === "python" || mode === "shell") && text.startsWith("#!")) {
    while (i < n && text[i] !== "\n") {
      i += 1;
    }
  }

  while (i < n) {
    const ch = text[i];

    if (mode === "python" && (ch === "'" || ch === '"')) {
      const triple = text[i + 1] === ch && text[i + 2] === ch;
      if (triple) {
        const delim = ch.repeat(3);
        i += 3;
        while (i < n) {
          if (text[i] === "\\") {
            i += 2;
            continue;
          }
          if (text.startsWith(delim, i)) {
            i += 3;
            break;
          }
          i += 1;
        }
        continue;
      }
      const quote = ch;
      i += 1;
      while (i < n && text[i] !== "\n") {
        if (text[i] === "\\") {
          i += 2;
          continue;
        }
        if (text[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    if ((mode === "shell" || mode === "yaml") && (ch === "'" || ch === '"')) {
      const quote = ch;
      i += 1;
      while (i < n) {
        if (quote === '"' && text[i] === "\\") {
          i += 2;
          continue;
        }
        if (quote === "'" && mode === "yaml" && text[i] === "'" && text[i + 1] === "'") {
          i += 2;
          continue;
        }
        if (text[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    if (ch === "#") {
      const prev = i === 0 ? "\n" : text[i - 1];
      const startsComment =
        mode === "python"
          ? true
          : mode === "shell"
            ? prev === "\n" ||
              prev === "\r" ||
              prev === " " ||
              prev === "\t" ||
              prev === ";" ||
              prev === "(" ||
              prev === "|" ||
              prev === "&"
            : prev === "\n" || prev === "\r" || prev === " " || prev === "\t";

      if (startsComment) {
        const start = i;
        while (i < n && text[i] !== "\n") {
          i += 1;
        }
        comments.push(makeComment(text, lineStarts, start, i));
        continue;
      }
    }

    i += 1;
  }

  return comments;
}

function extractHtmlComments(text) {
  const lineStarts = buildLineStarts(text);
  const comments = [];
  let i = 0;
  const n = text.length;

  while (i < n) {
    const start = text.indexOf("<!--", i);
    if (start === -1) {
      break;
    }
    const endIdx = text.indexOf("-->", start + 4);
    const end = endIdx === -1 ? n : endIdx + 3;
    comments.push(makeComment(text, lineStarts, start, end));
    i = end;
  }

  return comments;
}

export function extractComments(filePath, text) {
  if (!text) {
    return [];
  }
  const ext = path.extname(filePath).toLowerCase();
  const scriptKind = JS_TS_SCRIPT_KINDS.get(ext);
  if (scriptKind !== undefined) {
    return extractJsTsComments(filePath, text, scriptKind);
  }
  if (CSS_EXTENSIONS.has(ext)) {
    return extractCssComments(text, ext !== ".css");
  }
  if (SQL_EXTENSIONS.has(ext)) {
    return extractSqlComments(text);
  }
  if (PYTHON_EXTENSIONS.has(ext)) {
    return extractHashComments(text, "python");
  }
  if (SHELL_EXTENSIONS.has(ext)) {
    return extractHashComments(text, "shell");
  }
  if (YAML_EXTENSIONS.has(ext)) {
    return extractHashComments(text, "yaml");
  }
  if (HTML_EXTENSIONS.has(ext)) {
    return extractHtmlComments(text);
  }
  return [];
}

export function computeChangedLines(beforeText, afterText) {
  const changed = new Set();
  const afterLines = afterText.split(/\r?\n/);

  if (!beforeText) {
    for (let line = 1; line <= afterLines.length; line += 1) {
      changed.add(line);
    }
    return changed;
  }

  const beforeLines = beforeText.split(/\r?\n/);

  let prefix = 0;
  const minLen = Math.min(beforeLines.length, afterLines.length);
  while (prefix < minLen && beforeLines[prefix] === afterLines[prefix]) {
    prefix += 1;
  }

  let suffix = 0;
  while (
    suffix < beforeLines.length - prefix &&
    suffix < afterLines.length - prefix &&
    beforeLines[beforeLines.length - 1 - suffix] ===
      afterLines[afterLines.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const bMid = beforeLines.slice(prefix, beforeLines.length - suffix);
  const aMid = afterLines.slice(prefix, afterLines.length - suffix);

  if (aMid.length === 0) {
    return changed;
  }

  if (bMid.length === 0 || bMid.length * aMid.length > 4_000_000) {
    for (let j = 0; j < aMid.length; j += 1) {
      changed.add(prefix + j + 1);
    }
    return changed;
  }

  const rows = bMid.length + 1;
  const cols = aMid.length + 1;
  const dp = new Int32Array(rows * cols);

  for (let i = bMid.length - 1; i >= 0; i -= 1) {
    const rowOffset = i * cols;
    const nextRowOffset = (i + 1) * cols;
    for (let j = aMid.length - 1; j >= 0; j -= 1) {
      if (bMid[i] === aMid[j]) {
        dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
      } else {
        const down = dp[nextRowOffset + j];
        const right = dp[rowOffset + j + 1];
        dp[rowOffset + j] = down >= right ? down : right;
      }
    }
  }

  const matchedAfter = new Set();
  let i = 0;
  let j = 0;
  while (i < bMid.length && j < aMid.length) {
    if (bMid[i] === aMid[j]) {
      matchedAfter.add(j);
      i += 1;
      j += 1;
    } else if (dp[(i + 1) * cols + j] >= dp[i * cols + j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }

  for (let idx = 0; idx < aMid.length; idx += 1) {
    if (!matchedAfter.has(idx)) {
      changed.add(prefix + idx + 1);
    }
  }

  return changed;
}

export function findAddedComments(filePath, beforeText, afterText) {
  if (!isCodebaseFile(filePath)) {
    return [];
  }
  const comments = extractComments(filePath, afterText);
  if (comments.length === 0) {
    return [];
  }
  const changedLines = computeChangedLines(beforeText, afterText);
  if (changedLines.size === 0) {
    return [];
  }
  const violations = [];
  for (const comment of comments) {
    for (let line = comment.startLine; line <= comment.endLine; line += 1) {
      if (changedLines.has(line)) {
        violations.push(comment);
        break;
      }
    }
  }
  return violations;
}

export function applyEditOperations(beforeText, edits) {
  const spans = [];
  let unmatchedReplacements = [];

  for (const edit of edits) {
    const target = typeof edit.Target === "string" ? edit.Target : edit.target;
    const replacement =
      typeof edit.Replacement === "string"
        ? edit.Replacement
        : typeof edit.replacement === "string"
          ? edit.replacement
          : "";

    if (!target) {
      unmatchedReplacements.push(replacement);
      continue;
    }

    let searchFrom = 0;
    let found = false;
    while (searchFrom <= beforeText.length) {
      const idx = beforeText.indexOf(target, searchFrom);
      if (idx === -1) {
        break;
      }
      found = true;
      spans.push({ start: idx, end: idx + target.length, replacement });
      searchFrom = idx + target.length;
    }

    if (!found) {
      unmatchedReplacements.push(replacement);
    }
  }

  spans.sort((a, b) => b.start - a.start);
  let afterText = beforeText;
  for (const span of spans) {
    afterText =
      afterText.slice(0, span.start) +
      span.replacement +
      afterText.slice(span.end);
  }

  return { afterText, unmatchedReplacements };
}

export function evaluateToolCall(toolCall, workspaceDir) {
  const name = toolCall?.name || "";
  const args = toolCall?.args || {};

  const rawPath =
    args.Path ??
    args.path ??
    args.TargetFile ??
    args.targetFile ??
    "";
  if (!rawPath || typeof rawPath !== "string") {
    return { allowed: true, violations: [] };
  }

  const resolvedPath = path.isAbsolute(rawPath)
    ? rawPath
    : path.resolve(workspaceDir || process.cwd(), rawPath);

  if (!isCodebaseFile(resolvedPath)) {
    return { allowed: true, violations: [] };
  }

  const beforeText = fs.existsSync(resolvedPath)
    ? fs.readFileSync(resolvedPath, "utf8")
    : "";

  if (name === "write_file" || name === "write_to_file") {
    const content =
      typeof args.Content === "string"
        ? args.Content
        : typeof args.CodeContent === "string"
          ? args.CodeContent
          : "";
    const afterText = args.Append ? `${beforeText}${content}` : content;
    const violations = findAddedComments(resolvedPath, beforeText, afterText);
    return {
      allowed: violations.length === 0,
      filePath: resolvedPath,
      violations,
    };
  }

  if (
    name === "edit_file" ||
    name === "replace_file_content" ||
    name === "multi_replace_file_content"
  ) {
    const edits = [];
    if (Array.isArray(args.Edits)) {
      for (const item of args.Edits) {
        edits.push({
          Target: item?.Target ?? item?.target ?? "",
          Replacement: item?.Replacement ?? item?.replacement ?? "",
        });
      }
    } else if (Array.isArray(args.ReplacementChunks)) {
      for (const chunk of args.ReplacementChunks) {
        edits.push({
          Target: chunk?.TargetContent ?? "",
          Replacement: chunk?.ReplacementContent ?? "",
        });
      }
    } else {
      edits.push({
        Target: args.Target ?? args.TargetContent ?? "",
        Replacement: args.Replacement ?? args.ReplacementContent ?? "",
      });
    }

    const { afterText, unmatchedReplacements } = applyEditOperations(
      beforeText,
      edits,
    );
    const violations = findAddedComments(resolvedPath, beforeText, afterText);

    for (const snippet of unmatchedReplacements) {
      const snippetViolations = extractComments(resolvedPath, snippet);
      violations.push(...snippetViolations);
    }

    return {
      allowed: violations.length === 0,
      filePath: resolvedPath,
      violations,
    };
  }

  return { allowed: true, violations: [] };
}

const ZERO_GIT_SHA = /^0{40}(?:0{24})?$/;
const FULL_HEX_GIT_SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i;
const ROOT_PARENT_BASE_REFS = new Set(["HEAD~1", "HEAD^", "HEAD^1"]);
const FALLBACK_EMPTY_TREE_SHA = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

function formatGitError(err) {
  if (err && typeof err === "object") {
    const stderr = typeof err.stderr === "string" ? err.stderr.trim() : "";
    if (stderr) {
      return stderr;
    }
    if (err instanceof Error) {
      return err.message;
    }
  }
  return String(err);
}

function runGit(args, cwd, input) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
    ...(input === undefined ? {} : { input }),
  });
}

function getGitFileContent(ref, relPath, repoRoot) {
  try {
    return runGit(["show", `${ref}:${relPath}`], repoRoot);
  } catch {
    return null;
  }
}

function readGitBlobStrict(ref, relPath, repoRoot) {
  try {
    return runGit(["show", `${ref}:${relPath}`], repoRoot);
  } catch (err) {
    throw new Error(
      `Failed to read git blob "${ref}:${relPath}": ${formatGitError(err)}`,
    );
  }
}

function getHeadFileContent(relPath, repoRoot) {
  return getGitFileContent("HEAD", relPath, repoRoot) ?? "";
}

function resolveGitTopLevel(cwd) {
  let topLevel = "";
  try {
    topLevel = runGit(["rev-parse", "--show-toplevel"], cwd).trim();
  } catch (err) {
    throw new Error(
      `Failed to resolve git repository root from "${cwd}": ${formatGitError(err)}`,
    );
  }
  if (!topLevel) {
    throw new Error(`Failed to resolve git repository root from "${cwd}".`);
  }
  return topLevel;
}

function tryResolveCommit(repoRoot, ref) {
  if (typeof ref !== "string") {
    return null;
  }
  const trimmed = ref.trim();
  if (!trimmed || trimmed.startsWith("-") || ZERO_GIT_SHA.test(trimmed)) {
    return null;
  }
  try {
    return runGit(
      ["rev-parse", "--verify", "--quiet", `${trimmed}^{commit}`],
      repoRoot,
    ).trim();
  } catch {
    return null;
  }
}

function resolveCommitStrict(repoRoot, ref, label) {
  if (typeof ref !== "string") {
    throw new Error(`Invalid ${label} ref: expected a non-empty string.`);
  }
  const trimmed = ref.trim();
  if (!trimmed || trimmed.startsWith("-")) {
    throw new Error(`Invalid ${label} ref: ${JSON.stringify(ref)}.`);
  }
  try {
    const sha = runGit(
      ["rev-parse", "--verify", "--quiet", `${trimmed}^{commit}`],
      repoRoot,
    ).trim();
    if (!sha) {
      throw new Error(`Unable to resolve ${label} ref "${trimmed}" to a commit.`);
    }
    return sha;
  } catch (err) {
    throw new Error(
      `Unable to resolve ${label} ref "${trimmed}" to a commit: ${formatGitError(err)}`,
    );
  }
}

function tryMergeBase(repoRoot, baseSha, headSha) {
  try {
    return runGit(["merge-base", baseSha, headSha], repoRoot).trim();
  } catch {
    return null;
  }
}

function getEmptyTreeSha(repoRoot) {
  try {
    const sha = runGit(
      ["hash-object", "-t", "tree", "--stdin"],
      repoRoot,
      "",
    ).trim();
    return sha || FALLBACK_EMPTY_TREE_SHA;
  } catch {
    return FALLBACK_EMPTY_TREE_SHA;
  }
}

function isRegularFileInTree(repoRoot, ref, relPath) {
  let line = "";
  try {
    line = runGit(
      ["ls-tree", "--full-tree", "-z", ref, "--", relPath],
      repoRoot,
    );
  } catch (err) {
    throw new Error(
      `Failed to inspect git tree entry "${ref}:${relPath}": ${formatGitError(err)}`,
    );
  }
  return line.startsWith("100");
}

function resolveComparisonBase(repoRoot, baseRef, headSha) {
  const trimmedBase = typeof baseRef === "string" ? baseRef.trim() : "";
  if (!trimmedBase || trimmedBase.startsWith("-")) {
    throw new Error(`Invalid base ref: ${JSON.stringify(baseRef)}.`);
  }

  if (ZERO_GIT_SHA.test(trimmedBase)) {
    const parentSha = tryResolveCommit(repoRoot, `${headSha}~1`);
    if (parentSha) {
      console.error(
        `Warning: base ref "${trimmedBase}" is an all-zero null SHA; falling back to parent commit ${parentSha}.`,
      );
      return {
        baseTree: parentSha,
        isEmptyTree: false,
      };
    }
    console.error(
      `Warning: base ref "${trimmedBase}" is an all-zero null SHA and HEAD has no parent; falling back to empty tree.`,
    );
    return {
      baseTree: getEmptyTreeSha(repoRoot),
      isEmptyTree: true,
    };
  }

  const resolvedBase = tryResolveCommit(repoRoot, trimmedBase);
  if (resolvedBase) {
    const mergeBase = tryMergeBase(repoRoot, resolvedBase, headSha);
    if (mergeBase) {
      return {
        baseTree: mergeBase,
        isEmptyTree: false,
      };
    }
    console.error(
      `Warning: no common merge-base between "${trimmedBase}" and ${headSha}; falling back to direct diff ${resolvedBase}..${headSha}.`,
    );
    return {
      baseTree: resolvedBase,
      isEmptyTree: false,
    };
  }

  if (FULL_HEX_GIT_SHA.test(trimmedBase)) {
    const parentSha = tryResolveCommit(repoRoot, `${headSha}~1`);
    if (parentSha) {
      console.error(
        `Warning: base commit "${trimmedBase}" is unavailable locally; falling back to parent commit ${parentSha}.`,
      );
      return {
        baseTree: parentSha,
        isEmptyTree: false,
      };
    }
    console.error(
      `Warning: base commit "${trimmedBase}" is unavailable locally and HEAD has no parent; falling back to empty tree.`,
    );
    return {
      baseTree: getEmptyTreeSha(repoRoot),
      isEmptyTree: true,
    };
  }

  if (ROOT_PARENT_BASE_REFS.has(trimmedBase)) {
    const parentSha = tryResolveCommit(repoRoot, `${headSha}~1`);
    if (!parentSha) {
      console.error(
        `Warning: base ref "${trimmedBase}" does not exist because HEAD has no parent; falling back to empty tree.`,
      );
      return {
        baseTree: getEmptyTreeSha(repoRoot),
        isEmptyTree: true,
      };
    }
  }

  throw new Error(
    `Unable to resolve base ref "${trimmedBase}". Ensure the ref exists locally (for example, fetch full history with fetch-depth: 0).`,
  );
}

function parseNameStatusEntries(diffOutput) {
  if (!diffOutput) {
    return [];
  }
  const tokens = diffOutput.split("\0");
  if (tokens.length > 0 && tokens[tokens.length - 1] === "") {
    tokens.pop();
  }
  const entries = [];
  for (let i = 0; i < tokens.length; ) {
    const status = tokens[i];
    if (!status) {
      i += 1;
      continue;
    }
    const code = status[0];
    if (code === "R" || code === "C") {
      const oldPath = tokens[i + 1];
      const newPath = tokens[i + 2];
      i += 3;
      if (oldPath && newPath) {
        entries.push({ status: code, oldPath, newPath });
      }
    } else {
      const filePath = tokens[i + 1];
      i += 2;
      if (filePath) {
        entries.push({ status: code, oldPath: filePath, newPath: filePath });
      }
    }
  }
  return entries;
}

export function scanGitRefDiff(repoRoot, baseRef, headRef = "HEAD") {
  const resolvedRoot = path.resolve(repoRoot || process.cwd());
  const gitTopLevel = resolveGitTopLevel(resolvedRoot);
  const headSha = resolveCommitStrict(gitTopLevel, headRef, "head");

  const { baseTree, isEmptyTree } = resolveComparisonBase(
    gitTopLevel,
    baseRef,
    headSha,
  );

  let diffOutput = "";
  try {
    diffOutput = runGit(
      [
        "diff",
        "--name-status",
        "-z",
        "-M",
        "--no-ext-diff",
        baseTree,
        headSha,
        "--",
      ],
      gitTopLevel,
    );
  } catch (err) {
    throw new Error(
      `Failed to compute git diff between "${baseTree}" and "${headSha}": ${formatGitError(err)}`,
    );
  }

  const entries = parseNameStatusEntries(diffOutput);
  const results = [];

  for (const entry of entries) {
    if (entry.status === "D") {
      continue;
    }

    if (!isCodebaseFile(entry.newPath)) {
      continue;
    }

    if (!isRegularFileInTree(gitTopLevel, headSha, entry.newPath)) {
      continue;
    }

    const afterText = readGitBlobStrict(headSha, entry.newPath, gitTopLevel);

    let beforeText = "";
    const comparesAgainstBase =
      entry.status === "M" || entry.status === "R" || entry.status === "T";
    if (
      !isEmptyTree &&
      comparesAgainstBase &&
      isCodebaseFile(entry.oldPath) &&
      (entry.status !== "T" ||
        isRegularFileInTree(gitTopLevel, baseTree, entry.oldPath))
    ) {
      beforeText = readGitBlobStrict(baseTree, entry.oldPath, gitTopLevel);
    }

    const violations = findAddedComments(entry.newPath, beforeText, afterText);
    if (violations.length > 0) {
      results.push({ filePath: entry.newPath, violations });
    }
  }

  return results;
}

export function scanGitWorkingTree(repoRoot) {
  const resolvedRoot = path.resolve(repoRoot || process.cwd());
  let statusOutput = "";
  try {
    statusOutput = runGit(
      ["status", "--porcelain=v1", "-uall", "-z"],
      resolvedRoot,
    );
  } catch {
    return [];
  }

  const entries = statusOutput.split("\0").filter(Boolean);
  const results = [];

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const status = entry.slice(0, 2);
    const relPath = entry.slice(3);
    let headPath = relPath;

    if (status.includes("R") || status.includes("C")) {
      headPath = entries[i + 1] || relPath;
      i += 1;
    }

    if (status.includes("D")) {
      continue;
    }

    const absPath = path.join(resolvedRoot, relPath);
    if (!isCodebaseFile(absPath) || !fs.existsSync(absPath)) {
      continue;
    }

    const stat = fs.statSync(absPath);
    if (!stat.isFile()) {
      continue;
    }

    const afterText = fs.readFileSync(absPath, "utf8");
    const beforeText = status === "??" ? "" : getHeadFileContent(headPath, resolvedRoot);
    const violations = findAddedComments(absPath, beforeText, afterText);

    if (violations.length > 0) {
      results.push({ filePath: relPath, violations });
    }
  }

  return results;
}

export function formatViolationSummary(filePath, violations) {
  const details = violations
    .slice(0, 5)
    .map((v) => `line ${v.startLine}: ${JSON.stringify(v.preview)}`)
    .join("; ");
  const extra =
    violations.length > 5 ? ` (+${violations.length - 5} more)` : "";
  return `${filePath} (${details}${extra})`;
}

function parseBaseRefArg(args) {
  if (args.length === 2 && args[0] === "--base") {
    const value = args[1].trim();
    if (!value || value.startsWith("-")) {
      return { present: true, valid: false, baseRef: "" };
    }
    return { present: true, valid: true, baseRef: value };
  }
  if (args.length === 1 && args[0].startsWith("--base=")) {
    const value = args[0].slice("--base=".length).trim();
    if (!value || value.startsWith("-")) {
      return { present: true, valid: false, baseRef: "" };
    }
    return { present: true, valid: true, baseRef: value };
  }
  if (args[0] === "--base" || args[0]?.startsWith("--base=")) {
    return { present: true, valid: false, baseRef: "" };
  }
  return { present: false, valid: false, baseRef: "" };
}

function runCli() {
  const args = process.argv.slice(2);
  const repoRoot = process.cwd();

  if (args.length === 0 || (args.length === 1 && args[0] === "--diff")) {
    const results = scanGitWorkingTree(repoRoot);
    if (results.length > 0) {
      console.error("No-code-comments guardrail failed:");
      for (const item of results) {
        console.error(`  - ${formatViolationSummary(item.filePath, item.violations)}`);
      }
      process.exit(1);
    }
    console.log("No-code-comments guardrail passed (0 added comments in working tree).");
    process.exit(0);
  }

  const baseArg = parseBaseRefArg(args);
  if (baseArg.present) {
    if (!baseArg.valid) {
      console.error(
        "Usage: node no-comments-guard.mjs [--diff | --base <git-ref> | --files <paths...>]",
      );
      process.exit(2);
    }
    try {
      const results = scanGitRefDiff(repoRoot, baseArg.baseRef);
      if (results.length > 0) {
        console.error(`No-code-comments guardrail failed (base: ${baseArg.baseRef}):`);
        for (const item of results) {
          console.error(`  - ${formatViolationSummary(item.filePath, item.violations)}`);
        }
        process.exit(1);
      }
      console.log(
        `No-code-comments guardrail passed (0 added comments since ${baseArg.baseRef}).`,
      );
      process.exit(0);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`No-code-comments guardrail error: ${message}`);
      process.exit(2);
    }
  }

  if (args[0] === "--files") {
    const files = args.slice(1);
    let failed = false;
    for (const file of files) {
      const absPath = path.resolve(repoRoot, file);
      if (!isCodebaseFile(absPath) || !fs.existsSync(absPath)) {
        continue;
      }
      const text = fs.readFileSync(absPath, "utf8");
      const violations = extractComments(absPath, text);
      if (violations.length > 0) {
        failed = true;
        console.error(`  - ${formatViolationSummary(file, violations)}`);
      }
    }
    process.exit(failed ? 1 : 0);
  }

  console.error(
    "Usage: node no-comments-guard.mjs [--diff | --base <git-ref> | --files <paths...>]",
  );
  process.exit(2);
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(new URL(import.meta.url).pathname);

if (isDirectExecution) {
  runCli();
}
