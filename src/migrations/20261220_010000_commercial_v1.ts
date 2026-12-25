import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'
import { commercialSQL } from '../platform/commercial/schema'
export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`SET LOCAL lock_timeout = '10s'`)
  await db.execute(sql.raw(commercialSQL))
}
export async function down(_args: MigrateDownArgs) {
  // Preserve commercial records, receipts and invitations on downgrade.
}
