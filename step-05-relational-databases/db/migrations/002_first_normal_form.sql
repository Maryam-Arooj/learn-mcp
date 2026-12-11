-- 002: FIRST NORMAL FORM (1NF)
--
-- Rule: every cell holds one value, and there are no repeating groups.
-- Broken by: product_name, category, unit_price and quantity, which sometimes hold
-- several values ("Green Tea 100g; Ceramic Mug"). You can't sum "650; 900" or look up
-- one product in such a cell.
-- Fix: split those cells into one row per product, keeping the values lined up by their
-- position in the cell, and give every column a real type.
--
-- Key of the new table: (org_id, order_ref, product_name). One product appears once per order.

CREATE TABLE staging.sales_1nf (
  org_id         text NOT NULL,
  order_ref      text NOT NULL,
  order_date     date NOT NULL,
  customer_name  text NOT NULL,
  customer_email text NOT NULL,
  customer_city  text NOT NULL,
  product_name   text NOT NULL,
  category       text NOT NULL,
  unit_price     numeric(10, 2) NOT NULL CHECK (unit_price >= 0),
  quantity       integer NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (org_id, order_ref, product_name)
);

INSERT INTO staging.sales_1nf
SELECT f.org_id,
       f.order_ref,
       f.order_date::date,
       f.customer_name,
       f.customer_email,
       f.customer_city,
       trim(p.product_name),
       trim(c.category),
       trim(u.unit_price)::numeric(10, 2),
       trim(q.quantity)::integer
FROM staging.flat_sales f
-- unnest ... WITH ORDINALITY numbers the pieces 1, 2, 3, so the n-th product lines up
-- with the n-th category, price and quantity from the same row.
CROSS JOIN LATERAL unnest(string_to_array(f.product_name, ';')) WITH ORDINALITY AS p(product_name, n)
JOIN LATERAL unnest(string_to_array(f.category, ';'))     WITH ORDINALITY AS c(category, n)   ON c.n = p.n
JOIN LATERAL unnest(string_to_array(f.unit_price, ';'))   WITH ORDINALITY AS u(unit_price, n) ON u.n = p.n
JOIN LATERAL unnest(string_to_array(f.quantity, ';'))     WITH ORDINALITY AS q(quantity, n)   ON q.n = p.n;
