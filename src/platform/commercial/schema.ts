export const commercialSQL = `
CREATE SCHEMA IF NOT EXISTS platform_commercial;
CREATE TABLE IF NOT EXISTS platform_commercial.settings (
 id integer PRIMARY KEY CHECK(id=1), brand_name text NOT NULL DEFAULT '企业网站模板展示中心',
 contact_text text NOT NULL DEFAULT '', logo_id uuid, show_prices boolean NOT NULL DEFAULT false,
 basic_price_fen integer NOT NULL DEFAULT 26900, pro_price_fen integer NOT NULL DEFAULT 98000,
 pro_description text NOT NULL DEFAULT '按参考网站定制', plans_config jsonb,
 contact_qr_asset_id uuid, taobao_url text NOT NULL DEFAULT '', revision integer NOT NULL DEFAULT 1
);
INSERT INTO platform_commercial.settings(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS platform_commercial.assets (
 id uuid PRIMARY KEY, mime text NOT NULL, bytes bytea NOT NULL, approved boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS platform_commercial.catalog (
 id uuid PRIMARY KEY, template_id integer NOT NULL UNIQUE REFERENCES public.templates(id),
 template_key text NOT NULL UNIQUE, code char(3) NOT NULL UNIQUE CHECK(code ~ '^[0-9]{3}$'),
 display_name text NOT NULL, category text NOT NULL, summary text NOT NULL DEFAULT '',
 cover_id uuid REFERENCES platform_commercial.assets(id), locale text NOT NULL DEFAULT 'zh',
 featured boolean NOT NULL DEFAULT false, sort_order integer NOT NULL DEFAULT 0,
 visible boolean NOT NULL DEFAULT false, reviewed_at timestamptz, revision integer NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS platform_commercial.clients (
 tenant_id integer PRIMARY KEY REFERENCES public.tenants(id), contact_name text NOT NULL DEFAULT '',
 contact_method text NOT NULL DEFAULT '', source text NOT NULL DEFAULT '', plan text NOT NULL CHECK(plan IN ('basic','standard','export','growth','custom','pro')),
 deal_fen integer NOT NULL DEFAULT 0 CHECK(deal_fen>=0), project_stage text NOT NULL DEFAULT 'preparing',
 internal_note text NOT NULL DEFAULT '', start_on date, end_on date, delivered_on date,
 lifecycle_enabled boolean NOT NULL DEFAULT false, pause_reason text, previous_status text,
 notification_email text, notification_confirmed_at timestamptz,
 modules jsonb NOT NULL DEFAULT '["website"]'::jsonb,
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(end_on IS NULL OR start_on IS NULL OR end_on>=start_on)
);
CREATE TABLE IF NOT EXISTS platform_commercial.receipts (
 id uuid PRIMARY KEY, tenant_id integer NOT NULL REFERENCES platform_commercial.clients(tenant_id),
 kind text NOT NULL CHECK(kind IN ('build','renewal','addon','reversal')), amount_fen integer NOT NULL CHECK(amount_fen>0),
 paid_at date NOT NULL, actor_id integer NOT NULL, request_id uuid NOT NULL UNIQUE,
 reversal_of uuid UNIQUE REFERENCES platform_commercial.receipts(id), created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((kind='reversal')=(reversal_of IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS platform_commercial.provision (
 request_id uuid PRIMARY KEY, digest text NOT NULL, tenant_id integer REFERENCES public.tenants(id),
 user_id integer REFERENCES public.users(id), stage text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS platform_commercial.invites (
 id uuid PRIMARY KEY, tenant_id integer NOT NULL REFERENCES public.tenants(id), user_id integer NOT NULL REFERENCES public.users(id),
 token_digest text NOT NULL UNIQUE, expires_at timestamptz NOT NULL, used_at timestamptz, revoked_at timestamptz
);
CREATE TABLE IF NOT EXISTS platform_commercial.domains (
 hostname text PRIMARY KEY, tenant_id integer NOT NULL REFERENCES public.tenants(id),
 kind text NOT NULL CHECK(kind IN ('primary','alias')), state text NOT NULL CHECK(state IN ('pending','verified','active','disabled')),
 verified_at timestamptz, last_error text, verification_token text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS commercial_primary_domain ON platform_commercial.domains(tenant_id) WHERE kind='primary' AND state='active';
CREATE TABLE IF NOT EXISTS platform_commercial.search_connections (
 tenant_id integer PRIMARY KEY REFERENCES public.tenants(id), property_url text NOT NULL, credential_ref text NOT NULL, verified_at timestamptz
);
CREATE TABLE IF NOT EXISTS platform_commercial.submissions (
 id uuid PRIMARY KEY, tenant_id integer NOT NULL REFERENCES public.tenants(id), sitemap_url text NOT NULL,
 status text NOT NULL CHECK(status IN ('queued','submitted','failed','unknown')), submitted_at timestamptz NOT NULL DEFAULT now(), error_summary text
);
CREATE TABLE IF NOT EXISTS platform_commercial.events (
 id uuid PRIMARY KEY, tenant_id integer NOT NULL REFERENCES platform_commercial.clients(tenant_id), event_type text NOT NULL,
 end_on date NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(), actor_id integer,
 UNIQUE(tenant_id,event_type,end_on)
);
`
