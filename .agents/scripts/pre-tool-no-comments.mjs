import path from "node:path";
import {
  evaluateToolCall,
  formatViolationSummary,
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
    process.stdout.write(JSON.stringify({ decision: "allow" }));
    return;
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    process.stdout.write(JSON.stringify({ decision: "allow" }));
    return;
  }

  const workspaceDir =
    payload.cwd ||
    (Array.isArray(payload.workspacePaths) && payload.workspacePaths[0]) ||
    process.cwd();

  const result = evaluateToolCall(payload.toolCall, workspaceDir);
  if (result.allowed) {
    process.stdout.write(JSON.stringify({ decision: "allow" }));
    return;
  }

  const displayPath = result.filePath
    ? path.relative(workspaceDir, result.filePath) || result.filePath
    : "target file";

  const summary = formatViolationSummary(displayPath, result.violations);
  process.stdout.write(
    JSON.stringify({
      decision: "deny",
      reason: `Blocked by no-code-comments guardrail: ${summary}. Remove all comments from codebase files and express intent through clear naming and structure.`,
    }),
  );
}

main().catch(() => {
  process.stdout.write(JSON.stringify({ decision: "allow" }));
});
