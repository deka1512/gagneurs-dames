import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const wordpressUrl = process.env.NUXT_WORDPRESS_URL?.trim().replace(/\/$/, '')
const siteUrl = (process.env.NUXT_PUBLIC_SITE_URL || 'https://cga.bydeka.net').trim().replace(/\/$/, '')

if (!wordpressUrl) {
  throw new Error('NUXT_WORDPRESS_URL est obligatoire pour générer le site statique avec les contenus WordPress.')
}

const endpoint = new URL('/wp-json/wp/v2/posts', wordpressUrl)
const posts = []
let page = 1
let totalPages = 1

do {
  endpoint.search = new URLSearchParams({
    per_page: '100',
    page: String(page),
    _fields: 'slug,date,modified',
  }).toString()

  const response = await fetch(endpoint)
  if (!response.ok) {
    throw new Error(`WordPress a répondu HTTP ${response.status} sur ${endpoint.toString()}`)
  }

  const batch = await response.json()
  if (!Array.isArray(batch)) {
    throw new Error('La réponse WordPress ne contient pas une liste de publications valide.')
  }

  posts.push(...batch)
  totalPages = Number(response.headers.get('X-WP-TotalPages') || 1)
  page += 1
} while (page <= totalPages)

const articleSource = readFileSync(resolve('app/data/articles.ts'), 'utf8')
const articleSlugs = [...articleSource.matchAll(/slug:\s*'([^']+)'/g)].map((match) => match[1])
const staticRoutes = [
  '/',
  '/eglise',
  '/contact',
  '/rendez-vous',
  '/actualites',
  '/predications',
  '/articles',
]
const editorialRoutes = posts.flatMap((post) => [
  `/actualites/${encodeURIComponent(post.slug)}`,
  `/predications/${encodeURIComponent(post.slug)}`,
])
const articleRoutes = articleSlugs.map((slug) => `/articles/${encodeURIComponent(slug)}`)
const routes = [...new Set([...staticRoutes, ...editorialRoutes, ...articleRoutes])]

const xmlEscape = (value) => value
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&apos;')

const lastModifiedByPath = new Map()
for (const post of posts) {
  const lastmod = post.modified || post.date
  if (!lastmod) continue
  lastModifiedByPath.set(`/actualites/${encodeURIComponent(post.slug)}`, lastmod)
  lastModifiedByPath.set(`/predications/${encodeURIComponent(post.slug)}`, lastmod)
}

const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...routes.map((route) => {
    const lastmod = lastModifiedByPath.get(route)
    return [
      '  <url>',
      `    <loc>${xmlEscape(new URL(route, siteUrl).toString())}</loc>`,
      ...(lastmod ? [`    <lastmod>${new Date(lastmod).toISOString().slice(0, 10)}</lastmod>`] : []),
      '  </url>',
    ].join('\n')
  }),
  '</urlset>',
  '',
].join('\n')

console.log(`WordPress : ${posts.length} publications récupérées.`)
console.log(`Prérendu : ${routes.length} routes éditoriales et institutionnelles.`)
console.log(`Sitemap : ${siteUrl}/sitemap.xml`)

const result = spawnSync('npx', ['nuxt', 'generate'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: {
    ...process.env,
    NUXT_PRERENDER_ROUTES: routes.join(','),
    NUXT_WORDPRESS_URL: wordpressUrl,
    NUXT_PUBLIC_SITE_URL: siteUrl,
  },
})

if (result.error) throw result.error
if (result.status !== 0) process.exit(result.status || 1)

const missingRoutes = routes.filter((route) => {
  const relativePath = route === '/' ? 'index.html' : `${decodeURIComponent(route.slice(1))}/index.html`
  return !existsSync(resolve('.output/public', relativePath))
})

if (missingRoutes.length) {
  console.error('Routes non générées :', missingRoutes.join(', '))
  process.exit(1)
}

writeFileSync(resolve('.output/public/sitemap.xml'), sitemap)
writeFileSync(
  resolve('.output/public/robots.txt'),
  `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`,
)

if (!existsSync(resolve('.output/public/robots.txt')) || !existsSync(resolve('.output/public/sitemap.xml'))) {
  throw new Error('Les fichiers robots.txt et sitemap.xml doivent être présents dans .output/public.')
}

console.log(`Vérification SSG réussie : ${routes.length} routes générées.`)
