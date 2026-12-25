import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'
export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`ALTER TYPE public.enum_users_roles ADD VALUE IF NOT EXISTS 'customer'`)
}
export async function down(_args: MigrateDownArgs) {
  // PostgreSQL enum values are retained to preserve existing accounts.
}
