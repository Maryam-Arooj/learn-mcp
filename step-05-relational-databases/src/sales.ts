// The read-only queries behind the sales tools.
//
// Every query is fixed SQL written and reviewed here. The model chooses a question by
// name; it never sends SQL. Values (the company, a limit) go in as $1, $2 parameters, so
// the driver keeps them apart from the SQL and nothing can be injected.
// Every query filters on org_id = $1: the company from the verified token.
import type { Client } from "pg";

// ---------------------------------------------------------------------------
// describe_schema
// ---------------------------------------------------------------------------
export const BUSINESS_TABLES = ["customers", "categories", "products", "orders", "order_items"] as const;

export type TableDescription = {
  table: string;
  columns: { name: string; type: string; nullable: boolean }[];
  primaryKey: string[];
  foreignKeys: { columns: string[]; references: string }[];
  unique: string[][];
  checks: string[];
};

export async function describeSchema(db: Client): Promise<TableDescription[]> {
  const columns = await db.query<{ table_name: string; column_name: string; data_type: string; is_nullable: string }>(
    `SELECT table_name, column_name, data_type, is_nullable
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = ANY($1::text[])
     ORDER BY table_name, ordinal_position`,
    [BUSINESS_TABLES],
  );
  const constraints = await db.query<{ table_name: string; type: string; columns: string[]; ref_table: string | null; ref_columns: string[] | null; definition: string }>(
    `SELECT t.relname::text AS table_name,
            c.contype AS type,
            ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(n, i)
                  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.n ORDER BY k.i) AS columns,
            rt.relname::text AS ref_table,
            CASE WHEN c.confkey IS NULL THEN NULL ELSE
              ARRAY(SELECT a.attname::text FROM unnest(c.confkey) WITH ORDINALITY k(n, i)
                    JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.n ORDER BY k.i) END AS ref_columns,
            pg_get_constraintdef(c.oid) AS definition
     FROM pg_constraint c
     JOIN pg_class t ON t.oid = c.conrelid
     JOIN pg_namespace ns ON ns.oid = t.relnamespace
     LEFT JOIN pg_class rt ON rt.oid = c.confrelid
     WHERE ns.nspname = 'public' AND t.relname = ANY($1::text[])
     ORDER BY t.relname, c.contype, c.conname`,
    [BUSINESS_TABLES],
  );

  return BUSINESS_TABLES.map((table) => {
    const own = constraints.rows.filter((c) => c.table_name === table);
    return {
      table,
      columns: columns.rows
        .filter((c) => c.table_name === table)
        .map((c) => ({ name: c.column_name, type: c.data_type, nullable: c.is_nullable === "YES" })),
      primaryKey: own.find((c) => c.type === "p")?.columns ?? [],
      foreignKeys: own
        .filter((c) => c.type === "f")
        .map((c) => ({ columns: c.columns, references: `${c.ref_table}(${(c.ref_columns ?? []).join(", ")})` })),
      unique: own.filter((c) => c.type === "u").map((c) => c.columns),
      checks: own.filter((c) => c.type === "c").map((c) => c.definition),
    };
  });
}

// ---------------------------------------------------------------------------
// answer_business_question: ten named questions, each one fixed query.
// $1 is always the company, $2 the row limit.
// ---------------------------------------------------------------------------
type Question = { description: string; sql: string };

// Revenue of an order line: the price that order paid times the quantity.
const LINE_REVENUE = "i.unit_price * i.quantity";

