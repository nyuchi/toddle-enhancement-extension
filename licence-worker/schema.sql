-- One row per licence item sold. The primary key is the purchase and the shop
-- item, never the webhook's event_id: Buy Me a Coffee gives each delivery
-- attempt a new event_id, so keying on it would mint a fresh key on every
-- retry. This is what makes a retried or duplicated webhook harmless.
CREATE TABLE IF NOT EXISTS licences (
  purchase_id    TEXT    NOT NULL,           -- BMC data.id
  extra_id       TEXT    NOT NULL,           -- BMC extras[].id (which product)
  plan           TEXT    NOT NULL,           -- individual | org
  email          TEXT    NOT NULL,           -- address the key is issued to
  purchase_email TEXT,                       -- address that paid, if different
  seats          INTEGER,                    -- org only, informational
  answer         TEXT,                       -- the buyer's answer to the product question
  licence_key    TEXT    NOT NULL,
  issued_at      INTEGER NOT NULL,           -- unix seconds
  expires_at     INTEGER NOT NULL,
  emailed_at     INTEGER,                    -- null until Resend accepts the email
  status         TEXT    NOT NULL DEFAULT 'issued',  -- issued | refunded
  refunded_at    INTEGER,
  PRIMARY KEY (purchase_id, extra_id)
);

-- Support looks keys up by email ("I lost my key").
CREATE INDEX IF NOT EXISTS licences_by_email ON licences (email);
