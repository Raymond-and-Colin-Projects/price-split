import fs from "node:fs";
import path from "node:path";
import React from "react";
import { jsx } from "react/jsx-runtime";
import { renderToString } from "react-dom/server";
import { compile } from "tailwindcss";
import { afterEach, describe, expect, it, vi } from "vitest";

const pushMock = vi.fn();
const pathnameMock = vi.fn(() => "/");
let capturedRouterNavigate:
  | ((href: string, routerOptions?: { scroll?: boolean }) => void)
  | undefined;

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
  }),
  usePathname: () => pathnameMock(),
}));

vi.mock("../app/globals.css", () => ({}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  }) => React.createElement("a", { href, ...rest }, children),
}));

vi.mock("@/components/toast-provider", async () => {
  return await import("../components/toast-provider");
});

vi.mock("@/components/providers", async () => {
  return await import("../components/providers");
});

vi.mock("@/components/bottom-nav", async () => {
  return await import("../components/bottom-nav");
});

vi.mock("@heroui/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@heroui/react")>();
  const SpyRouterProvider: typeof actual.RouterProvider = (props) => {
    capturedRouterNavigate = props.navigate as typeof capturedRouterNavigate;
    return React.createElement(actual.RouterProvider, props);
  };
  return {
    ...actual,
    RouterProvider: SpyRouterProvider,
  };
});

import { Button, Card, Chip, Link as HeroUILink, toast as heroToast } from "@heroui/react";
import { ToastProvider, useToast } from "../components/toast-provider";
import { Providers } from "../components/providers";
import RootLayout, { metadata, viewport } from "../app/layout";

const REPO_ROOT = process.cwd();
const GLOBALS_CSS_PATH = path.join(REPO_ROOT, "app/globals.css");
const THEME_CSS_PATH = path.join(REPO_ROOT, "app/themes/price-split.css");
const LAYOUT_TSX_PATH = path.join(REPO_ROOT, "app/layout.tsx");
const PROVIDERS_TSX_PATH = path.join(REPO_ROOT, "components/providers.tsx");
const TOAST_PROVIDER_TSX_PATH = path.join(
  REPO_ROOT,
  "components/toast-provider.tsx",
);
const PACKAGE_JSON_PATH = path.join(REPO_ROOT, "package.json");

function extractCssCustomProperties(block: string): {
  vars: Record<string, string>;
  duplicates: string[];
} {
  const vars: Record<string, string> = {};
  const duplicates: string[] = [];
  for (const match of block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    const name = match[1];
    const value = match[2].trim();
    if (name in vars) {
      duplicates.push(name);
    }
    vars[name] = value;
  }
  return { vars, duplicates };
}

function relativeLuminance(hex: string): number {
  const normalized = hex.replace("#", "");
  const r = Number.parseInt(normalized.slice(0, 2), 16) / 255;
  const g = Number.parseInt(normalized.slice(2, 4), 16) / 255;
  const b = Number.parseInt(normalized.slice(4, 6), 16) / 255;
  const linearize = (channel: number) =>
    channel <= 0.03928
      ? channel / 12.92
      : Math.pow((channel + 0.055) / 1.055, 2.4);
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
}

function findPackageDirectory(pkgName: string, startDir: string): string {
  let currentDir = startDir;
  while (true) {
    const candidate = path.join(currentDir, "node_modules", pkgName);
    if (fs.existsSync(path.join(candidate, "package.json"))) {
      return candidate;
    }
    const parent = path.dirname(currentDir);
    if (parent === currentDir) {
      break;
    }
    currentDir = parent;
  }
  throw new Error(`Unable to resolve package ${pkgName} from ${startDir}`);
}

