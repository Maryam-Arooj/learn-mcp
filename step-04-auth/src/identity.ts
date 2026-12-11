// Who is calling: turns a verified access token into an identity the tools can trust.
//
// requireMcpAuth (in src/index.ts) has already checked the token's signature, issuer,
// audience (our /mcp URL) and expiry. Here we read:
//   userId  from the token's "sub" claim
//   orgId   from the token's "org_id" claim: the company chosen when the user connected
//   role    from the member table in D1, looked up on EVERY request, so removing someone
//           from a company or changing their role takes effect on their next call
import { ORG_CLAIM } from "./auth";

// The verified token's claims, as requireMcpAuth hands them to us.
export type TokenClaims = { sub?: string; azp?: unknown; [claim: string]: unknown };

export type Role = "admin" | "member";

export type Identity = {
  userId: string;
  orgId: string;
  role: Role;
  clientId: string; // which app made the call (Claude, ChatGPT, ...)
};

export async function resolveIdentity(db: D1Database, claims: TokenClaims): Promise<Identity | null> {
  // [1] Who is calling: the user id written inside the verified token ("sub").
  const userId = typeof claims.sub === "string" ? claims.sub : "";
  // [2] Which company: the company id written inside the token ("org_id"), never from a tool input.
  const orgId = typeof claims[ORG_CLAIM] === "string" ? (claims[ORG_CLAIM] as string) : "";
  const clientId = typeof claims.azp === "string" ? claims.azp : "";
  // [3] No user or no company in the token: refuse.
  if (!userId || !orgId) return null;

  // [4] Check the members table on EVERY request: is this user still in this company, and what is their role?
  const row = await db
    .prepare(`SELECT role FROM member WHERE organizationId = ? AND userId = ? LIMIT 1`)
    .bind(orgId, userId)
    .first<{ role: string }>();
  // [5] Not in the members table any more (removed from the company): refuse.
  if (!row) return null;

  // Better Auth stores several roles as "admin,member". Anyone with owner or admin is an admin.
  const roles = row.role.split(",").map((r) => r.trim());
  const role: Role = roles.includes("admin") || roles.includes("owner") ? "admin" : "member";
  // [6] The identity every tool uses: this user, in this company, with this role.
  return { userId, orgId, role, clientId };
}

export type CompanyMember = { name: string; email: string; role: string; joinedAt: string };

// The members of one company. Used only by the admin-only list_company_members tool.
export async function listCompanyMembers(db: D1Database, orgId: string): Promise<CompanyMember[]> {
  const { results } = await db
    .prepare(
      `SELECT u.name AS name, u.email AS email, m.role AS role, m.createdAt AS joinedAt
       FROM member m JOIN "user" u ON u.id = m.userId
       WHERE m.organizationId = ?
       ORDER BY m.createdAt
       LIMIT 200`,
    )
    .bind(orgId)
    .all<CompanyMember>();
  return results.map((m) => ({ ...m, joinedAt: String(m.joinedAt) }));
}
