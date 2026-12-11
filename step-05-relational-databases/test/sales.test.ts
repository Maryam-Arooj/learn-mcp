import { describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { Client } from "pg";
import { ALICE, BOB, callTool } from "./mcp";
import { QUESTION_NAMES } from "../src/sales";

// A direct connection for checks the tools don't do (independent totals, constraint tests).
async function sql<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const db = new Client({ connectionString: env.DATABASE_URL });
  db.on("error", () => {});
  await db.connect();
  try {
    return (await db.query(text, params)).rows as T[];
  } finally {
    await db.end();
  }
}

describe("describe_schema", () => {
  it("lists the five 3NF tables with the company in every primary and foreign key", async () => {
    const result = await callTool("describe_schema", {});
    expect(result.isError, result.content[0]?.text).toBeFalsy();
    const tables = result.structuredContent.tables as any[];
    expect(tables.map((t) => t.table)).toEqual(["customers", "categories", "products", "orders", "order_items"]);
    for (const t of tables) {
      expect(t.primaryKey[0]).toBe("org_id");
      for (const fk of t.foreignKeys) expect(fk.columns[0]).toBe("org_id");
    }
    const items = tables.find((t) => t.table === "order_items");
    expect(items.primaryKey).toEqual(["org_id", "order_id", "product_id"]);
    expect(items.columns.map((c: any) => c.name)).toContain("unit_price");
  });
});

describe("answer_business_question", () => {
  it("answers all ten questions for a company with data", async () => {
    for (const question of QUESTION_NAMES) {
      const result = await callTool("answer_business_question", { question, limit: 50 });
      expect(result.isError, question).toBeFalsy();
      expect(result.structuredContent.rows.length, question).toBeGreaterThan(question === "products_never_sold" ? -1 : 0);
    }
  });

  it("monthly revenue adds up to the total worked out another way, from the 1NF lines", async () => {
    const result = await callTool("answer_business_question", { question: "monthly_revenue", limit: 50 });
    const fromTool = result.structuredContent.rows.reduce((sum: number, r: any) => sum + Number(r.revenue), 0);
    // Independent check: the demo company's 1NF rows, summed directly.
    const [{ total }] = await sql(`SELECT sum(unit_price * quantity) AS total FROM staging.sales_1nf WHERE org_id = 'demo'`);
    expect(fromTool).toBeCloseTo(Number(total), 2);
    expect(result.structuredContent.rows.length).toBe(12); // Dec 2025 to Nov 2026
  });

  it("puts Ayesha in Karachi, her latest city", async () => {
    const result = await callTool("answer_business_question", { question: "best_customers", limit: 50 });
    const ayesha = result.structuredContent.rows.find((r: any) => r.customer === "Ayesha Khan");
    expect(ayesha.city).toBe("Karachi");
  });

  it("refuses a question that is not on the list (no free-form SQL)", async () => {
    const result = await callTool("answer_business_question", { question: "SELECT * FROM customers" });
    expect(result.isError).toBe(true);
  });
});

describe("tenant isolation", () => {
  it("a company with no sales sees no rows, never another company's", async () => {
    for (const question of QUESTION_NAMES) {
      const result = await callTool("answer_business_question", { question, limit: 50 }, BOB);
      const rows = result.structuredContent.rows as any[];
      // average_order_value always returns one summary row; for org-b it counts 0 orders.
      if (question === "average_order_value") expect(Number(rows[0].orders)).toBe(0);
      else expect(rows, question).toEqual([]);
    }
    const compare = await callTool("compare_designs", { question: "customer_city" }, BOB);
    expect(compare.structuredContent.flat).toEqual([]);
  });

  it("a row can't point at another company's row: the foreign keys include org_id", async () => {
    // org-b gets one category and product; then try to sell it on an org-a order.
    const [{ category_id }] = await sql(`INSERT INTO categories (org_id, name) VALUES ('org-b', 'Tea') RETURNING category_id`);
    const [{ product_id }] = await sql(
      `INSERT INTO products (org_id, category_id, name, list_price) VALUES ('org-b', $1, 'B only tea', 100) RETURNING product_id`,
      [category_id],
    );
    const [{ order_id }] = await sql(`SELECT order_id FROM orders WHERE org_id = 'org-a' LIMIT 1`);
    await expect(
      sql(`INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price) VALUES ('org-a', $1, $2, 1, 100)`, [order_id, product_id]),
    ).rejects.toThrow(/foreign key/);
    // And org-a's catalog doesn't show org-b's product.
    const result = await callTool("answer_business_question", { question: "products_never_sold", limit: 50 });
    expect(result.structuredContent.rows.map((r: any) => r.product)).not.toContain("B only tea");
  });

  it("the CHECK constraints refuse impossible values", async () => {
    const [{ order_id }] = await sql(`SELECT order_id FROM orders WHERE org_id = 'org-a' LIMIT 1`);
    const [{ product_id }] = await sql(`SELECT product_id FROM products WHERE org_id = 'org-a' LIMIT 1`);
    await expect(
      sql(`INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price) VALUES ('org-a', $1, $2, 0, 10)`, [order_id, product_id]),
    ).rejects.toThrow(/check constraint/);
  });
});

describe("compare_designs", () => {
  it("customer_city: two cities for Ayesha in the spreadsheet, one in 3NF", async () => {
    const result = await callTool("compare_designs", { question: "customer_city" });
    expect(result.structuredContent.flat).toEqual([{ customer: "Ayesha Khan", cities: ["Karachi", "Lahore"] }]);
    expect(result.structuredContent.normalized).toEqual([{ customer: "Ayesha Khan", city: "Karachi" }]);
    expect(result.structuredContent.anomaly).toMatch(/Update anomaly/);
  });

  it("total_revenue: the flat SUM misses the multi-product cells, the 3NF total doesn't", async () => {
    const result = await callTool("compare_designs", { question: "total_revenue" });
    const flat = result.structuredContent.flat;
    const normalized = result.structuredContent.normalized;
    expect(Number(flat.rows_that_cannot_be_summed)).toBeGreaterThan(0);
    expect(Number(normalized.revenue)).toBeGreaterThan(Number(flat.revenue_from_other_rows));
  });

  it("product_price: several prices in the spreadsheet, one list price plus prices paid in 3NF", async () => {
    const result = await callTool("compare_designs", { question: "product_price" });
    const arabica = result.structuredContent.normalized.find((r: any) => r.product === "Arabica Beans 1kg");
    expect(Number(arabica.price_today)).toBe(4600);
    expect(arabica.prices_paid_on_orders.map(Number)).toEqual([4200, 4600]);
  });
});
