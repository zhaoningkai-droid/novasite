/** Separate additive migration. Existing assets without a digest cannot be published. */
export const socialIntegritySQL = `
ALTER TABLE platform_social.assets ADD COLUMN IF NOT EXISTS file_sha256 text;
ALTER TABLE platform_social.assets ADD COLUMN IF NOT EXISTS file_bytes bigint;
`
