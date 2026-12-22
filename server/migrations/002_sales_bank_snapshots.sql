ALTER TABLE sales_transactions
  ADD COLUMN bank_name_snapshot VARCHAR(240) NULL AFTER bank_id,
  ADD COLUMN bank_account_ciphertext VARBINARY(512) NULL AFTER bank_name_snapshot,
  ADD COLUMN bank_account_nonce BINARY(12) NULL AFTER bank_account_ciphertext,
  ADD COLUMN bank_account_auth_tag BINARY(16) NULL AFTER bank_account_nonce,
  ADD COLUMN bank_account_key_version VARCHAR(32) NULL AFTER bank_account_auth_tag;