export const QUESTIONS = {
  monthly_revenue: {
    description: "Revenue and number of orders for each month, oldest first.",
    sql: `SELECT to_char(date_trunc('month', o.ordered_on), 'YYYY-MM') AS month,
                 count(DISTINCT o.order_id) AS orders,
                 sum(${LINE_REVENUE}) AS revenue
          FROM orders o JOIN order_items i ON i.org_id = o.org_id AND i.order_id = o.order_id
          WHERE o.org_id = $1
          GROUP BY 1 ORDER BY 1 LIMIT $2`,
  },
  top_products: {
    description: "Products that brought in the most revenue, with units sold.",
    sql: `SELECT p.name AS product, sum(i.quantity) AS units, sum(${LINE_REVENUE}) AS revenue
          FROM order_items i JOIN products p ON p.org_id = i.org_id AND p.product_id = i.product_id
          WHERE i.org_id = $1
          GROUP BY p.name ORDER BY revenue DESC, p.name LIMIT $2`,
  },
  best_customers: {
    description: "Customers who spent the most over all time, with their number of orders.",
    sql: `SELECT c.name AS customer, c.city, count(DISTINCT o.order_id) AS orders, sum(${LINE_REVENUE}) AS spent
          FROM customers c
          JOIN orders o ON o.org_id = c.org_id AND o.customer_id = c.customer_id
          JOIN order_items i ON i.org_id = o.org_id AND i.order_id = o.order_id
          WHERE c.org_id = $1
          GROUP BY c.customer_id, c.name, c.city ORDER BY spent DESC, c.name LIMIT $2`,
  },
  best_customers_last_month: {
    description: "Customers who spent the most in the most recent month that has sales.",
    sql: `WITH last_month AS (
            SELECT date_trunc('month', max(ordered_on))::date AS start FROM orders WHERE org_id = $1
          )
          SELECT to_char(lm.start, 'YYYY-MM') AS month, c.name AS customer, sum(${LINE_REVENUE}) AS spent
          FROM last_month lm
          JOIN orders o ON o.org_id = $1 AND o.ordered_on >= lm.start AND o.ordered_on < lm.start + interval '1 month'
          JOIN customers c ON c.org_id = o.org_id AND c.customer_id = o.customer_id
          JOIN order_items i ON i.org_id = o.org_id AND i.order_id = o.order_id
          GROUP BY lm.start, c.name ORDER BY spent DESC, c.name LIMIT $2`,
  },
  revenue_by_category: {
    description: "Revenue for each product category.",
    sql: `SELECT cat.name AS category, sum(${LINE_REVENUE}) AS revenue
          FROM order_items i
          JOIN products p ON p.org_id = i.org_id AND p.product_id = i.product_id
          JOIN categories cat ON cat.org_id = p.org_id AND cat.category_id = p.category_id
          WHERE i.org_id = $1
          GROUP BY cat.name ORDER BY revenue DESC LIMIT $2`,
  },
  revenue_by_city: {
    description: "Revenue by the customer's current city.",
    sql: `SELECT c.city, count(DISTINCT c.customer_id) AS customers, sum(${LINE_REVENUE}) AS revenue
          FROM customers c
          JOIN orders o ON o.org_id = c.org_id AND o.customer_id = c.customer_id
          JOIN order_items i ON i.org_id = o.org_id AND i.order_id = o.order_id
          WHERE c.org_id = $1
          GROUP BY c.city ORDER BY revenue DESC LIMIT $2`,
  },
  orders_per_customer: {
    description: "How many orders each customer placed and when they last ordered.",
    sql: `SELECT c.name AS customer, count(o.order_id) AS orders, max(o.ordered_on) AS last_order
          FROM customers c
          LEFT JOIN orders o ON o.org_id = c.org_id AND o.customer_id = c.customer_id
          WHERE c.org_id = $1
          GROUP BY c.customer_id, c.name ORDER BY orders DESC, c.name LIMIT $2`,
  },
  average_order_value: {
    description: "The average order value, smallest and largest order, and number of orders.",
    sql: `WITH totals AS (
            SELECT o.order_id, sum(${LINE_REVENUE}) AS total
            FROM orders o JOIN order_items i ON i.org_id = o.org_id AND i.order_id = o.order_id
            WHERE o.org_id = $1 GROUP BY o.order_id
          )
          SELECT count(*) AS orders, round(avg(total), 2) AS average, min(total) AS smallest, max(total) AS largest
          FROM totals LIMIT $2`,
  },
  products_never_sold: {
    description: "Products in the catalog that no order has bought yet.",
    sql: `SELECT p.name AS product, p.list_price
          FROM products p
          WHERE p.org_id = $1
            AND NOT EXISTS (SELECT 1 FROM order_items i WHERE i.org_id = p.org_id AND i.product_id = p.product_id)
          ORDER BY p.name LIMIT $2`,
  },
  price_changes: {
    description:
      "Products whose price on past orders differs from today's list price. Shows why each order line keeps the price it was sold at.",
    sql: `SELECT p.name AS product, p.list_price AS price_today,
                 array_agg(DISTINCT i.unit_price ORDER BY i.unit_price) AS prices_paid
          FROM products p
          JOIN order_items i ON i.org_id = p.org_id AND i.product_id = p.product_id
          WHERE p.org_id = $1
          GROUP BY p.product_id, p.name, p.list_price
          HAVING count(DISTINCT i.unit_price) > 1 OR min(i.unit_price) <> p.list_price
          ORDER BY p.name LIMIT $2`,
  },
} satisfies Record<string, Question>;

