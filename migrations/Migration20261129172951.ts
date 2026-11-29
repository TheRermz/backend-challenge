import { Migration } from '@mikro-orm/migrations';

export class Migration20261129172951 extends Migration {

  override name = 'Migration20261129172951';

  override up(): void | Promise<void> {
    this.addSql(`alter table "wager_transactions" add "observed_balance_amount" decimal(19,2) null, add "observed_balance_currency" varchar(3) null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "wager_transactions" drop column "observed_balance_amount", drop column "observed_balance_currency";`);
  }

}
