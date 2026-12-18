import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const tokens = readFileSync(resolve(__dirname, "../styles/tokens.css"), "utf8");
const css = readFileSync(resolve(__dirname, "../index.css"), "utf8");

const levels = ["thin", "base", "thick"] as const;
const darkOverridden = ["bg", "border", "hi"] as const;

/** Slice of tokens.css starting at `marker` up to its closing "\n}" at column 0. */
function block(marker: string): string {
  const start = tokens.indexOf(marker);
  expect(start).toBeGreaterThan(-1);
  return tokens.slice(start, tokens.indexOf("\n}", start));
}

describe("glass tokens", () => {
  it("defines every token in :root (light)", () => {
    const root = block(":root {");
    for (const l of levels)
      for (const k of ["bg", "border", "hi", "blur", "sat"])
        expect(root).toContain(`--glass-${l}-${k}:`);
  });

  it("overrides bg/border/hi in .dark and in the OS dark media query", () => {
    const dark = block("\n.dark {");
    const media = block("@media (prefers-color-scheme: dark) {");
    for (const l of levels)
      for (const k of darkOverridden) {
        expect(dark).toContain(`--glass-${l}-${k}:`);
        expect(media).toContain(`--glass-${l}-${k}:`);
      }
  });

  it("caps thick blur to 20px under 768px", () => {
    expect(tokens).toMatch(/max-width:\s*767px\)\s*{\s*:root\s*{\s*--glass-thick-blur:\s*20px/);
  });
});

describe("glass utilities", () => {
  it("glass-thin/glass/glass-thick are opaque paper now (owner rejected glass pills): no blur, token fill", () => {
    for (const cls of [".glass-thin", ".glass", ".glass-thick"]) {
      const body = css.match(new RegExp(`\\n\\s*${cls.replace(".", "\\.")}\\s*{([^}]*)}`))![1];
      expect(body).not.toContain("backdrop-filter");
      expect(body).toContain("background: hsl(var(--popover))");
    }
    expect(css).toMatch(/\.glass-sheen\s*{[^}]*glass-base-hi/);
    expect(css).not.toMatch(/\.glass-sheen\s*{[^}]*backdrop-filter/);
  });

  it("has fallbacks and the ambient layer", () => {
    expect(css).toContain("@supports not ((backdrop-filter: none)");
    expect(css).toContain("prefers-reduced-transparency: reduce");
    expect(css).toContain('html[data-glass="off"]');
    expect(css).toMatch(/\.app-ambient\s*{[^}]*pointer-events:\s*none/);
  });
});
