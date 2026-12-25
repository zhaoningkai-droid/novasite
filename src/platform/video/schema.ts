/**
 * 隔离的 platform_video 数据库 Schema（遵循 platform_geo 规范，零修改任何 public 客户业务表）
 */

export const platformVideoSchemaSQL = `
  CREATE SCHEMA IF NOT EXISTS platform_video;

  CREATE TABLE IF NOT EXISTS platform_video.tenant_settings (
    tenant_id integer PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
    source_dir varchar(1024) NOT NULL DEFAULT '',
    verified_facts jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(verified_facts) = 'array'),
    default_max_budget_cny numeric(10,2) NOT NULL DEFAULT 2.00 CHECK (default_max_budget_cny >= 0),
    allow_paid_image_fallback boolean NOT NULL DEFAULT false,
    catalog_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(catalog_snapshot) = 'object'),
    default_style_spec jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(default_style_spec) = 'object'),
    default_audio_spec jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(default_audio_spec) = 'object'),
    image_ai_config jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(image_ai_config) = 'object'),
    saved_presets jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(saved_presets) = 'array'),
    custom_bgm_tracks jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(custom_bgm_tracks) = 'array'),
    updated_by integer,
    updated_at timestamptz NOT NULL DEFAULT now()
  );

  ALTER TABLE platform_video.tenant_settings
    ADD COLUMN IF NOT EXISTS default_style_spec jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS default_audio_spec jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS image_ai_config jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS saved_presets jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS custom_bgm_tracks jsonb NOT NULL DEFAULT '[]'::jsonb;

  CREATE TABLE IF NOT EXISTS platform_video.projects (
    id uuid PRIMARY KEY,
    tenant_id integer NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    job_code varchar(80) NOT NULL,
    title varchar(200) NOT NULL,
    short_title varchar(120) NOT NULL DEFAULT '',
    topic_prompt text NOT NULL,
    target_audience varchar(200) NOT NULL DEFAULT '',
    product_ids jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(product_ids) = 'array'),
    uploaded_media_ids jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(uploaded_media_ids) = 'array'),
    status varchar(40) NOT NULL DEFAULT 'queued',
    queued_action varchar(40),
    force_shot_id varchar(40),
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    approved_revision integer,
    approved_by integer,
    approved_at timestamptz,
    max_budget_cny numeric(10,2) NOT NULL DEFAULT 2.00 CHECK (max_budget_cny >= 0),
    spent_cny numeric(10,4) NOT NULL DEFAULT 0 CHECK (spent_cny >= 0),
    allow_paid_images boolean NOT NULL DEFAULT false,
    require_storyboard_review boolean NOT NULL DEFAULT false,
    require_final_review boolean NOT NULL DEFAULT true,
    manifest jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(manifest) = 'object'),
    workflow_state jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(workflow_state) = 'object'),
    deliverables jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(deliverables) = 'object'),
    creative_brief jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(creative_brief) = 'object'),
    style_spec jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(style_spec) = 'object'),
    audio_spec jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(audio_spec) = 'object'),
    lease_owner varchar(120),
    lease_until timestamptz,
    worker_node varchar(120),
    last_error text,
    created_by integer NOT NULL,
    updated_by integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT video_project_tenant_id UNIQUE(tenant_id, id),
    CONSTRAINT video_project_tenant_job_code UNIQUE(tenant_id, job_code)
  );

  ALTER TABLE platform_video.projects
    ADD COLUMN IF NOT EXISTS creative_brief jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS style_spec jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS audio_spec jsonb NOT NULL DEFAULT '{}'::jsonb;

  CREATE INDEX IF NOT EXISTS idx_video_projects_tenant_updated
    ON platform_video.projects(tenant_id, updated_at DESC, id);

  CREATE INDEX IF NOT EXISTS idx_video_projects_queue
    ON platform_video.projects(status, lease_until, created_at);

  CREATE TABLE IF NOT EXISTS platform_video.project_revisions (
    tenant_id integer NOT NULL,
    project_id uuid NOT NULL,
    revision integer NOT NULL,
    manifest jsonb NOT NULL,
    note varchar(300) NOT NULL DEFAULT '',
    actor_id integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(tenant_id, project_id, revision),
    FOREIGN KEY(tenant_id, project_id)
      REFERENCES platform_video.projects(tenant_id, id) ON DELETE CASCADE
  );
`