export type QuestionName = keyof typeof QUESTIONS;
export const QUESTION_NAMES = Object.keys(QUESTIONS) as [QuestionName, ...QuestionName[]];

export async function answerQuestion(db: Client, orgId: string, question: QuestionName, limit: number) {
  const { rows } = await db.query(QUESTIONS[question].sql, [orgId, limit]);
  return rows.map(plain);
}

// ---------------------------------------------------------------------------
// compare_designs: the same question against the flat spreadsheet and the 3NF tables.
// ---------------------------------------------------------------------------
export const COMPARISONS = {
  customer_city: "Which city does each customer live in?",
  total_revenue: "What is the total revenue?",
  product_price: "What does each product cost?",
} as const;
export type ComparisonName = keyof typeof COMPARISONS;
export const COMPARISON_NAMES = Object.keys(COMPARISONS) as [ComparisonName, ...ComparisonName[]];

export type Comparison = {
  question: string;
  flat: unknown;
  normalized: unknown;
  anomaly: string;
};

export async function compareDesigns(db: Client, orgId: string, name: ComparisonName): Promise<Comparison> {
  const question = COMPARISONS[name];
  if (name === "customer_city") {
    const flat = await db.query(
      `SELECT customer_name AS customer, array_agg(DISTINCT customer_city ORDER BY customer_city) AS cities
       FROM staging.flat_sales WHERE org_id = $1
       GROUP BY customer_name HAVING count(DISTINCT customer_city) > 1 ORDER BY 1`,
      [orgId],
    );
    const normalized = await db.query(
      `SELECT name AS customer, city FROM customers WHERE org_id = $1 AND name = ANY($2::text[]) ORDER BY 1`,
      [orgId, flat.rows.map((r) => r.customer)],
    );
    return {
      question,
      flat: flat.rows,
      normalized: normalized.rows,
      anomaly:
        "Update anomaly: the spreadsheet repeats the city on every order line, so when a customer moved only the newer rows changed and the customer now has two cities. In 3NF the city is stored once, in customers, so there is exactly one answer.",
    };
  }
  if (name === "total_revenue") {
    const flat = await db.query(
      `SELECT count(*) FILTER (WHERE unit_price LIKE '%;%') AS rows_that_cannot_be_summed,
              sum(unit_price::numeric * quantity::integer) FILTER (WHERE unit_price NOT LIKE '%;%') AS revenue_from_other_rows
       FROM staging.flat_sales WHERE org_id = $1`,
      [orgId],
    );
    const normalized = await db.query(
      `SELECT sum(unit_price * quantity) AS revenue, count(*) AS order_lines FROM order_items WHERE org_id = $1`,
      [orgId],
    );
    return {
      question,
      flat: plain(flat.rows[0]),
      normalized: plain(normalized.rows[0]),
      anomaly:
        "1NF violation: some spreadsheet cells hold several products and prices (\"650; 900\"), which SQL can't add up, so a simple SUM over the flat table misses those sales. After 1NF every line holds one value and the total is complete.",
    };
  }
  // product_price
  const flat = await db.query(
    `SELECT product_name AS product, array_agg(DISTINCT unit_price ORDER BY unit_price) AS prices_in_spreadsheet
     FROM staging.flat_sales WHERE org_id = $1 AND product_name NOT LIKE '%;%'
     GROUP BY product_name HAVING count(DISTINCT unit_price) > 1 ORDER BY 1`,
    [orgId],
  );
  const normalized = await db.query(
    `SELECT p.name AS product, p.list_price AS price_today,
            array_agg(DISTINCT i.unit_price ORDER BY i.unit_price) AS prices_paid_on_orders
     FROM products p JOIN order_items i ON i.org_id = p.org_id AND i.product_id = p.product_id
     WHERE p.org_id = $1 AND p.name = ANY($2::text[])
     GROUP BY p.name, p.list_price ORDER BY 1`,
    [orgId, flat.rows.map((r) => r.product)],
  );
  return {
    question,
    flat: flat.rows,
    normalized: normalized.rows.map(plain),
    anomaly:
      "In the spreadsheet a product has several prices and nothing says which is current. In 3NF products.list_price holds today's price once, while order_items.unit_price keeps the price each order paid: a copy kept on purpose, so a price change never rewrites old sales.",
  };
}

// pg returns numeric columns as strings and dates as Date objects; make them plain JSON.
function plain(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "bigint" ? Number(v) : v;
  }
  return out;
}
