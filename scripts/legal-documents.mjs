// Turns docs/legal/*.md into src/legal/documents.ts, so the app shows exactly the reviewed text.
// Run after editing either document: node scripts/legal-documents.mjs
// tests/legal-documents.test.ts fails if the two drift apart.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import prettier from "prettier";

const root = fileURLToPath(new URL("..", import.meta.url));
const SOURCES = {
  privacy: "docs/legal/privacy-policy.md",
  terms: "docs/legal/terms-of-service.md",
};
export const OUTPUT = "src/legal/documents.ts";

/** Markdown (the subset the documents use) to a list of blocks. */
export function parseLegal(markdown) {
  const blocks = [];
  let paragraph = null;
  const flush = () => {
    if (paragraph) blocks.push(paragraph);
    paragraph = null;
  };
  for (const raw of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flush();
      continue;
    }
    // The draft notice at the top is shown by the app as a banner instead.
    if (line.startsWith(">")) continue;
    const heading = /^(#{1,3}) (.*)$/.exec(line);
    if (heading) {
      flush();
      blocks.push({ kind: `h${heading[1].length}`, text: heading[2] });
      continue;
    }
    if (line.startsWith("|")) {
      flush();
      const cells = line
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim());
      if (cells.every((cell) => /^-+$/.test(cell))) continue;
      const header = blocks.at(-1)?.kind !== "row";
      blocks.push({ kind: "row", cells, header });
      continue;
    }
    const item = /^(\s*)- (.*)$/.exec(line);
    if (item) {
      flush();
      paragraph = { kind: "item", depth: Math.floor(item[1].length / 2), text: item[2] };
      continue;
    }
    if (paragraph) paragraph.text += ` ${line.trim()}`;
    else paragraph = { kind: "p", text: line.trim() };
  }
  flush();
  // A table's first row is its header; later rows aren't.
  return blocks.map((block, n) =>
    block.kind === "row" ? { ...block, header: blocks[n - 1]?.kind !== "row" } : block,
  );
}

export async function buildLegalModule() {
  const documents = Object.fromEntries(
    Object.entries(SOURCES).map(([name, path]) => [
      name,
      parseLegal(readFileSync(new URL(path, `file:///${root.replace(/\\/g, "/")}/`), "utf8")),
    ]),
  );
  const source = `// Generated from docs/legal by scripts/legal-documents.mjs. Don't edit by hand.
import type { LegalBlock } from "./types";

export const legalDocuments: Record<"privacy" | "terms", LegalBlock[]> = ${JSON.stringify(documents)};
`;
  const config = (await prettier.resolveConfig(`${root}/${OUTPUT}`)) ?? {};
  return prettier.format(source, { ...config, parser: "typescript", endOfLine: "lf" });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(`${root}/${OUTPUT}`, await buildLegalModule());
  console.log(`Wrote ${OUTPUT}`);
}
