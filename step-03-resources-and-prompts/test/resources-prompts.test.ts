import { describe, expect, it } from "vitest";
import { callTool, rpc } from "./mcp";

describe("notes as resources", () => {
  it("lists a new note as a note:// resource and reads its text", async () => {
    const created = await callTool("create_note", { title: "Shelf B", body: "Count the green tea" });
    const id = created.structuredContent.id as string;
    const uri = `note://${id}`;

    const list = await rpc("resources/list");
    const listed = list.result.resources.find((r: { uri: string }) => r.uri === uri);
    expect(listed).toMatchObject({ uri, name: "Shelf B", mimeType: "text/plain" });

    const read = await rpc("resources/read", { uri });
    expect(read.result.contents[0]).toMatchObject({ uri, text: "Shelf B\n\nCount the green tea" });
  });

  it("publishes the note://{id} resource template", async () => {
    const templates = await rpc("resources/templates/list");
    expect(templates.result.resourceTemplates.map((t: { uriTemplate: string }) => t.uriTemplate)).toContain("note://{id}");
  });

  it("returns resource-not-found for a note that does not exist", async () => {
    const read = await rpc("resources/read", { uri: `note://${crypto.randomUUID()}` });
    expect(read.error).toBeDefined();
    expect(read.result).toBeUndefined();
  });

  it("drops a deleted note from the resource list", async () => {
    const created = await callTool("create_note", { title: "Temporary", body: "Delete me" });
    const id = created.structuredContent.id as string;
    await callTool("delete_note", { id });
    const list = await rpc("resources/list");
    expect(list.result.resources.map((r: { uri: string }) => r.uri)).not.toContain(`note://${id}`);
  });
});

describe("summarize_notes prompt", () => {
  it("is listed with an optional tag argument", async () => {
    const prompts = await rpc("prompts/list");
    const prompt = prompts.result.prompts.find((p: { name: string }) => p.name === "summarize_notes");
    expect(prompt).toBeDefined();
    expect(prompt.arguments).toEqual([expect.objectContaining({ name: "tag", required: false })]);
  });

  it("builds messages with the notes attached as resources", async () => {
    await callTool("create_note", { title: "Restock coffee", body: "Order 10 bags of coffee by Friday" });
    await callTool("create_note", { title: "Holiday hours", body: "Close at 4 pm on the 24th" });

    const all = await rpc("prompts/get", { name: "summarize_notes", arguments: {} });
    const texts = JSON.stringify(all.result.messages);
    expect(all.result.messages[0].content.text).toContain("Summarize my recent notes");
    expect(texts).toContain("Restock coffee");
    expect(texts).toContain("Holiday hours");

    const tagged = await rpc("prompts/get", { name: "summarize_notes", arguments: { tag: "coffee" } });
    const taggedText = JSON.stringify(tagged.result.messages);
    expect(taggedText).toContain("Restock coffee");
    expect(taggedText).not.toContain("Holiday hours");
    expect(tagged.result.messages[1].content).toMatchObject({ type: "resource" });
  });
});
