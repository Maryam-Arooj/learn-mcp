import { describe, expect, it } from "vitest";
import { callTool } from "./mcp";

describe("notes toolset", () => {
  it("creates, reads, lists and deletes a note", async () => {
    const created = await callTool("create_note", { title: "Restock", body: "Order 20 boxes of tea" });
    expect(created.isError).toBeFalsy();
    const id = created.structuredContent.id as string;

    const read = await callTool("get_note", { id });
    expect(read.structuredContent).toMatchObject({ id, title: "Restock", body: "Order 20 boxes of tea" });

    const list = await callTool("list_notes", {});
    expect(list.structuredContent.notes.map((n: { id: string }) => n.id)).toContain(id);

    const deleted = await callTool("delete_note", { id });
    expect(deleted.structuredContent).toEqual({ id, deleted: true });

    const gone = await callTool("get_note", { id });
    expect(gone.isError).toBe(true);
  });

  it("returns a recoverable error for a note that does not exist", async () => {
    const result = await callTool("get_note", { id: crypto.randomUUID() });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("list_notes");
  });

  it("rejects invalid input instead of saving it", async () => {
    const result = await callTool("create_note", { title: "", body: "x" });
    expect(result.isError).toBe(true);
  });

  it("pages through notes with a cursor", async () => {
    for (let i = 0; i < 3; i++) await callTool("create_note", { title: `Page ${i}`, body: "text" });
    const first = await callTool("list_notes", { limit: 2 });
    expect(first.structuredContent.notes).toHaveLength(2);
    expect(first.structuredContent.nextCursor).toBeTruthy();
    const second = await callTool("list_notes", { limit: 2, cursor: first.structuredContent.nextCursor });
    expect(second.structuredContent.notes.length).toBeGreaterThan(0);
  });

  it("keeps 20 concurrent writers' notes separate", async () => {
    const titles = Array.from({ length: 20 }, (_, i) => `Writer ${i}`);
    const created = await Promise.all(titles.map((t) => callTool("create_note", { title: t, body: `by ${t}` })));
    const read = await Promise.all(created.map((c) => callTool("get_note", { id: c.structuredContent.id })));
    read.forEach((r, i) => expect(r.structuredContent).toMatchObject({ title: titles[i], body: `by ${titles[i]}` }));
  });
});
