import { Migration } from '@mikro-orm/migrations';

export class Migration20261129151309 extends Migration {

  override name = 'Migration20261129151309';

  override up(): void | Promise<void> {
    this.addSql(`create table "inbox_messages" ("message_id" varchar(255) not null, "consumer_name" varchar(100) not null, "payload_hash" varchar(64) not null, "received_at" timestamptz not null, "processed_at" timestamptz null, primary key ("message_id", "consumer_name"));`);
    this.addSql(`create index "idx_inbox_unprocessed" on "inbox_messages" ("consumer_name", "received_at");`);

    this.addSql(`create table "outbox_messages" ("id" uuid not null, "aggregate_id" uuid not null, "event_type" varchar(100) not null, "payload" jsonb not null, "occurred_at" timestamptz not null, "attempts" int not null default 0, "next_attempt_at" timestamptz null, "published_at" timestamptz null, "created_at" timestamptz not null, primary key ("id"));`);
    this.addSql(`create index "idx_outbox_pending" on "outbox_messages" ("next_attempt_at");`);
    this.addSql(`alter table "outbox_messages" add constraint "outbox_messages_check" check (attempts >= 0);`);

    this.addSql(`create table "wallets" ("id" uuid not null, "player_id" uuid not null, "currency" varchar(3) not null, "balance_amount" decimal(19,2) not null, "version" int not null default 1, "created_at" timestamptz not null, "updated_at" timestamptz not null, primary key ("id"));`);
    this.addSql(`create index "wallets_player_id_index" on "wallets" ("player_id");`);
    this.addSql(`alter table "wallets" add constraint "wallets_player_id_currency_unique" unique ("player_id", "currency");`);
    this.addSql(`alter table "wallets" add constraint "wallets_check" check (balance_amount >= 0);`);

    this.addSql(`create table "wager_transactions" ("id" uuid not null, "provider_id" varchar(100) not null, "external_transaction_id" varchar(255) not null, "idempotency_key" varchar(500) not null, "payload_hash" varchar(64) not null, "wallet_id" uuid not null, "player_id" uuid not null, "round_id" varchar(255) not null, "game_id" varchar(255) not null, "kind" varchar(20) not null, "money_amount" decimal(19,2) not null, "money_currency" varchar(3) not null, "reference_external_transaction_id" varchar(255) null, "reference_transaction_id" uuid null, "status" varchar(20) not null, "failure_code" varchar(50) null, "refunded_by_transaction_id" uuid null, "rolled_back_by_transaction_id" uuid null, "retry_count" int not null, "next_retry_at" timestamptz null, "created_at" timestamptz not null, "processed_at" timestamptz null, primary key ("id"));`);
    this.addSql(`alter table "wager_transactions" add constraint "wager_transactions_idempotency_key_unique" unique ("idempotency_key");`);
    this.addSql(`create index "wager_transactions_wallet_id_index" on "wager_transactions" ("wallet_id");`);
    this.addSql(`create index "wager_transactions_player_id_index" on "wager_transactions" ("player_id");`);
    this.addSql(`create index "wager_transactions_status_index" on "wager_transactions" ("status");`);
    this.addSql(`create index "idx_wager_provider_reference" on "wager_transactions" ("provider_id", "reference_external_transaction_id");`);
    this.addSql(`create index "idx_wager_pending_reference" on "wager_transactions" ("next_retry_at");`);
    this.addSql(`alter table "wager_transactions" add constraint "wager_provider_external_unique" unique ("provider_id", "external_transaction_id");`);
    this.addSql(`alter table "wager_transactions" add constraint "wager_retry_check" check (retry_count >= 0);`);
    this.addSql(`alter table "wager_transactions" add constraint "wager_status_check" check (status in ('PENDING', 'PENDING_REFERENCE', 'PROCESSED', 'REJECTED', 'FAILED'));`);
    this.addSql(`alter table "wager_transactions" add constraint "wager_kind_check" check (kind in ('OPENING', 'BET', 'WIN', 'LOSS', 'REFUND', 'ROLLBACK'));`);

    this.addSql(`create table "wallet_ledger_entries" ("id" uuid not null, "wallet_id" uuid not null, "transaction_id" uuid not null, "direction" varchar(10) not null, "money_amount" decimal(19,2) not null, "money_currency" varchar(3) not null, "balance_before_amount" decimal(19,2) not null, "balance_before_currency" varchar(3) not null, "balance_after_amount" decimal(19,2) not null, "balance_after_currency" varchar(3) not null, "created_at" timestamptz not null, primary key ("id"));`);
    this.addSql(`create index "wallet_ledger_entries_wallet_id_index" on "wallet_ledger_entries" ("wallet_id");`);
    this.addSql(`alter table "wallet_ledger_entries" add constraint "wallet_ledger_entries_transaction_id_unique" unique ("transaction_id");`);
    this.addSql(`create index "wallet_ledger_entries_wallet_id_created_at_index" on "wallet_ledger_entries" ("wallet_id", "created_at");`);
    this.addSql(`alter table "wallet_ledger_entries" add constraint "wallet_ledger_entries_check" check (direction in ('CREDIT', 'DEBIT'));`);

    this.addSql(`alter table "wager_transactions" add constraint "wager_transactions_wallet_id_foreign" foreign key ("wallet_id") references "wallets" ("id");`);

    this.addSql(`alter table "wallet_ledger_entries" add constraint "wallet_ledger_entries_wallet_id_foreign" foreign key ("wallet_id") references "wallets" ("id");`);
  }

}
