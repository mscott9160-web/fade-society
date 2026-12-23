export type LegalBlock =
  | { kind: "h1" | "h2" | "h3" | "p"; text: string }
  | { kind: "item"; depth: number; text: string }
  | { kind: "row"; cells: string[]; header: boolean };