async function compileGlobalsCss(candidates: string[]): Promise<string> {
  const source = fs.readFileSync(GLOBALS_CSS_PATH, "utf8");
  const compiler = await compile(source, {
    base: path.dirname(GLOBALS_CSS_PATH),
    loadStylesheet: async (id, base) => {
      let resolved: string;
      if (id.startsWith(".")) {
        resolved = path.resolve(base, id);
      } else {
        const parts = id.split("/");
        const pkgName = id.startsWith("@")
          ? parts.slice(0, 2).join("/")
          : parts[0];
        const subpath = id.startsWith("@")
          ? parts.slice(2).join("/")
          : parts.slice(1).join("/");
        const pkgDir = findPackageDirectory(pkgName, base);
        const pkgJson = JSON.parse(
          fs.readFileSync(path.join(pkgDir, "package.json"), "utf8"),
        ) as {
          style?: string;
          main?: string;
          exports?: Record<
            string,
            string | { style?: string; default?: string; import?: string }
          >;
        };
        if (!subpath) {
          const dotExport = pkgJson.exports?.["."];
          const entry =
            pkgJson.style ??
            (typeof dotExport === "string"
              ? dotExport
              : (dotExport?.style ?? dotExport?.default ?? dotExport?.import)) ??
            pkgJson.main ??
            "index.css";
          resolved = path.resolve(pkgDir, entry);
        } else {
          resolved = path.resolve(pkgDir, subpath);
        }
      }
      return {
        path: resolved,
        base: path.dirname(resolved),
        content: fs.readFileSync(resolved, "utf8"),
      };
    },
  });
  return compiler.build(candidates);
}

afterEach(() => {
  heroToast.clear();
  const queue = heroToast.getQueue() as { destroy?: () => void };
  queue.destroy?.();
  pushMock.mockReset();
  pathnameMock.mockReset();
  pathnameMock.mockReturnValue("/");
  capturedRouterNavigate = undefined;
});

describe("HeroUI v3 and next-themes dependencies and exports", () => {
  it("declares HeroUI v3 and next-themes in package.json without legacy v2 dependencies", () => {
    const pkg = JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, "utf8")) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };

    expect(pkg.dependencies["@heroui/react"]).toMatch(/^\^?3\./);
    expect(pkg.dependencies["@heroui/styles"]).toMatch(/^\^?3\./);
    expect(pkg.dependencies["next-themes"]).toBeDefined();
    expect(pkg.dependencies["@heroui/theme"]).toBeUndefined();
    expect(pkg.dependencies["framer-motion"]).toBeUndefined();
  });

  it("loads @heroui/react core v3 primitives and toast API cleanly", async () => {
    const heroui = await import("@heroui/react");

    expect(heroui.Button).toBeDefined();
    expect(heroui.Card).toBeDefined();
    expect(heroui.Chip).toBeDefined();
    expect(heroui.Sheet).toBeDefined();
    expect(heroui.Modal).toBeDefined();
    expect(heroui.AlertDialog).toBeDefined();
    expect(heroui.Tabs).toBeDefined();
    expect(heroui.InputOTP).toBeDefined();
    expect(heroui.NumberField).toBeDefined();
    expect(heroui.TextField).toBeDefined();
    expect(heroui.Input).toBeDefined();
    expect(heroui.Avatar).toBeDefined();
    expect(heroui.Skeleton).toBeDefined();
    expect(heroui.Spinner).toBeDefined();
    expect(heroui.Link).toBeDefined();
    expect(heroui.RouterProvider).toBeDefined();
    expect(heroui.ToastProvider).toBeDefined();
    expect(typeof heroui.toast).toBe("function");
    expect(typeof heroui.toast.success).toBe("function");
    expect(typeof heroui.toast.danger).toBe("function");
    expect(typeof heroui.toast.info).toBe("function");
    expect(typeof heroui.toast.warning).toBe("function");
    expect(typeof heroui.toast.promise).toBe("function");
    expect(typeof heroui.toast.update).toBe("function");
    expect(typeof heroui.toast.close).toBe("function");
    expect(typeof heroui.toast.clear).toBe("function");
    expect(typeof heroui.toast.getQueue).toBe("function");
  });

  it("loads @heroui/styles variant builders and stylesheet entry cleanly", async () => {
    const styles = await import("@heroui/styles");
    const stylesDir = findPackageDirectory("@heroui/styles", REPO_ROOT);

    expect(typeof styles.buttonVariants).toBe("function");
    expect(typeof styles.cardVariants).toBe("function");
    expect(typeof styles.chipVariants).toBe("function");
    expect(typeof styles.toastVariants).toBe("function");
    expect(fs.existsSync(path.join(stylesDir, "dist/index.css"))).toBe(true);
  });

  it("loads next-themes exports cleanly", async () => {
    const nextThemes = await import("next-themes");

    expect(typeof nextThemes.ThemeProvider).toBe("function");
    expect(typeof nextThemes.useTheme).toBe("function");
  });
});

