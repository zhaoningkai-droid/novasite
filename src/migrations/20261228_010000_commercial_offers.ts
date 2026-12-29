import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'
export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`ALTER TABLE platform_commercial.clients ADD COLUMN IF NOT EXISTS offer_snapshot jsonb`)
  await db.execute(sql`ALTER TABLE platform_commercial.clients DROP CONSTRAINT IF EXISTS clients_plan_check;
    ALTER TABLE platform_commercial.clients ADD CONSTRAINT clients_plan_check CHECK (plan IN ('basic','standard','export','growth','custom','pro','landing'))`)
}
export async function down(_args: MigrateDownArgs) {
  // Keep snapshots and landing records when rolling back application code.
}
