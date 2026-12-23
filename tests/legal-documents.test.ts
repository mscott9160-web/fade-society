import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { buildLegalModule, OUTPUT, parseLegal } from "../scripts/legal-documents.mjs";

describe("privacy policy and terms in the app", () => {
  it("match docs/legal exactly (run node scripts/legal-documents.mjs after editing them)", async () => {
    const current = readFileSync(OUTPUT, "utf8").replace(/\r\n/g, "\n");
    expect(current).toBe(await buildLegalModule());
  });

  it("reads headings, wrapped paragraphs, nested lists and tables", () => {
    expect(
      parseLegal(
        "# Title\n\n> Draft notice\n\nOne line\nwrapped.\n\n- Item\n  that wraps\n  - Inner\n\n| A | B |\n| - | - |\n| 1 | 2 |\n",
      ),
    ).toEqual([
      { kind: "h1", text: "Title" },
      { kind: "p", text: "One line wrapped." },
      { kind: "item", depth: 0, text: "Item that wraps" },
      { kind: "item", depth: 1, text: "Inner" },
      { kind: "row", cells: ["A", "B"], header: true },
      { kind: "row", cells: ["1", "2"], header: false },
    ]);
  });
});
