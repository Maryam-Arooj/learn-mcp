// Storage for notes in Workers KV. No note is ever kept in the Worker's memory.
//
// From Step 04, every note belongs to one user in one company. The owner is part of
// the key, so one user's notes can never be listed or read by anyone else:
//
// Key:      org:<orgId>:user:<userId>:note:<id>   value: the full note as JSON
// Metadata: { title, createdAt }                   lets list_notes show titles without reading every note
//
// The orgId and userId come only from the verified access token (see src/identity.ts),
// never from anything the model sends.

export type Note = { id: string; title: string; body: string; createdAt: string };
export type NoteSummary = Omit<Note, "body">;
type Meta = { title: string; createdAt: string };

// Whose notes a call works on. Built from the verified identity.
export type Owner = { orgId: string; userId: string };

// The key prefix for one owner's notes. Every read, write and list goes through it.
// [1] The owner's name on every note's key: company + user, like a name on a locker.
export function ownerPrefix(owner: Owner): string {
  return `org:${owner.orgId}:user:${owner.userId}:note:`;
}

export async function createNote(kv: KVNamespace, owner: Owner, title: string, body: string): Promise<Note> {
  const note: Note = { id: crypto.randomUUID(), title, body, createdAt: new Date().toISOString() };
  const meta: Meta = { title: note.title, createdAt: note.createdAt };
  // [2] Save the note under the owner's key, so it belongs to this user in this company only.
  await kv.put(ownerPrefix(owner) + note.id, JSON.stringify(note), { metadata: meta });
  return note;
}

export async function getNote(kv: KVNamespace, owner: Owner, id: string): Promise<Note | null> {
  return kv.get<Note>(ownerPrefix(owner) + id, "json");
}

export async function deleteNote(kv: KVNamespace, owner: Owner, id: string): Promise<boolean> {
  const key = ownerPrefix(owner) + id;
  if ((await kv.get(key)) === null) return false;
  await kv.delete(key);
  return true;
}

export async function listNotes(
  kv: KVNamespace,
  owner: Owner,
  limit: number,
  cursor?: string,
): Promise<{ notes: NoteSummary[]; nextCursor: string | null }> {
  const prefix = ownerPrefix(owner);
  // [3] List only keys that start with the owner's name: other users' notes are never read.
  const page = await kv.list<Meta>({ prefix, limit, cursor });
  const notes = page.keys.map((k) => ({
    id: k.name.slice(prefix.length),
    title: k.metadata?.title ?? "(untitled)",
    createdAt: k.metadata?.createdAt ?? "",
  }));
  notes.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { notes, nextCursor: page.list_complete ? null : page.cursor };
}

// Reads the full text of up to `max` of the owner's notes, newest first. Used by the
// summarize_notes prompt, which needs the bodies and not just the titles.
export async function readRecentNotes(kv: KVNamespace, owner: Owner, max: number): Promise<Note[]> {
  const page = await listNotes(kv, owner, max);
  const notes = await Promise.all(page.notes.map((n) => getNote(kv, owner, n.id)));
  return notes.filter((n): n is Note => n !== null);
}
