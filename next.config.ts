import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)
import { redirects } from './redirects'

const NEXT_PUBLIC_SERVER_URL =
  process.env.NEXT_PUBLIC_SERVER_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.__NEXT_PRIVATE_ORIGIN || 'http://localhost:3100')

// Cloudflare Quick Tunnels generate a new random subdomain every time. Allowing
// only one previous hostname makes the page render while blocking its client-side
// scripts on the next tunnel. The wildcard is limited to Cloudflare's temporary
// Quick Tunnel domain and applies only in local development.
const tunnelHost = process.env.NOVASITE_TUNNEL_HOST
const activeBuildDirectory = process.env.NOVASITE_BUILD_DIR || '.next'
const previousBuildDirectories = readdirSync(dirname, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && /^\.next[\w.-]*$/.test(entry.name) &&
    path.resolve(dirname, entry.name) !== path.resolve(dirname, activeBuildDirectory))
  .map(entry => './' + entry.name + '/**/*')

const nextConfig: NextConfig = {
  output: 'standalone',
  // Runtime data and previous builds must never enter the deployment trace.
  outputFileTracingExcludes: {
    '/*': [
      './.private/**/*', './.codex-runtime/**/*', ...previousBuildDirectories,
      './' + activeBuildDirectory + '/standalone/**/*', './' + activeBuildDirectory + '/cache/**/*',
      './.env*', './.git/**/*', './backups/**/*', './deploy/backups/**/*',
      './artifacts/**/*', './output/**/*', './playwright-report/**/*', './test-results/**/*',
      './docs/**/*', './tests/**/*', './deploy/**/*', './design-system/**/*', './integrations/**/*',
    ],
  },
  ...(process.env.NOVASITE_TSCONFIG_PATH ? { typescript: { tsconfigPath: process.env.NOVASITE_TSCONFIG_PATH } } : {}),
  // 256MiB videos plus multipart fields; match the media route and edge limit.
  experimental: { proxyClientMaxBodySize: 257 * 1024 * 1024 },
  serverExternalPackages: ['pdf-parse', 'mammoth', 'read-excel-file'],
  // Keep production verification isolated from an active local development server.
  distDir: activeBuildDirectory,
  allowedDevOrigins: ['localhost', '127.0.0.1', '*.trycloudflare.com', ...(tunnelHost ? [tunnelHost] : [])],
  // Temporarily required on Windows until Next.js fixes Turbopack Sass resolution.
  // See: https://github.com/vercel/next.js/issues/86431
  sassOptions: {
    loadPaths: ['./node_modules/@payloadcms/ui/dist/scss/'],
  },
  images: {
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
    qualities: [100],
    remotePatterns: [
      ...[NEXT_PUBLIC_SERVER_URL /* 'https://example.com' */].map((item) => {
        const url = new URL(item)

        return {
          hostname: url.hostname,
          protocol: url.protocol.replace(':', '') as 'http' | 'https',
        }
      }),
    ],
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  reactStrictMode: true,
  redirects,
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
