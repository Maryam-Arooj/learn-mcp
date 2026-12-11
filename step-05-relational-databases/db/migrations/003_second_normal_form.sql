-- 003: SECOND NORMAL FORM (2NF)
--
-- Rule: in a table with a composite key, every other column depends on the WHOLE key.
-- The 1NF key is (org_id, order_ref, product_name). Two groups of columns depend on only part of it:
--   order_date, customer_name, customer_email, customer_city   depend on order_ref alone
--   category                                                    depends on product_name alone
-- So the order's date and customer repeat on every line of the order, and a product's
-- category repeats on every line that sells it.
-- Fix: move each group to a table keyed by the part it depends on.
--
--   staging.orders_2nf       one row per order       key (org_id, order_ref)
--   staging.products_2nf     one row per product     key (org_id, product_name)
--   staging.order_lines_2nf  one row per order line  key (org_id, order_ref, product_name)
--
-- unit_price stays on the order line: it is the price THIS order paid, which depends on
-- the whole key (the same product sold for 4,200 in March and 4,600 in August).

CREATE TABLE staging.orders_2nf (
  org_id         text NOT NULL,
  order_ref      text NOT NULL,
  order_date     date NOT NULL,
  customer_name  text NOT NULL,
  customer_email text NOT NULL,
  customer_city  text NOT NULL,
  PRIMARY KEY (org_id, order_ref)
);

CREATE TABLE staging.products_2nf (
  org_id       text NOT NULL,
  product_name text NOT NULL,
  category     text NOT NULL,
  PRIMARY KEY (org_id, product_name)
);

CREATE TABLE staging.order_lines_2nf (
  org_id       text NOT NULL,
  order_ref    text NOT NULL,
  product_name text NOT NULL,
  quantity     integer NOT NULL CHECK (quantity > 0),
  unit_price   numeric(10, 2) NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (org_id, order_ref, product_name),
  FOREIGN KEY (org_id, order_ref)    REFERENCES staging.orders_2nf (org_id, order_ref),
  FOREIGN KEY (org_id, product_name) REFERENCES staging.products_2nf (org_id, product_name)
);

INSERT INTO staging.orders_2nf
SELECT DISTINCT org_id, order_ref, order_date, customer_name, customer_email, customer_city
FROM staging.sales_1nf;

INSERT INTO staging.products_2nf
SELECT DISTINCT org_id, product_name, category
FROM staging.sales_1nf;

INSERT INTO staging.order_lines_2nf
SELECT org_id, order_ref, product_name, quantity, unit_price
FROM staging.sales_1nf;
