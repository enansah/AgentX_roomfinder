-- Rent receipt checks: each receipt gets a short secret code. Its QR code opens a public page that says only
-- whether the receipt is real, with its number, amount and date. Old receipts get a code too.
alter table rent_payments add column if not exists check_code text not null default substr(md5(random()::text || clock_timestamp()::text), 1, 10);
