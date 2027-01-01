alter table messes
  add column upi_id text check (upi_id ~ '^[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9.-]+$'),
  add column upi_name text check (char_length(upi_name) <= 50);