describe("app/globals.css and app/themes/price-split.css invariants", () => {
  it("imports tailwindcss, @heroui/styles, and ./themes/price-split.css in cascade order", () => {
    const globalsCss = fs.readFileSync(GLOBALS_CSS_PATH, "utf8");
    const twIdx = globalsCss.indexOf('@import "tailwindcss";');
    const herouiIdx = globalsCss.indexOf('@import "@heroui/styles";');
    const themeIdx = globalsCss.indexOf('@import "./themes/price-split.css";');

    expect(twIdx).toBeGreaterThanOrEqual(0);
    expect(herouiIdx).toBeGreaterThan(twIdx);
    expect(themeIdx).toBeGreaterThan(herouiIdx);
  });

  it("defines @custom-variant dark using zero-specificity :where(...) without :is(...) inflation", () => {
    const globalsCss = fs.readFileSync(GLOBALS_CSS_PATH, "utf8");
    const variantStart = globalsCss.indexOf("@custom-variant dark");
    const herouiImportIdx = globalsCss.indexOf('@import "@heroui/styles";');
    const variantMatch = globalsCss.match(
      /@custom-variant dark\s*\{[\s\S]*?\n\}/,
    );

    expect(variantStart).toBeGreaterThan(herouiImportIdx);
    expect(variantMatch).not.toBeNull();

    const variantBlock = variantMatch?.[0] ?? "";
    expect(variantBlock).not.toContain(":is(");
    expect(variantBlock).toContain(
      '&:where(.dark, .dark *, [data-theme="dark"], [data-theme="dark"] *)',
    );
    expect(variantBlock).toContain("@media (prefers-color-scheme: dark)");
    expect(variantBlock).toContain(
      '&:where(:not(.light, .light *, [data-theme="light"], [data-theme="light"] *))',
    );
  });

  it("preserves legacy surface-subtle theme token, base body rules, and mobile helper utilities", () => {
    const globalsCss = fs.readFileSync(GLOBALS_CSS_PATH, "utf8");

    expect(globalsCss).toContain("--color-surface-subtle: var(--surface-subtle);");
    expect(globalsCss).toContain("--font-sans:");
    expect(globalsCss).toContain("--font-mono:");
    expect(globalsCss).toContain("@layer base");
    expect(globalsCss).toContain("background-color: var(--background);");
    expect(globalsCss).toContain("color: var(--foreground);");
    expect(globalsCss).toContain(".tabular-nums");
    expect(globalsCss).toContain(".pb-safe");
    expect(globalsCss).toContain(".pt-safe");
    expect(globalsCss).toContain(".no-scrollbar");
  });

  it("defines complete light, dark, and prefers-color-scheme fallback semantic tokens with exact parity", () => {
    const themeCss = fs.readFileSync(THEME_CSS_PATH, "utf8");

    expect(themeCss.trimStart().startsWith("@layer base {")).toBe(true);

    const lightMatch = themeCss.match(
      /:root,\s*\.light,\s*\[data-theme="light"\]\s*\{([\s\S]*?)\n {2}\}/,
    );
    const darkMatch = themeCss.match(
      /\.dark,\s*\[data-theme="dark"\]\s*\{([\s\S]*?)\n {2}\}/,
    );
    const mediaDarkMatch = themeCss.match(
      /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root:not\(\.light\):not\(\[data-theme="light"\]\)\s*\{([\s\S]*?)\n {4}\}\s*\n {2}\}/,
    );

    expect(lightMatch).not.toBeNull();
    expect(darkMatch).not.toBeNull();
    expect(mediaDarkMatch).not.toBeNull();

    const lightBlock = lightMatch?.[1] ?? "";
    const darkBlock = darkMatch?.[1] ?? "";
    const mediaDarkBlock = mediaDarkMatch?.[1] ?? "";

    expect(lightBlock).toContain("color-scheme: light;");
    expect(darkBlock).toContain("color-scheme: dark;");
    expect(mediaDarkBlock).toContain("color-scheme: dark;");

    const lightParsed = extractCssCustomProperties(lightBlock);
    const darkParsed = extractCssCustomProperties(darkBlock);
    const mediaDarkParsed = extractCssCustomProperties(mediaDarkBlock);

    expect(lightParsed.duplicates).toEqual([]);
    expect(darkParsed.duplicates).toEqual([]);
    expect(mediaDarkParsed.duplicates).toEqual([]);

    const requiredTokens = [
      "--accent",
      "--accent-foreground",
      "--danger",
      "--danger-foreground",
      "--warning",
      "--warning-foreground",
      "--success",
      "--success-foreground",
      "--surface",
      "--surface-foreground",
      "--surface-subtle",
      "--surface-secondary",
      "--background",
      "--foreground",
      "--border",
      "--muted",
      "--overlay",
      "--radius",
      "--field-radius",
    ];

    for (const token of requiredTokens) {
      expect(lightParsed.vars[token]).toBeDefined();
      expect(darkParsed.vars[token]).toBeDefined();
      expect(mediaDarkParsed.vars[token]).toBeDefined();
    }

    expect(Object.keys(lightParsed.vars).sort()).toEqual(
      Object.keys(darkParsed.vars).sort(),
    );
    expect(darkParsed.vars).toEqual(mediaDarkParsed.vars);

    expect(lightParsed.vars["--radius"]).toBe("0.5rem");
    expect(lightParsed.vars["--field-radius"]).toBe("0.75rem");
    expect(darkParsed.vars["--radius"]).toBe("0.5rem");
    expect(darkParsed.vars["--field-radius"]).toBe("0.75rem");

    for (const tokenSet of [lightParsed.vars, darkParsed.vars]) {
      for (const value of Object.values(tokenSet)) {
        for (const ref of value.matchAll(/var\((--[a-z0-9-]+)\)/g)) {
          expect(tokenSet[ref[1]]).toBeDefined();
        }
      }
    }
  });

  it("meets WCAG AA contrast ratio (>= 4.5:1) across light and dark foreground/background pairs", () => {
    const themeCss = fs.readFileSync(THEME_CSS_PATH, "utf8");
    const lightBlock =
      themeCss.match(
        /:root,\s*\.light,\s*\[data-theme="light"\]\s*\{([\s\S]*?)\n {2}\}/,
      )?.[1] ?? "";
    const darkBlock =
      themeCss.match(
        /\.dark,\s*\[data-theme="dark"\]\s*\{([\s\S]*?)\n {2}\}/,
      )?.[1] ?? "";

    const lightVars = extractCssCustomProperties(lightBlock).vars;
    const darkVars = extractCssCustomProperties(darkBlock).vars;

    const pairs: Array<[string, string]> = [
      ["--foreground", "--background"],
      ["--surface-foreground", "--surface"],
      ["--surface-secondary-foreground", "--surface-secondary"],
      ["--overlay-foreground", "--overlay"],
      ["--accent-foreground", "--accent"],
      ["--success-foreground", "--success"],
      ["--warning-foreground", "--warning"],
      ["--danger-foreground", "--danger"],
      ["--muted", "--surface"],
      ["--muted", "--background"],
    ];

    for (const [fg, bg] of pairs) {
      expect(contrastRatio(lightVars[fg], lightVars[bg])).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrastRatio(darkVars[fg], darkVars[bg])).toBeGreaterThanOrEqual(
        4.5,
      );
    }

    const lightSoftPairs: Array<[string, string]> = [
      ["--accent-soft-foreground", "--accent-soft"],
      ["--success-soft-foreground", "--success-soft"],
      ["--danger-soft-foreground", "--danger-soft"],
      ["--warning-soft-foreground", "--warning-soft"],
    ];

    for (const [fg, bg] of lightSoftPairs) {
      expect(contrastRatio(lightVars[fg], lightVars[bg])).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });
});

