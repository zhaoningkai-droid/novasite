/** Run only in an explicitly approved migration window. */
export const socialSchemaSQL = `
CREATE SCHEMA IF NOT EXISTS platform_social;
CREATE TABLE IF NOT EXISTS platform_social.accounts (
 id uuid PRIMARY KEY, tenant_id integer NOT NULL REFERENCES public.tenants(id),
 platform text NOT NULL CHECK(platform IN ('douyin','kuaishou','xiaohongshu','wechat','facebook','instagram','tiktok','youtube')),
 external_id text NOT NULL, nickname text NOT NULL, credential_ref text NOT NULL,
 state text NOT NULL CHECK(state IN ('connected','expired','disabled')),
 updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(tenant_id,id)
);
CREATE UNIQUE INDEX IF NOT EXISTS social_active_platform ON platform_social.accounts(tenant_id,platform) WHERE state <> 'disabled';
CREATE TABLE IF NOT EXISTS platform_social.assets (
 id uuid PRIMARY KEY, tenant_id integer NOT NULL REFERENCES public.tenants(id),
 media_id integer NOT NULL, video_project_id uuid, approved_revision integer,
 deleted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(tenant_id,id)
);
CREATE TABLE IF NOT EXISTS platform_social.plans (
 id uuid PRIMARY KEY, tenant_id integer NOT NULL REFERENCES public.tenants(id),
 request_key uuid NOT NULL, name text NOT NULL, caption text NOT NULL,
 asset_id uuid NOT NULL, publish_at timestamptz NOT NULL,
 state text NOT NULL CHECK(state IN ('draft','enabled','closed','completed','cancelled')),
 actor_id integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,id), UNIQUE(tenant_id,request_key),
 FOREIGN KEY(tenant_id,asset_id) REFERENCES platform_social.assets(tenant_id,id)
);
CREATE TABLE IF NOT EXISTS platform_social.targets (
 id uuid PRIMARY KEY, tenant_id integer NOT NULL, plan_id uuid NOT NULL, account_id uuid NOT NULL,
 state text NOT NULL CHECK(state IN ('waiting','running','unknown','published','failed','cancelled')),
 attempts integer NOT NULL DEFAULT 0, next_at timestamptz NOT NULL, lease_until timestamptz,
 lease_owner uuid, external_job text, work_url text, error text, updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,plan_id,account_id),
 FOREIGN KEY(tenant_id,plan_id) REFERENCES platform_social.plans(tenant_id,id),
 FOREIGN KEY(tenant_id,account_id) REFERENCES platform_social.accounts(tenant_id,id)
);
CREATE UNIQUE INDEX IF NOT EXISTS social_one_running_account ON platform_social.targets(tenant_id,account_id) WHERE state='running';
CREATE INDEX IF NOT EXISTS social_due ON platform_social.targets(state,next_at);
CREATE TABLE IF NOT EXISTS platform_social.events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, tenant_id integer NOT NULL, target_id uuid NOT NULL REFERENCES platform_social.targets(id),
 actor_id integer, event text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
`
