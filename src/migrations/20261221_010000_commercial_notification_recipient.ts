import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`ALTER TABLE platform_commercial.clients
    ADD COLUMN IF NOT EXISTS notification_email text,
    ADD COLUMN IF NOT EXISTS notification_confirmed_at timestamptz`)
}
export async function down(_args: MigrateDownArgs) {
  // Retain the confirmed destination during rollback; never destroy customer configuration.
}