describe("Tailwind v4 CSS compilation of app/globals.css", () => {
  it("compiles HeroUI styles, custom tokens, and zero-specificity dark variants without :is() leaks", async () => {
    const compiled = await compileGlobalsCss([
      "bg-zinc-950",
      "dark:border-zinc-700",
      "dark:bg-emerald-500",
      "hover:border-emerald-500",
      "hover:bg-rose-50",
      "dark:hover:bg-rose-950",
      "bg-background",
      "bg-surface",
      "bg-surface-subtle",
      "border-border",
      "text-foreground",
      "text-muted",
      "rounded-xl",
      "rounded-2xl",
      "top-[max(1rem,env(safe-area-inset-top))]",
      "sm:max-w-[26rem]",
    ]);

    const darkSelectors = compiled
      .split("\n")
      .filter((line) => line.includes("dark\\:"));

    expect(darkSelectors.length).toBeGreaterThanOrEqual(6);
    for (const selector of darkSelectors) {
      expect(selector).not.toContain(":is(");
      expect(selector).toContain(":where(");
    }

    expect(compiled).toContain("@layer theme, base, components, utilities;");
    expect(compiled).toContain(
      '.dark\\:border-zinc-700:where(.dark, .dark *, [data-theme="dark"], [data-theme="dark"] *)',
    );
    expect(compiled).toContain(
      '.dark\\:border-zinc-700:where(:not(.light, .light *, [data-theme="light"], [data-theme="light"] *))',
    );
    expect(compiled.indexOf(".bg-zinc-950")).toBeLessThan(
      compiled.indexOf(".dark\\:bg-emerald-500:where("),
    );
    expect(compiled.indexOf(".hover\\:bg-rose-50:hover")).toBeLessThan(
      compiled.indexOf(".dark\\:hover\\:bg-rose-950:where("),
    );
    expect(compiled).toContain(".toast-region");
    expect(compiled).toContain("--accent: #047857");
    expect(compiled).toContain("--accent: #10b981");
    expect(compiled).toContain(".bg-background");
    expect(compiled).toContain("var(--background)");
    expect(compiled).toContain(".bg-surface-subtle");
    expect(compiled).toContain("var(--surface-subtle)");
    expect(compiled).toContain("top: max(1rem, env(safe-area-inset-top))");
    expect(compiled).toContain("max-width: 26rem");
  });

  it("verifies built .next CSS bundle when present has zero dark :is() leaks", () => {
    const chunksDir = path.join(REPO_ROOT, ".next/static/chunks");
    if (!fs.existsSync(chunksDir)) {
      return;
    }

    const cssFiles = fs
      .readdirSync(chunksDir)
      .filter((file) => file.endsWith(".css"));
    expect(cssFiles.length).toBeGreaterThan(0);

    const bundleCss = cssFiles
      .map((file) => fs.readFileSync(path.join(chunksDir, file), "utf8"))
      .join("\n");

    const darkUtilityRules = bundleCss.match(/[^}{]*dark\\:[^{]+\{/g) ?? [];
    expect(darkUtilityRules.length).toBeGreaterThan(0);
    for (const rule of darkUtilityRules) {
      expect(rule).not.toContain(":is(");
      expect(rule).toContain(":where(");
    }

    expect(bundleCss).toContain("--accent:#047857");
    expect(bundleCss).toContain("--accent:#10b981");
    expect(bundleCss).toContain("--surface-subtle:#f1f5f9");
    expect(bundleCss).toContain("--surface-subtle:#1c1c21");
    expect(bundleCss).toContain(".toast-region");
  });
});

describe("components/toast-provider.tsx contract and failure modes", () => {
  it("renders cleanly during SSR and maps success, error, info, and omitted kinds to distinct HeroUI variants", () => {
    let capturedToast:
      | ((message: string, kind?: "success" | "error" | "info") => void)
      | undefined;

    function ToastConsumer() {
      const { toast } = useToast();
      capturedToast = toast;
      return React.createElement("span", null, "ready");
    }

    const html = renderToString(
      React.createElement(
        ToastProvider,
        null,
        React.createElement(ToastConsumer),
      ),
    );

    expect(html).toContain("ready");
    expect(typeof capturedToast).toBe("function");

    capturedToast?.("Split saved", "success");
    capturedToast?.("Network failed", "error");
    capturedToast?.("Invite copied", "info");
    capturedToast?.("Default notification");

    const queue = heroToast.getQueue() as {
      visibleToasts: Array<{
        timeout?: number;
        content: { title?: string; variant?: string };
      }>;
    };

    const byTitle = new Map(
      queue.visibleToasts.map((entry) => [entry.content.title, entry]),
    );

    const successToast = byTitle.get("Split saved");
    const errorToast = byTitle.get("Network failed");
    const infoToast = byTitle.get("Invite copied");
    const defaultToast = byTitle.get("Default notification");

    expect(successToast?.content.variant).toBe("success");
    expect(successToast?.timeout).toBe(3200);

    expect(errorToast?.content.variant).toBe("danger");
    expect(errorToast?.timeout).toBe(4000);

    expect(infoToast?.content.variant).toBe("default");
    expect(infoToast?.timeout).toBe(3200);

    expect(defaultToast?.content.variant).toBe("default");
    expect(defaultToast?.timeout).toBe(3200);

    const distinctVariants = new Set([
      successToast?.content.variant,
      errorToast?.content.variant,
      infoToast?.content.variant,
    ]);
    expect(distinctVariants.size).toBe(3);
  });

  it("handles empty strings, unicode currency strings, and rapid bursts without throwing in SSR/Node", () => {
    let capturedToast:
      | ((message: string, kind?: "success" | "error" | "info") => void)
      | undefined;

    function ToastConsumer() {
      const { toast } = useToast();
      capturedToast = toast;
      return null;
    }

    renderToString(
      React.createElement(
        ToastProvider,
        null,
        React.createElement(ToastConsumer),
      ),
    );

    expect(() => {
      capturedToast?.("", "info");
      capturedToast?.("Settled €42.50 with Café 🎉", "success");
      capturedToast?.("Unknown runtime kind", "unexpected" as never);
      capturedToast?.("Burst 1", "info");
      capturedToast?.("Burst 2", "error");
      capturedToast?.("Burst 3", "success");
    }).not.toThrow();

    const queue = heroToast.getQueue() as {
      visibleToasts: Array<{
        timeout?: number;
        content: { title?: string; variant?: string };
      }>;
    };
    expect(queue.visibleToasts.length).toBeGreaterThanOrEqual(6);
    const fallbackToast = queue.visibleToasts.find(
      (entry) => entry.content.title === "Unknown runtime kind",
    );
    expect(fallbackToast?.content.variant).toBe("default");
    expect(fallbackToast?.timeout).toBe(3200);
  });

  it("throws a clear error when useToast is called outside ToastProvider", () => {
    function OrphanConsumer() {
      useToast();
      return null;
    }

    expect(() =>
      renderToString(React.createElement(OrphanConsumer)),
    ).toThrowError("useToast must be used within ToastProvider");
  });

  it("configures HeroUI ToastProvider with mobile safe-area top placement and bounded width", () => {
    const source = fs.readFileSync(TOAST_PROVIDER_TSX_PATH, "utf8");

    expect(source).toContain('placement="top"');
    expect(source).toContain("width={416}");
    expect(source).toContain("maxVisibleToasts={3}");
    expect(source).toContain("top-[max(1rem,env(safe-area-inset-top))]");
    expect(source).toContain("sm:max-w-[26rem]");
  });
});

describe("components/providers.tsx and app/layout.tsx wiring", () => {
  it("renders Providers in SSR with ThemeProvider script, RouterProvider forwarding, and ToastProvider context", () => {
    let hasToastContext = false;

    function AppChild() {
      const { toast } = useToast();
      hasToastContext = typeof toast === "function";
      return React.createElement("main", null, "price-split-shell");
    }

    const html = renderToString(
      React.createElement(Providers, null, React.createElement(AppChild)),
    );

    expect(html).toContain("price-split-shell");
    expect(html).toContain("<script>");
    expect(html).toContain('["class","data-theme"]');
    expect(html).toContain('"system"');
    expect(hasToastContext).toBe(true);
    expect(typeof capturedRouterNavigate).toBe("function");

    capturedRouterNavigate?.("/sessions");
    expect(pushMock).toHaveBeenCalledWith("/sessions", undefined);

    capturedRouterNavigate?.("/s/ABC123", { scroll: false });
    expect(pushMock).toHaveBeenCalledWith("/s/ABC123", { scroll: false });
  });

  it("renders HeroUI v3 interactive primitives cleanly inside Providers during SSR", () => {
    const html = renderToString(
      React.createElement(
        Providers,
        null,
        React.createElement(
          Card,
          null,
          React.createElement(
            Card.Header,
            null,
            React.createElement(Card.Title, null, "Dinner Split"),
          ),
          React.createElement(
            Card.Content,
            null,
            jsx(Chip, { color: "success", children: "Settled" }),
            React.createElement(Button, { variant: "primary" }, "Pay Now"),
            React.createElement(HeroUILink, { href: "/sessions" }, "View all"),
          ),
        ),
      ),
    );

    expect(html).toContain("Dinner Split");
    expect(html).toContain("Settled");
    expect(html).toContain("Pay Now");
    expect(html).toContain('href="/sessions"');
  });

  it("keeps THEME_ATTRIBUTES module-scoped and configures next-themes and RouterConfig properly", () => {
    const providersSource = fs.readFileSync(PROVIDERS_TSX_PATH, "utf8");

    expect(providersSource).toContain('"use client"');
    expect(providersSource).toContain(
      'const THEME_ATTRIBUTES: Attribute[] = ["class", "data-theme"];',
    );
    expect(providersSource).toContain('declare module "@react-types/shared"');
    expect(providersSource).toContain("attribute={THEME_ATTRIBUTES}");
    expect(providersSource).toContain('defaultTheme="system"');
    expect(providersSource).toContain("enableSystem");
    expect(providersSource).toContain("disableTransitionOnChange");
  });

  it("wires app/layout.tsx with suppressHydrationWarning, Providers, semantic borders, and BottomNav", () => {
    const layoutSource = fs.readFileSync(LAYOUT_TSX_PATH, "utf8");

    expect(layoutSource).toContain('import { BottomNav } from "@/components/bottom-nav"');
    expect(layoutSource).toContain('import { Providers } from "@/components/providers"');
    expect(layoutSource).toContain('import "./globals.css"');
    expect(layoutSource).toContain("suppressHydrationWarning");
    expect(layoutSource).toContain('className="min-h-dvh bg-background text-foreground"');
    expect(layoutSource).toContain("<Providers>");
    expect(layoutSource).toContain("</Providers>");
    expect(layoutSource).toContain("sm:border-border/70");
    expect(layoutSource).toContain("<Suspense fallback={null}>");
    expect(layoutSource).toContain("<BottomNav />");

    expect(metadata.title).toContain("Price Split");
    expect(viewport.viewportFit).toBe("cover");
    expect(viewport.themeColor).toEqual([
      { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
      { media: "(prefers-color-scheme: dark)", color: "#09090b" },
    ]);

    const html = renderToString(
      RootLayout({
        params: Promise.resolve({}),
        children: React.createElement("section", null, "root-page-content"),
      }),
    );

    expect(html).toContain('<html lang="en" class="h-full antialiased">');
    expect(html).toContain('class="min-h-dvh bg-background text-foreground"');
    expect(html).toContain("sm:border-border/70");
    expect(html).toContain("root-page-content");
    expect(html).toContain('aria-label="Primary navigation"');
    expect(html).toContain('["class","data-theme"]');
  });
});
