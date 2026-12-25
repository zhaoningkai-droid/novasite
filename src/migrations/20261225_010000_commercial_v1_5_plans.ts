import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`
    DO $$
    DECLARE cname text;
    BEGIN
      SELECT conname INTO cname FROM pg_constraint
      WHERE conrelid = 'platform_commercial.clients'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) LIKE '%plan%';
      IF cname IS NOT NULL THEN
        EXECUTE format('ALTER TABLE platform_commercial.clients DROP CONSTRAINT %I', cname);
      END IF;
      ALTER TABLE platform_commercial.clients
        ADD CONSTRAINT clients_plan_check CHECK (plan IN ('basic','standard','export','growth','custom','pro'));
    END $$;
  `)

  await db.execute(sql`
    DO $$
    DECLARE cname text;
    BEGIN
      SELECT conname INTO cname FROM pg_constraint
      WHERE conrelid = 'platform_commercial.receipts'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) LIKE '%kind%';
      IF cname IS NOT NULL THEN
        EXECUTE format('ALTER TABLE platform_commercial.receipts DROP CONSTRAINT %I', cname);
      END IF;
      ALTER TABLE platform_commercial.receipts
        ADD CONSTRAINT receipts_kind_check CHECK (kind IN ('build','renewal','addon','reversal'));
    END $$;
  `)

  await db.execute(sql`
    ALTER TABLE platform_commercial.settings
      ADD COLUMN IF NOT EXISTS plans_config jsonb,
      ADD COLUMN IF NOT EXISTS contact_qr_asset_id uuid,
      ADD COLUMN IF NOT EXISTS taobao_url text NOT NULL DEFAULT ''
  `)
}

export async function down(_args: MigrateDownArgs) {
  // Retain commercial V1.5 plan and addon records during rollback to avoid data loss.
}
