import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'
import { socialIntegritySQL } from '../platform/social/integrity-schema'
export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`SET LOCAL lock_timeout = '10s'`)
  await db.execute(sql.raw(socialIntegritySQL))
}
export async function down(_args: MigrateDownArgs) {
  // Preserve integrity evidence on downgrade.
}
