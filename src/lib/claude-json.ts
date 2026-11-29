import 'server-only'
import Anthropic from '@anthropic-ai/sdk'

// One way of asking Claude about photos and getting a checked JSON answer back.
//
// Uses structured outputs (output_config.format), which every current model
// supports. The earlier approach, forcing a tool call with tool_choice, is
// rejected by Claude Sonnet 5.5. Sampling settings (temperature and so on)
// are rejected by current models too, so none are sent.

export type ClaudeAnswer = {
  /** The parsed answer, or null when Claude gave none (refused, cut off, or not JSON). */
  data: Record<string, unknown> | null
  model: string
  inputTokens: number
  outputTokens: number
}

export async function askAboutPhotos(request: {
  model: string
  /** How hard the model thinks before answering. Lower is cheaper and faster. */
  effort: 'low' | 'medium' | 'high'
  /** Room for the answer and any thinking before it. */
  maxTokens: number
  /** JSON Schema of the answer: every object needs additionalProperties false, and no min/max or length limits. */
  schema: Record<string, unknown>
  prompt: string
  photos: File[]
}): Promise<ClaudeAnswer> {
  const client = new Anthropic() // reads ANTHROPIC_API_KEY
  const images = await Promise.all(
    request.photos.map(async (file) => ({
      type: 'image' as const,
      source: {
        type: 'base64' as const,
        media_type: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
        data: Buffer.from(await file.arrayBuffer()).toString('base64'),
      },
    })),
  )
  const message = await client.messages.create({
    model: request.model,
    max_tokens: request.maxTokens,
    output_config: { effort: request.effort, format: { type: 'json_schema', schema: request.schema } },
    messages: [{ role: 'user', content: [...images, { type: 'text', text: request.prompt }] }],
  })

  // The answer is the text block. Thinking blocks may come before it, so pick by type, not position.
  const text = message.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('')
  let data: Record<string, unknown> | null = null
  if (message.stop_reason === 'end_turn' && text) {
    try {
      const parsed: unknown = JSON.parse(text)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) data = parsed as Record<string, unknown>
    } catch {
      data = null
    }
  }
  return { data, model: request.model, inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens }
}

/** A value that may be missing, for a schema where every field is required. */
export const orNull = (type: 'string' | 'integer' | 'number', description: string) => ({ type: [type, 'null'], description })
