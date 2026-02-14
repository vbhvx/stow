import type { MetadataRoute } from 'next'
import { DOC_PAGES } from '@/lib/docs/pages'

const base = () => (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '')

// Public marketing routes only. Never /app, /account or /api.
export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ['/', '/explore', '/pricing', '/about', '/contact', '/docs', '/docs/api', ...DOC_PAGES.map((p) => `/docs/${p.slug}`), '/signup', '/login']
  return paths.map((path) => ({ url: `${base()}${path}`, changeFrequency: path === '/' ? 'weekly' : 'monthly', priority: path === '/' ? 1 : path.startsWith('/docs') ? 0.6 : 0.8 }))
}
