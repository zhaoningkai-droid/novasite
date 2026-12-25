import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'
import { socialSchemaSQL } from '../platform/social/schema'

export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`SET LOCAL lock_timeout = '10s'`)
  await db.execute(sql.raw(socialSchemaSQL))
}

export async function down(_args: MigrateDownArgs) {
  // 社媒记录和外部发布无法自动撤销。降级保留数据，按经批准的方案处理。
}
