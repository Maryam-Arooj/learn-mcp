# Step 05: Relational Databases: Notes

**Live MCP URL:** https://learn-mcp-step-05.maryam0099.workers.dev/mcp

## Checklist

- [x] Code is in this step folder
- [x] No secrets committed (.dev.vars.example only, no Neon connection string)
- [x] Deployed to my Cloudflare, /mcp URL works
- [x] Works in claude.ai (claude.png, claude-2.png, claude-schema.png, claude-schema-2.png)
- [x] Works in ChatGPT (chatgpt.png, chatgpt-2.png)
- [x] Live URL at top of this file
- [x] Reflection lines written
- [ ] Tagged and pushed
- [x] Migrations run on a fresh Neon branch (`step-05` and `step-05 dev`, plus a throwaway database on every test run)
- [x] 1NF, 2NF, 3NF walkthrough and ER diagram here

## What I built

The signed-in server from step 04 now answers from a sales database in **Neon Postgres**. Sign-in (users, sessions, companies, members) stays in **D1**; the KV notes tools are gone.

| Tool | What it does |
| --- | --- |
| `describe_schema` | Lists the five 3NF tables with their columns, primary keys, foreign keys, unique and check constraints |
| `answer_business_question` | Answers one of ten named questions (monthly revenue, top products, best customers, best customers last month, revenue by category, revenue by city, orders per customer, average order value, products never sold, price changes). Each is one fixed SQL query |
| `compare_designs` | Asks the same question of the flat spreadsheet and of the 3NF tables and explains the anomaly: `customer_city`, `total_revenue`, `product_price` |
| `list_company_members` | Admins only (from step 04) |

**Safety:** the model never sends SQL. It picks a question by name, and every query is written and reviewed in `src/sales.ts`, with values passed as `$1`, `$2` parameters. Every query filters on `org_id = $1`, and the company comes only from the verified token.

**Connection:** node-postgres (`pg`), the driver Neon recommends with Hyperdrive (step 6). One short-lived client per request with an `error` listener, so a dropped connection fails that query instead of crashing the Worker (`src/db.ts`). The connection string is the `DATABASE_URL` secret, set with `npm run secret:database-url` (piped, never shown).

**Migrations:** `scripts/migrate.mjs` applies `db/migrations/NNN_*.sql` in order, each in its own transaction, and records them in `schema_migrations`, so running it twice applies nothing new. A runner inside the project keeps it simple: plain SQL files anyone can read, no extra tool or service, and the same command works on every Neon branch.

| Command | Branch |
| --- | --- |
| `npm run db:migrate` | `step-05 dev` (DATABASE_URL in `.dev.vars`) |
| `npm run db:migrate -- --prod` | `step-05` (NEON_STEP05_URL in `.dev.vars`) |
| `npm run db:seed -- <orgId> --prod` | Copies the demo company's data into my company |

## Normalization walkthrough

The starting point is `staging.flat_sales`, the spreadsheet as it arrived: one row per order line, every column text, 117 rows for 70 orders between December 2025 and November 2026. Every row repeats the customer's name, email and city and the product's name, category and price.

### 1NF (migration 002): one value per cell

- **Rule:** every cell holds a single value, with no repeating groups.
- **Broken by:** `product_name`, `category`, `unit_price` and `quantity`, which in a few rows hold several values, such as `Green Tea 100g; Ceramic Mug` with `650; 900`. SQL can't add up `650; 900` or find one product inside such a cell.
- **Fix:** `staging.sales_1nf` splits those cells into one row per product. `unnest(...) WITH ORDINALITY` keeps the n-th product lined up with the n-th price and quantity. Columns get real types (`date`, `numeric`, `integer`) and checks. Key: `(org_id, order_ref, product_name)`. Result: 125 order lines.

### 2NF (migration 003): every column depends on the whole key

- **Rule:** with a composite key, no column may depend on only part of it.
- **Broken by:** in the 1NF key `(org_id, order_ref, product_name)`:
  - `order_date`, `customer_name`, `customer_email`, `customer_city` depend on `order_ref` alone
  - `category` depends on `product_name` alone
- **Fix:** `staging.orders_2nf` (key `order_ref`), `staging.products_2nf` (key `product_name`) and `staging.order_lines_2nf` (key `order_ref, product_name`) with foreign keys to both.

### 3NF (migration 004): no column depends on another non-key column

- **Rule:** every non-key column depends on the key, the whole key and nothing but the key.
- **Broken by:**
  - in `orders_2nf`, `customer_name` and `customer_city` depend on `customer_email`, not on the order. That is why Ayesha Khan had two cities (Lahore on 6 rows, Karachi on 9): she moved and only the newer rows changed. That is an **update anomaly**.
  - in `products_2nf`, the category's name is stored again for every product in it.
- **Fix:** `customers` and `categories` get their own tables; `orders` and `products` point to them by key. A customer's city is the one on their latest order (Ayesha: Karachi). A product's `list_price` is today's price.

### The copy kept on purpose: `order_items.unit_price`

