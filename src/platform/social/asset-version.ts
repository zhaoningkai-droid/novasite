import { randomUUID } from 'node:crypto'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { resolveSocialVideo, socialFileHash } from './media-file'
import { SocialError } from './plans'

type Pool = PostgresAdapter['pool']
type Version = {file_bytes:string | number | null; file_sha256:string | null}

export async function verifyAssetVersion(filename:string,version:Version) {
  if (!version.file_sha256 || !version.file_bytes)
    throw new SocialError('素材缺少版本信息，请重新选择云剪成片或上传原视频。',409)
  const resolved = await resolveSocialVideo(filename).catch(() => {
    throw new SocialError('视频文件不可用，请重新选择素材。',409)
  })
  if (resolved.bytes !== Number(version.file_bytes) ||
      await socialFileHash(resolved.file).catch(() => null) !== version.file_sha256)
    throw new SocialError('视频内容已变更，请重新选择云剪成片或上传原视频。',409)
  return resolved
}

export async function registerSocialAsset(pool:Pool,tenant:number,mediaId:number,
  projectId:string|null,revision:number|null,digest:string,bytes:number) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[
      tenant + ':social-asset:' + mediaId])
    if (projectId) {
      const clip = await client.query(`SELECT id FROM platform_video.projects
        WHERE tenant_id=$1 AND id=$2 AND status='approved' AND approved_revision=revision
        AND approved_revision=$3 AND deliverables->>'videoMediaId'=$4 FOR SHARE`,
        [tenant,projectId,revision,String(mediaId)])
      if (!clip.rowCount) throw new SocialError('云剪成片已更新或尚未终审，请刷新后重新选片。',409)
    } else {
      const source = await client.query(`SELECT 1 FROM platform_video.projects
        WHERE tenant_id=$1 AND deliverables->>'videoMediaId'=$2 LIMIT 1 FOR SHARE`,
        [tenant,String(mediaId)])
      if (source.rowCount) throw new SocialError('请从云剪成片中选择已终审的版本。',409)
    }
    const existing = await client.query(`SELECT id FROM platform_social.assets
      WHERE tenant_id=$1 AND media_id=$2 AND video_project_id IS NOT DISTINCT FROM $3::uuid
      AND approved_revision IS NOT DISTINCT FROM $4::integer AND file_sha256=$5 AND file_bytes=$6
      AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1 FOR SHARE`,
      [tenant,mediaId,projectId,revision,digest,bytes])
    const id = existing.rows[0]?.id || randomUUID()
    if (!existing.rowCount) await client.query(`INSERT INTO platform_social.assets
      (id,tenant_id,media_id,video_project_id,approved_revision,file_sha256,file_bytes)
      VALUES($1,$2,$3,$4,$5,$6,$7)`,[id,tenant,mediaId,projectId,revision,digest,bytes])
    await client.query('COMMIT')
    return id
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}
