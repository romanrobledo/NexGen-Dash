import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export default defineConfig(({ mode }) => {
  // Pull every key from .env / .env.local into process.env so Vercel-style
  // handlers in /api/* can read backend secrets (GHL_PROXY_API_KEY,
  // GHL_LOCATION_ID, GHL_PIT, GHL_NOTIFY_WEBHOOK_URL, ...). Vite's own
  // client exposure only covers VITE_* prefixed vars; backend code needs
  // the rest on process.env. Do NOT ship this expansion to the client.
  const env = loadEnv(mode, process.cwd(), '')
  for (const [k, v] of Object.entries(env)) {
    if (process.env[k] === undefined) process.env[k] = v
  }

  return {
    plugins: [react(), tailwindcss(), vercelApiDev()],
  }
})

/**
 * Dev-only shim that routes /api/<name>[/...] to api/<name>.js in the
 * repo root, invoking the file's default export with a Vercel-ish
 * (req, res) pair. Exists because `vite dev` serves files from the
 * project root as static assets by default — a browser fetch to
 * /api/ghl was returning the handler's source code with
 * content-type: text/javascript, which blew up r.json() on the Notify
 * page. In production on Vercel the /api directory is executed by
 * Vercel's runtime, so this plugin is a no-op there (configureServer
 * only runs under `vite dev`, not `vite build`).
 */
function vercelApiDev() {
  return {
    name: 'vercel-api-dev',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith('/api/')) return next()

        const url = new URL(req.url, 'http://localhost')
        // Strip leading /api/ and any trailing slash. Nested files
        // (/api/foo/bar → api/foo/bar.js) work the same way.
        const route = url.pathname.replace(/^\/api\//, '').replace(/\/+$/, '')
        const file = resolve(process.cwd(), 'api', `${route}.js`)
        if (!existsSync(file)) return next()

        let mod
        try {
          mod = await server.ssrLoadModule(pathToFileURL(file).href)
        } catch (e) {
          res.statusCode = 500
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify({ error: `vite-api: failed to load api/${route}.js — ${e.message}` }))
          return
        }

        const handler = mod.default
        if (typeof handler !== 'function') {
          res.statusCode = 500
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify({ error: `vite-api: api/${route}.js has no default handler export` }))
          return
        }

        // Collect request body for methods that carry one. Vercel auto-
        // parses JSON into req.body; mirror that convenience here.
        let raw = ''
        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
          for await (const chunk of req) raw += chunk
        }
        req.query = Object.fromEntries(url.searchParams.entries())
        if (raw) {
          const ct = req.headers['content-type'] || ''
          if (ct.includes('application/json')) {
            try { req.body = JSON.parse(raw) } catch { req.body = raw }
          } else {
            req.body = raw
          }
        }

        // Node's http.ServerResponse already has writeHead/end — add the
        // Vercel-ish sugar handlers expect (res.status().json(...)).
        res.status = (code) => { res.statusCode = code; return res }
        res.json = (obj) => {
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify(obj))
          return res
        }
        res.send = (data) => {
          if (data !== null && typeof data === 'object') return res.json(data)
          res.end(data == null ? '' : String(data))
          return res
        }

        try {
          await handler(req, res)
        } catch (e) {
          if (!res.headersSent) {
            res.statusCode = 500
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify({ error: e.message || String(e) }))
          }
        }
      })
    },
  }
}