`order_items.unit_price` repeats a product's price, which looks like the duplication 3NF removes. It is kept on purpose: it is **the price that order paid**, a fact about the sale, not about the product. Arabica Beans 1kg sold for 4,200 before July 2026 and 4,600 after. If the order read `products.list_price` instead, a price change would rewrite last year's revenue.

### Companies in every key

Every business row carries `org_id`, the company from step 04's token. The company is part of every primary key (for example `(org_id, order_id)`) and every foreign key (for example `(org_id, customer_id) REFERENCES customers (org_id, customer_id)`), so no row can point at another company's row. A test tries exactly that and the database refuses it. Constraints also include `NOT NULL` on every column, `CHECK (quantity > 0)`, `CHECK (unit_price >= 0)`, a basic email check, and `UNIQUE (org_id, email)`, `UNIQUE (org_id, order_ref)` and `UNIQUE (org_id, name)` for products and categories.

The sample data belongs to the company `demo`. Migration 005 adds `copy_demo_company(org)`, which `npm run db:seed` calls to give a real company its own copy. Running it twice copies nothing the second time.

## ER diagram

```mermaid
erDiagram
    customers ||--o{ orders : places
    orders ||--|{ order_items : contains
    products ||--o{ order_items : "sold as"
    categories ||--o{ products : groups

    customers {
        text org_id PK
        bigint customer_id PK
        text name
        text email "UNIQUE per org"
        text city
    }
    categories {
        text org_id PK
        bigint category_id PK
        text name "UNIQUE per org"
    }
    products {
        text org_id PK
        bigint product_id PK
        bigint category_id FK
        text name "UNIQUE per org"
        numeric list_price "today's price"
    }
    orders {
        text org_id PK
        bigint order_id PK
        text order_ref "UNIQUE per org"
        bigint customer_id FK
        date ordered_on
    }
    order_items {
        text org_id PK
        bigint order_id PK
        bigint product_id PK
        integer quantity "CHECK > 0"
        numeric unit_price "price paid, copy on purpose"
    }
```

Every foreign key includes `org_id`: `(org_id, customer_id)`, `(org_id, category_id)`, `(org_id, order_id)` and `(org_id, product_id)`.

## Tests

`npm test`: 27 passing, against real Postgres. Each run creates a throwaway database (`learn_mcp_test_<timestamp>`) on the dev branch, applies every migration, and drops it at the end. The tests cover:

- `describe_schema` puts `org_id` first in every primary and foreign key
- all ten business questions answer, and monthly revenue matches a total worked out independently from the 1NF rows
- a question that is not on the list (raw SQL) is refused
- a company with no sales sees no rows, never another company's
- a foreign key refuses a row that points at another company's product, and a CHECK refuses a zero quantity
- `compare_designs` shows Ayesha's two cities, the revenue the flat SUM misses, and the two prices paid for Arabica Beans
- the step 04 sign-in tests, now using the sales tools

## Live results

- **Claude** (`claudemcp5`, my company): best customers led by Sana Malik (94,310), with Ayesha in Karachi, and the update anomaly explained (`claude.png`, `claude-2.png`). Asked to describe the schema, it listed the five tables, their keys and links, and the rules the database enforces (`claude-schema.png`, `claude-schema-2.png`).
- **ChatGPT** (`gptmcp5`, a second account with its own copy of the demo data): revenue by category (Coffee 242,300, Merchandise 131,600, Tea 75,570, Snacks 34,960; total 484,430), and the old spreadsheet's 414,680, which misses 69,750 because of the multi-value cells (`chatgpt.png`, `chatgpt-2.png`).

## Problems I hit

- Three tests timed out on my machine: each query opens a new connection to Neon in Singapore, and a test with ten questions took more than the default 5 seconds. Raised the test timeout to 30 seconds.
- `This socket has been closed` was logged after every query. It came from closing the connection ourselves; `src/db.ts` now ignores errors once it is closing.
- Claude first said the schema had no unique or check constraints. They were in the database (the tests prove it), but `describe_schema`'s text answer listed only primary and foreign keys; the rest was only in the structured output. The text now lists unique, check and not-null constraints too, and Claude described them correctly.
- One Neon branch was missing at first (only `production` and `step-05 dev` existed); I created `step-05` from `production`.
- In ChatGPT my first email was already registered, so I signed up with a second email and seeded that company too.

## Reflection

- **What I learned:** A messy spreadsheet gives wrong answers: Ayesha had two cities and the total revenue was 69,750 too low. Splitting the data into proper tables (1NF, 2NF, 3NF) stores each fact in one place, so the answers become correct, and putting the company in every key keeps each company's data separate.
- **What was hard and how I got past it:** Setting up Neon: one branch was missing and the connection strings didn't save at first, and three tests timed out because the database is far away. I created the branch, pasted each string on its own line, and gave the tests more time.
- **What I'll learn next:** How to keep companies apart inside the database itself with row-level security, and how to connect through Hyperdrive, which is step 6.
