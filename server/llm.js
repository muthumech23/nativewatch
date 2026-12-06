// Admin-only "Draft details" helper. Claude Haiku writes a first draft of a species' details; an admin must review
// and approve it before the public sees it. Cost controls: one short request per draft, cached per species, and a
// monthly dollar cap that stops further calls.
import Anthropic from '@anthropic-ai/sdk';
import { config } from './config.js';
import { db, now } from './db.js';

db.exec(`
CREATE TABLE IF NOT EXISTS llm_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  month TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  usd REAL NOT NULL,
  species TEXT
);
CREATE TABLE IF NOT EXISTS llm_drafts (
  species_key TEXT PRIMARY KEY,
  draft TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`);

// Claude Haiku 5.5 list price per million tokens (prompts up to 100K tokens).
const PRICE = { in: 0.1, out: 0.5 };
const month = () => new Date().toISOString().slice(0, 7);

export const llmEnabled = () => Boolean(config.anthropicKey);

export function llmSpend() {
  const row = db.prepare('SELECT COALESCE(SUM(usd), 0) AS usd, COUNT(*) AS calls FROM llm_usage WHERE month = ?').get(month());
  return { enabled: llmEnabled(), model: config.llmModel, month: month(), usd: Number(row.usd.toFixed(4)), calls: row.calls, cap: config.llmMonthlyUsdCap };
}

const str = { type: 'string' };
const list = { type: 'array', items: str };
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['family', 'habitat', 'origin', 'introduced', 'identification', 'bestTiming', 'spread', 'impact', 'pros', 'cons', 'eradication', 'disposal', 'biodiversity'],
  properties: {
    family: str, habitat: str, origin: str, introduced: str, identification: str, bestTiming: str, spread: str, disposal: str, biodiversity: str,
    impact: list, pros: list, cons: list, eradication: list,
  },
};

const SYSTEM = `You write short, factual field-guide entries about invasive plants in northern Illinois for a school biodiversity app. Readers are volunteers and families.
Rules:
- Plain language, about an 8th-grade reading level. Be specific to the Chicago region where you can.
- Removal steps must be safe for non-experts using no major tools: hand pulling, loppers, garden gloves, bagging. Never recommend herbicide, burning, or power equipment; if a plant realistically needs those, say to contact the county forest preserve or a licensed professional.
- Disposal: say what to do so seeds do not spread (bag it; do not compost unless it is safe to).
- "pros" are honest, minor benefits people may notice (for example shade, or food for some birds); use an empty list if there are none.
- If you are unsure of a fact, leave it out rather than guess. An admin will review everything.`;

export class LlmError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

/** Draft the details for one species. Returns { draft, cached, spend }. */
export async function draftSpecies({ scientificName, commonName, county, force = false }) {
  if (!llmEnabled()) throw new LlmError('AI drafting is off. Set ANTHROPIC_API_KEY on the server to turn it on.', 503);
  const key = scientificName.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!force) {
    const hit = db.prepare('SELECT draft FROM llm_drafts WHERE species_key = ?').get(key);
    if (hit) return { draft: JSON.parse(hit.draft), cached: true, spend: llmSpend() };
  }
  const spend = llmSpend();
  if (spend.usd >= spend.cap) throw new LlmError(`The monthly AI budget ($${spend.cap}) is used up. It resets next month, or raise LLM_MONTHLY_USD_CAP.`, 429);

  const client = new Anthropic({ apiKey: config.anthropicKey, timeout: 60_000, maxRetries: 1 });
  let res;
  try {
    res = await client.messages.create({
      model: config.llmModel,
      max_tokens: 4000,
      system: SYSTEM,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: `Draft the entry for ${commonName ? `${commonName} (${scientificName})` : scientificName}, an invasive plant in ${county}.` }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new LlmError('The Anthropic API key was rejected.', 502);
    if (e instanceof Anthropic.RateLimitError) throw new LlmError('The AI service is busy. Try again in a minute.', 429);
    throw new LlmError('The AI service could not be reached. Try again.', 502);
  }
  const usd = (res.usage.input_tokens * PRICE.in + res.usage.output_tokens * PRICE.out) / 1e6;
  db.prepare('INSERT INTO llm_usage (at, month, model, input_tokens, output_tokens, usd, species) VALUES (?,?,?,?,?,?,?)').run(
    now(), month(), config.llmModel, res.usage.input_tokens, res.usage.output_tokens, usd, scientificName,
  );
  if (res.stop_reason === 'refusal') throw new LlmError('The AI declined to draft this one. Write it by hand.', 422);
  const text = res.content.find((b) => b.type === 'text')?.text;
  let draft;
  try {
    draft = JSON.parse(text ?? '');
  } catch {
    throw new LlmError('The AI reply was cut off. Try again.', 502);
  }
  db.prepare('INSERT OR REPLACE INTO llm_drafts (species_key, draft, created_at) VALUES (?,?,?)').run(key, JSON.stringify(draft), now());
  return { draft, cached: false, spend: llmSpend() };
}
