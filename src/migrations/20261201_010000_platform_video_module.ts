import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'
import { platformVideoSchemaSQL } from '../platform/video/schema'

export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`SET LOCAL lock_timeout = '10s'`)
  await db.execute(sql.raw(platformVideoSchemaSQL))
}

export async function down(_args: MigrateDownArgs) {
  // 保留客户视频项目与审计记录，降级时不自动删除业务数据表
}
