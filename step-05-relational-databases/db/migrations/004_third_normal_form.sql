-- 004: THIRD NORMAL FORM (3NF): the tables the tools read.
--
-- Rule: no column depends on another non-key column.
-- Still broken in 2NF:
--   orders_2nf:   customer_name and customer_city depend on customer_email, not on the order.
--                 So a customer who moved has two cities (Ayesha: Lahore, then Karachi).
--   products_2nf: the category's name is stored again for every product in it, so
--                 renaming a category means editing many rows.
-- Fix: customers and categories get their own tables; orders and products point to them by key.
--
-- Every table belongs to a company. org_id is the company id from sign-in (step 4).
-- The company is part of every primary key and every foreign key, so no row can point at
-- another company's row: (org_id, customer_id) must exist in the SAME company.
--
-- The copy we keep on purpose: order_items.unit_price repeats the product's price at the
-- time of sale. products.list_price is today's price; when it changes, old orders must
-- keep what the customer actually paid.

CREATE TABLE customers (
  org_id      text   NOT NULL,
  customer_id bigint GENERATED ALWAYS AS IDENTITY,
  name        text   NOT NULL CHECK (length(trim(name)) > 0),
  email       text   NOT NULL CHECK (email LIKE '%_@_%'),
  city        text   NOT NULL,
  PRIMARY KEY (org_id, customer_id),
  UNIQUE (org_id, email)
);

CREATE TABLE categories (
  org_id      text   NOT NULL,
  category_id bigint GENERATED ALWAYS AS IDENTITY,
  name        text   NOT NULL CHECK (length(trim(name)) > 0),
  PRIMARY KEY (org_id, category_id),
  UNIQUE (org_id, name)
);

CREATE TABLE products (
  org_id      text   NOT NULL,
  product_id  bigint GENERATED ALWAYS AS IDENTITY,
  category_id bigint NOT NULL,
  name        text   NOT NULL CHECK (length(trim(name)) > 0),
  list_price  numeric(10, 2) NOT NULL CHECK (list_price >= 0),
  PRIMARY KEY (org_id, product_id),
  UNIQUE (org_id, name),
  FOREIGN KEY (org_id, category_id) REFERENCES categories (org_id, category_id)
);

CREATE TABLE orders (
  org_id      text   NOT NULL,
  order_id    bigint GENERATED ALWAYS AS IDENTITY,
  order_ref   text   NOT NULL,
  customer_id bigint NOT NULL,
  ordered_on  date   NOT NULL,
  PRIMARY KEY (org_id, order_id),
  UNIQUE (org_id, order_ref),
  FOREIGN KEY (org_id, customer_id) REFERENCES customers (org_id, customer_id)
);

CREATE TABLE order_items (
  org_id     text    NOT NULL,
  order_id   bigint  NOT NULL,
  product_id bigint  NOT NULL,
  quantity   integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(10, 2) NOT NULL CHECK (unit_price >= 0),  -- copy on purpose: price paid
  PRIMARY KEY (org_id, order_id, product_id),
  FOREIGN KEY (org_id, order_id)   REFERENCES orders (org_id, order_id) ON DELETE CASCADE,
  FOREIGN KEY (org_id, product_id) REFERENCES products (org_id, product_id)
);

-- Indexes for the foreign keys the business questions join on.
CREATE INDEX orders_customer_idx ON orders (org_id, customer_id);
CREATE INDEX order_items_product_idx ON order_items (org_id, product_id);
CREATE INDEX orders_date_idx ON orders (org_id, ordered_on);

-- Move the demo company's data from the 2NF staging tables.
INSERT INTO categories (org_id, name)
SELECT DISTINCT org_id, category FROM staging.products_2nf;

-- A customer's city: the one on their most recent order (Ayesha now lives in Karachi).
INSERT INTO customers (org_id, name, email, city)
SELECT DISTINCT ON (org_id, customer_email) org_id, customer_name, customer_email, customer_city
FROM staging.orders_2nf
ORDER BY org_id, customer_email, order_date DESC;

-- Today's list price: the price on the product's most recent sale.
INSERT INTO products (org_id, category_id, name, list_price)
SELECT p.org_id, c.category_id, p.product_name, latest.unit_price
FROM staging.products_2nf p
JOIN categories c ON c.org_id = p.org_id AND c.name = p.category
JOIN LATERAL (
  SELECT l.unit_price
  FROM staging.order_lines_2nf l
  JOIN staging.orders_2nf o ON o.org_id = l.org_id AND o.order_ref = l.order_ref
  WHERE l.org_id = p.org_id AND l.product_name = p.product_name
  ORDER BY o.order_date DESC
  LIMIT 1
) latest ON true;

INSERT INTO orders (org_id, order_ref, customer_id, ordered_on)
SELECT o.org_id, o.order_ref, c.customer_id, o.order_date
FROM staging.orders_2nf o
JOIN customers c ON c.org_id = o.org_id AND c.email = o.customer_email;

INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price)
SELECT l.org_id, o.order_id, p.product_id, l.quantity, l.unit_price
FROM staging.order_lines_2nf l
JOIN orders o   ON o.org_id = l.org_id AND o.order_ref = l.order_ref
JOIN products p ON p.org_id = l.org_id AND p.name = l.product_name;
