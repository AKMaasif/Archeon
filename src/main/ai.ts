import Anthropic from '@anthropic-ai/sdk'
import type { AIResult } from '../shared/api'
import { getApiKey, getSettings } from './settings'

/**
 * AI service. Runs in the main process so the API key never reaches the renderer.
 * The model only ever returns structured data (commands or candidate edits); the
 * renderer validates it against the schema and verifies every edit geometrically
 * before anything is shown to the engineer.
 */

const COMMAND_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['action'],
  properties: {
    action: {
      type: 'string',
      enum: ['select', 'isolate', 'hide', 'show_all', 'zoom', 'run_clash', 'show_clashes', 'move', 'set_property', 'quantities', 'report', 'view', 'unknown']
    },
    filter: { $ref: '#/$defs/filter' },
    a: { $ref: '#/$defs/filter' },
    b: { $ref: '#/$defs/filter' },
    delta: { type: 'array', items: { type: 'number' }, description: 'Metres [x, y, z]; z is up' },
    property: { type: 'string', enum: ['material', 'system', 'name'] },
    value: { type: 'string' },
    language: { type: 'string', enum: ['en', 'ar'] },
    view: { type: 'string', enum: ['top', 'front', 'right', 'iso'] }
  },
  $defs: {
    filter: {
      type: 'object',
      additionalProperties: false,
      properties: {
        categories: { type: 'array', items: { type: 'string', enum: ['wall', 'slab', 'column', 'beam', 'pipe', 'duct', 'tray', 'equipment', 'generic'] } },
        system: { type: 'string' },
        level: { type: 'string', description: 'Level id' },
        tags: { type: 'array', items: { type: 'string' } }
      }
    }
  }
} as const

const PROPOSAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['proposals'],
  properties: {
    proposals: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['summary', 'rationale', 'edits'],
        properties: {
          summary: { type: 'string' },
          rationale: { type: 'string' },
          edits: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['op', 'elementId'],
              properties: {
                op: { type: 'string', enum: ['move', 'reroute', 'resize'] },
                elementId: { type: 'string' },
                delta: { type: 'array', items: { type: 'number' }, description: 'move: metres [x,y,z]' },
                around: { type: 'string', description: 'reroute: id of the obstacle' },
                offset: { type: 'array', items: { type: 'number' }, description: 'reroute: metres [x,y,z] for the bypass' },
                diameter: { type: 'number', description: 'resize round: outside diameter in metres' },
                width: { type: 'number', description: 'resize rectangular: metres' },
                height: { type: 'number', description: 'resize rectangular: metres' }
              }
            }
          }
        }
      }
    }
  }
} as const

const COMMAND_SYSTEM = `You translate an engineer's request, written in English or Arabic, into one command for a BIM coordination app.
Return only the JSON object the schema allows. Use action "unknown" if the request does not map to a command.
Element tags (like CHW-01, SA-01) and system names are never translated: copy them exactly as they appear in the project context.
Levels are referred to by id from the context. Distances are metres; "up" is +z. Do not invent tags.`

const PROPOSE_SYSTEM = `You are the proposal step of a propose → verify → decide loop for MEP clash resolution.
You receive one clash group, nearby elements with bounding boxes (metres, z up), levels and clearance rules.
Suggest up to 3 small, buildable candidate fixes using only these edits:
- move: rigidly translate a movable element by delta [x,y,z]
- reroute: replace a straight run with a local bypass around the obstacle id, offset [x,y,z]
- resize: change the profile of a pipe (diameter) or duct/tray (width, height)
Never change elements whose "movable" is false. Prefer the fewest changed elements and the smallest movement that clears every clash in the group plus the required clearance.
A geometry engine will verify every candidate; if feedback lists failures from a previous round, fix those specific problems.`

function client(): Anthropic {
  const apiKey = getApiKey()
  if (!apiKey) throw new Error('No API key set. Add one in Settings → AI assistant.')
  return new Anthropic({ apiKey })
}

async function claudeJSON(system: string, user: string, schema: object): Promise<unknown> {
  const s = getSettings()
  const res = await client().beta.messages.create({
    model: s.model || 'claude-opus-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    messages: [{ role: 'user', content: user }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: schema as Record<string, unknown> } }
  })
  if (res.stop_reason === 'refusal') throw new Error('The model declined this request.')
  if (res.stop_reason === 'max_tokens') throw new Error('The model response was cut off.')
  const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
  return JSON.parse(text)
}

async function claudeText(system: string, user: string): Promise<string> {
  const s = getSettings()
  const stream = client().beta.messages.stream({
    model: s.model || 'claude-opus-5-5',
    max_tokens: 32000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    messages: [{ role: 'user', content: user }],
    output_config: { effort: 'medium' }
  })
  const res = await stream.finalMessage()
  if (res.stop_reason === 'refusal') throw new Error('The model declined this request.')
  return res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
}

/** Local open-weight model through Ollama's native chat API (on-premises option). */
async function ollama(system: string, user: string, schema?: object): Promise<string> {
  const s = getSettings()
  const r = await fetch(`${s.ollamaUrl.replace(/\/$/, '')}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: s.ollamaModel,
      stream: false,
      format: schema,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ]
    })
  })
  if (!r.ok) throw new Error(`Ollama returned ${r.status}`)
  const j = (await r.json()) as { message?: { content?: string } }
  return j.message?.content ?? ''
}

async function json(system: string, user: string, schema: object): Promise<unknown> {
  const p = getSettings().provider
  if (p === 'anthropic') return claudeJSON(system, user, schema)
  if (p === 'ollama') return JSON.parse(await ollama(system, user, schema))
  throw new Error('offline')
}

const wrap = async <T>(fn: () => Promise<T>): Promise<AIResult<T>> => {
  try {
    return { ok: true, data: await fn() }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}

export const aiCommand = (text: string, context: unknown) =>
  wrap(() => json(COMMAND_SYSTEM, `Project context:\n${JSON.stringify(context)}\n\nRequest:\n${text}`, COMMAND_SCHEMA))

export const aiPropose = (context: unknown, feedback: unknown) =>
  wrap(() =>
    json(
      PROPOSE_SYSTEM,
      `Clash group and surroundings:\n${JSON.stringify(context)}\n\nFeedback from verification of earlier candidates:\n${JSON.stringify(feedback ?? [])}`,
      PROPOSAL_SCHEMA
    )
  )

export const aiReport = (facts: unknown, language: 'en' | 'ar') =>
  wrap(async () => {
    const system = `You write short, factual coordination reports for engineering project teams. Use only the facts given; do not invent numbers. Keep element tags and system names exactly as given. Write in ${language === 'ar' ? 'Modern Standard Arabic' : 'English'} using Markdown headings and short paragraphs.`
    const user = `Facts (JSON):\n${JSON.stringify(facts)}`
    const p = getSettings().provider
    if (p === 'anthropic') return claudeText(system, user)
    if (p === 'ollama') return ollama(system, user)
    throw new Error('offline')
  })
