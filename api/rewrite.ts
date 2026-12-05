import { rewriteHeadline } from '../src/features/rewrite/rewrite.js'

// Vercel serverless function: POST /api/rewrite
// Auth: "Authorization: Bearer <HEADLINEFIX_API_KEY>" (server-only env var).
// Body: { "headline": string, "audience"?: string }
// 200:  { "rewrites": [{ id, label, text }] }

declare const process: { env: Record<string, string | undefined> }

const MAX_LEN = 300

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })

async function sameSecret(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder()
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ])
  const x = new Uint8Array(ha)
  const y = new Uint8Array(hb)
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i]
  return diff === 0
}

export async function POST(request: Request): Promise<Response> {
  const expected = process.env.HEADLINEFIX_API_KEY
  if (!expected) return json(503, { error: 'API not configured' })

  const auth = request.headers.get('authorization') ?? ''
  const given = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
  if (!given || !(await sameSecret(given, expected))) {
    return json(401, { error: 'Invalid or missing API key' })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return json(400, { error: 'Body must be JSON' })
  }
  const { headline, audience } = (body ?? {}) as { headline?: unknown; audience?: unknown }
  if (typeof headline !== 'string' || !headline.trim()) {
    return json(400, { error: '"headline" is required' })
  }
  if (audience !== undefined && typeof audience !== 'string') {
    return json(400, { error: '"audience" must be a string' })
  }
  if (headline.length > MAX_LEN || (audience?.length ?? 0) > MAX_LEN) {
    return json(400, { error: `Fields are limited to ${MAX_LEN} characters` })
  }

  const rewrites = rewriteHeadline(headline, audience ?? '')
  if (!rewrites.length) return json(400, { error: 'Headline has no usable text' })
  return json(200, { rewrites })
}
