-- 005: a function that gives a real company its own copy of the demo data.
--
-- The sample data belongs to the company 'demo'. A signed-in user only ever sees their
-- own company's rows, so `npm run db:seed -- <orgId>` calls this function to copy the
-- demo rows (the raw spreadsheet and the normalized tables) into that company.
-- New ids are generated; rows are matched by their natural keys (email, name, order_ref).
-- Running it twice does nothing the second time.

CREATE FUNCTION copy_demo_company(target_org text) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  copied integer;
BEGIN
  IF target_org IS NULL OR length(trim(target_org)) = 0 OR target_org = 'demo' THEN
    RAISE EXCEPTION 'target_org must be a real company id';
  END IF;
  IF EXISTS (SELECT 1 FROM orders WHERE org_id = target_org) THEN
    RETURN 0;  -- this company already has data
  END IF;

  INSERT INTO staging.flat_sales
  SELECT target_org, row_no, order_ref, order_date, customer_name, customer_email, customer_city,
         product_name, category, unit_price, quantity
  FROM staging.flat_sales WHERE org_id = 'demo';

  INSERT INTO categories (org_id, name)
  SELECT target_org, name FROM categories WHERE org_id = 'demo';

  INSERT INTO customers (org_id, name, email, city)
  SELECT target_org, name, email, city FROM customers WHERE org_id = 'demo';

  INSERT INTO products (org_id, category_id, name, list_price)
  SELECT target_org, tc.category_id, p.name, p.list_price
  FROM products p
  JOIN categories dc ON dc.org_id = 'demo' AND dc.category_id = p.category_id
  JOIN categories tc ON tc.org_id = target_org AND tc.name = dc.name
  WHERE p.org_id = 'demo';

  INSERT INTO orders (org_id, order_ref, customer_id, ordered_on)
  SELECT target_org, o.order_ref, tcu.customer_id, o.ordered_on
  FROM orders o
  JOIN customers dcu ON dcu.org_id = 'demo' AND dcu.customer_id = o.customer_id
  JOIN customers tcu ON tcu.org_id = target_org AND tcu.email = dcu.email
  WHERE o.org_id = 'demo';

  INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price)
  SELECT target_org, tor.order_id, tp.product_id, i.quantity, i.unit_price
  FROM order_items i
  JOIN orders dor   ON dor.org_id = 'demo' AND dor.order_id = i.order_id
  JOIN orders tor   ON tor.org_id = target_org AND tor.order_ref = dor.order_ref
  JOIN products dp  ON dp.org_id = 'demo' AND dp.product_id = i.product_id
  JOIN products tp  ON tp.org_id = target_org AND tp.name = dp.name
  WHERE i.org_id = 'demo';

  SELECT count(*) INTO copied FROM orders WHERE org_id = target_org;
  RETURN copied;
END;
$$;
