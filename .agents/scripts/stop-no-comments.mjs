import {
  formatViolationSummary,
  scanGitWorkingTree,
} from "./no-comments-guard.mjs";

function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.on("data", (chunk) => chunks.push(chunk));
    process.stdin.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    process.stdin.on("error", reject);
  });
}

async function main() {
  const raw = await readStdin();
  if (!raw.trim()) {
    process.stdout.write(JSON.stringify({}));
    return;
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    process.stdout.write(JSON.stringify({}));
    return;
  }

  if (
    payload.continuationActive ||
    (payload.terminationReason && payload.terminationReason !== "NO_TOOL_CALL")
  ) {
    process.stdout.write(JSON.stringify({}));
    return;
  }

  const repoRoot =
    (Array.isArray(payload.workspacePaths) && payload.workspacePaths[0]) ||
    payload.cwd ||
    process.cwd();

  const results = scanGitWorkingTree(repoRoot);
  if (results.length === 0) {
    process.stdout.write(JSON.stringify({}));
    return;
  }

  const details = results
    .map((r) => formatViolationSummary(r.filePath, r.violations))
    .join(" | ");

  process.stdout.write(
    JSON.stringify({
      decision: "continue",
      reason: `No-code-comments guardrail detected newly added comments in the working tree: ${details}. Remove all newly added comments from codebase files before finishing.`,
    }),
  );
}

main().catch(() => {
  process.stdout.write(JSON.stringify({}));
});
