import { marked } from "marked";
import { describe, expect, it } from "vitest";
import { insertBlock, moveBlock, splitMarkdownBlocks } from "./markdown";

const lex = (s: string) => marked.lexer(s) as never;
const md = "# Cím\n\nElső bekezdés.\n\n![Kép](https://x/a.jpg)\n\n- egy\n- kettő\n\nUtolsó.";

describe("splitMarkdownBlocks", () => {
  it("a blokkok pozíciói a forrásra mutatnak", () => {
    const blocks = splitMarkdownBlocks(md, lex);
    expect(blocks.map((b) => md.slice(b.start, b.end))).toEqual([
      "# Cím",
      "Első bekezdés.",
      "![Kép](https://x/a.jpg)",
      "- egy\n- kettő",
      "Utolsó.",
    ]);
    expect(blocks.map((b) => b.image)).toEqual([false, false, true, false, false]);
  });
});

describe("kép behúzása / áthelyezése", () => {
  const blocks = splitMarkdownBlocks(md, lex);
  it("beszúrás két blokk közé", () => {
    const out = insertBlock(md, blocks[1].start, "![Új](u)").text;
    expect(out).toBe(
      "# Cím\n\n![Új](u)\n\nElső bekezdés.\n\n![Kép](https://x/a.jpg)\n\n- egy\n- kettő\n\nUtolsó."
    );
  });
  it("beszúrás a végére", () => {
    expect(insertBlock(md, blocks[4].end, "![Új](u)").text.endsWith("Utolsó.\n\n![Új](u)")).toBe(
      true
    );
  });
  it("kép előrébb mozgatása", () => {
    const img = blocks[2];
    expect(moveBlock(md, img.start, img.end, blocks[0].end).text).toBe(
      "# Cím\n\n![Kép](https://x/a.jpg)\n\nElső bekezdés.\n\n- egy\n- kettő\n\nUtolsó."
    );
  });
  it("kép hátrébb, a végére mozgatása", () => {
    const img = blocks[2];
    expect(moveBlock(md, img.start, img.end, blocks[4].end).text).toBe(
      "# Cím\n\nElső bekezdés.\n\n- egy\n- kettő\n\nUtolsó.\n\n![Kép](https://x/a.jpg)"
    );
  });
  it("utolsó blokk a legelejére", () => {
    const last = blocks[4];
    expect(moveBlock(md, last.start, last.end, 0).text.startsWith("Utolsó.\n\n# Cím")).toBe(true);
    expect(moveBlock(md, last.start, last.end, 0).text.endsWith("- kettő")).toBe(true);
  });
  it("saját helyére ejtve nem változik", () => {
    const img = blocks[2];
    expect(moveBlock(md, img.start, img.end, img.start).text).toBe(md);
  });
});
