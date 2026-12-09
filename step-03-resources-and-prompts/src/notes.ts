// Storage for notes in Workers KV. No note is ever kept in the Worker's memory.
//
// Key:      note:<id>                      value: the full note as JSON
// Metadata: { title, createdAt }           lets list_notes show titles without reading every note

export type Note = { id: string; title: string; body: string; createdAt: string };
export type NoteSummary = Omit<Note, "body">;
type Meta = { title: string; createdAt: string };

const PREFIX = "note:";

export async function createNote(kv: KVNamespace, title: string, body: string): Promise<Note> {
  const note: Note = { id: crypto.randomUUID(), title, body, createdAt: new Date().toISOString() };
  const meta: Meta = { title: note.title, createdAt: note.createdAt };
  await kv.put(PREFIX + note.id, JSON.stringify(note), { metadata: meta });
  return note;
}

export async function getNote(kv: KVNamespace, id: string): Promise<Note | null> {
  return kv.get<Note>(PREFIX + id, "json");
}

export async function deleteNote(kv: KVNamespace, id: string): Promise<boolean> {
  const key = PREFIX + id;
  if ((await kv.get(key)) === null) return false;
  await kv.delete(key);
  return true;
}

export async function listNotes(
  kv: KVNamespace,
  limit: number,
  cursor?: string,
): Promise<{ notes: NoteSummary[]; nextCursor: string | null }> {
  const page = await kv.list<Meta>({ prefix: PREFIX, limit, cursor });
  const notes = page.keys.map((k) => ({
    id: k.name.slice(PREFIX.length),
    title: k.metadata?.title ?? "(untitled)",
    createdAt: k.metadata?.createdAt ?? "",
  }));
  notes.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { notes, nextCursor: page.list_complete ? null : page.cursor };
}

// Reads the full text of up to `max` notes, newest first. Used by the
// summarize_notes prompt, which needs the bodies and not just the titles.
export async function readRecentNotes(kv: KVNamespace, max: number): Promise<Note[]> {
  const page = await listNotes(kv, max);
  const notes = await Promise.all(page.notes.map((n) => getNote(kv, n.id)));
  return notes.filter((n): n is Note => n !== null);
}
