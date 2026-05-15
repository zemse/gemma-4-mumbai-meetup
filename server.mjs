import express from 'express';
import fs from 'fs';
import path from 'path';

const app = express();
const port = Number(process.env.PORT) || 3001;
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const MODEL_NAME = process.env.OLLAMA_MODEL || 'gemma4:e4b';

app.use(express.json({ limit: '50mb' }));

// Serve dist/ as static when it exists (production build). Do not serve public/.
if (fs.existsSync(path.resolve('dist'))) {
  app.use(express.static('dist'));
}

let sseClients = [];
let currentStatus = { state: 'initializing', message: 'Starting server...' };
let modelReady = false;
let activeModelName = MODEL_NAME;

app.get('/api/status-check', (req, res) => {
  res.json(currentStatus);
});

app.get('/api/status', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  res.write(`data: ${JSON.stringify(currentStatus)}\n\n`);
  sseClients.push(res);
  req.on('close', () => {
    sseClients = sseClients.filter(c => c !== res);
  });
});

function broadcastStatus(newStatus) {
  currentStatus = { ...currentStatus, ...newStatus };
  sseClients.forEach(c => c.write(`data: ${JSON.stringify(currentStatus)}\n\n`));
}

async function getCapabilities(name) {
  try {
    const r = await fetch(`${OLLAMA_URL}/api/show`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: name })
    });
    if (!r.ok) return [];
    const data = await r.json();
    return data.capabilities || [];
  } catch {
    return [];
  }
}

app.get('/api/models', async (req, res) => {
  try {
    const r = await fetch(`${OLLAMA_URL}/api/tags`);
    if (!r.ok) throw new Error(`Ollama returned ${r.status}`);
    const { models } = await r.json();

    const enriched = await Promise.all(
      models.map(async m => ({
        name: m.name,
        size: m.size,
        capabilities: await getCapabilities(m.name)
      }))
    );

    const visionModels = enriched.filter(m => m.capabilities.includes('vision'));

    res.json({
      default: activeModelName,
      models: visionModels.map(({ name, size }) => ({ name, size }))
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function checkOllama() {
  broadcastStatus({ state: 'loading', message: `Connecting to Ollama at ${OLLAMA_URL}...` });

  const tagsRes = await fetch(`${OLLAMA_URL}/api/tags`);
  if (!tagsRes.ok) throw new Error(`Ollama not reachable at ${OLLAMA_URL}`);
  const { models } = await tagsRes.json();

  let chosen = models.find(m => m.name === MODEL_NAME || m.name.startsWith(MODEL_NAME + ':'));

  // Fall back gracefully: pick the first vision-capable model if the configured one isn't installed.
  if (!chosen) {
    broadcastStatus({
      state: 'loading',
      message: `Model "${MODEL_NAME}" not found, searching for a vision-capable fallback...`
    });
    for (const m of models) {
      const caps = await getCapabilities(m.name);
      if (caps.includes('vision')) {
        chosen = m;
        break;
      }
    }
    if (!chosen) {
      const available = models.map(m => m.name).join(', ') || '(none)';
      throw new Error(`No vision-capable model found in Ollama. Available: ${available}`);
    }
  }

  activeModelName = chosen.name;

  broadcastStatus({ state: 'loading', message: `Warming up ${activeModelName}...` });
  await fetch(`${OLLAMA_URL}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: activeModelName, prompt: '', stream: false, keep_alive: '30m' })
  });

  console.log(`Connected to Ollama. Using model: ${activeModelName}`);
  modelReady = true;
  broadcastStatus({ state: 'ready', message: `Model ${activeModelName} is ready.` });
}

checkOllama().catch(err => {
  console.error('Startup error:', err.message);
  broadcastStatus({ state: 'error', message: `Error: ${err.message}` });
});

// ---------- Extraction ----------

const EXTRACTION_PROMPT = `You are a precise medical-report parser. The image contains a single page of a blood-test (pathology) report. Extract every measured test result from the page.

Respond with ONLY a single JSON object — no markdown fences, no commentary, no preamble, no trailing text. The object must match this schema exactly:

{
  "reportDate": "YYYY-MM-DD or null",
  "lab": "lab name or null",
  "tests": [
    {
      "name": "exact test name as printed",
      "value": <number or null>,
      "unit": "string or null",
      "refLow": <number or null>,
      "refHigh": <number or null>,
      "note": "any flag like H/L/Critical, else null"
    }
  ]
}

Example output for a sample row "Hemoglobin   13.5   g/dL   13.0 - 17.0   ":
{
  "reportDate": "2024-03-12",
  "lab": "Acme Diagnostics",
  "tests": [
    { "name": "Hemoglobin", "value": 13.5, "unit": "g/dL", "refLow": 13.0, "refHigh": 17.0, "note": null }
  ]
}

Rules:
- If a reference range is given as "X - Y", parse both bounds (refLow=X, refHigh=Y).
- If the range is "< X" or "Up to X", set refHigh=X and refLow=null.
- If the range is "> X", set refLow=X and refHigh=null.
- If a value is a non-numeric result (e.g. "Positive", "Negative", "Trace"), set value=null and put the text in "note".
- Skip header/footer text, patient info, doctor signatures, disclaimers — only return measured test results.
- "name" must be the test name exactly as printed (no canonicalization, preserve case and spacing).
- If reportDate or lab cannot be found on this page, set them to null.
- Output ONLY the JSON object. No markdown fences, no explanation.`;

function canonicalize(name) {
  if (!name || typeof name !== 'string') return '';
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseModelJSON(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let text = raw.trim();

  // Strip ```json ... ``` or ``` ... ``` fences if present.
  const fenceMatch = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    text = fenceMatch[1].trim();
  } else {
    // Also handle the case where fences are present but don't wrap the whole string.
    text = text.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
  }

  // Locate first { and last } and parse the slice.
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first === -1 || last === -1 || last <= first) return null;

  const slice = text.slice(first, last + 1);
  try {
    return JSON.parse(slice);
  } catch {
    return null;
  }
}

function coerceNumber(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const cleaned = v.replace(/,/g, '').trim();
    const n = parseFloat(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function normalizeTest(t) {
  if (!t || typeof t !== 'object') return null;
  const name = typeof t.name === 'string' ? t.name.trim() : '';
  if (!name) return null;
  return {
    name,
    canonical: canonicalize(name),
    value: coerceNumber(t.value),
    unit: typeof t.unit === 'string' && t.unit.trim() ? t.unit.trim() : null,
    refLow: coerceNumber(t.refLow),
    refHigh: coerceNumber(t.refHigh),
    note: typeof t.note === 'string' && t.note.trim() ? t.note.trim() : null
  };
}

async function extractFromImage(b64, model) {
  const stripped = b64.includes(',') ? b64.split(',')[1] : b64;

  const ollamaRes = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'user',
          content: EXTRACTION_PROMPT,
          images: [stripped]
        }
      ],
      stream: false,
      think: false,
      keep_alive: '30m',
      options: {
        temperature: 0,
        num_predict: 2048
      }
    })
  });

  if (!ollamaRes.ok) {
    const errText = await ollamaRes.text().catch(() => 'unknown');
    throw new Error(`Ollama returned ${ollamaRes.status}: ${errText}`);
  }

  const data = await ollamaRes.json();
  const raw = data?.message?.content ?? '';
  return raw;
}

app.post('/api/extract', async (req, res) => {
  const { imagesBase64, model } = req.body || {};
  const activeModel = model || activeModelName;

  if (!Array.isArray(imagesBase64) || imagesBase64.length === 0) {
    return res.status(400).json({ error: 'imagesBase64 must be a non-empty array' });
  }

  if (!modelReady) {
    return res.status(503).json({ error: 'Model is still loading. Please wait.' });
  }

  console.log(`\n[EXTRACT] Pages: ${imagesBase64.length} | Model: ${activeModel}`);

  const rawChunks = [];
  const allTests = [];
  let reportDate = null;
  let lab = null;

  try {
    for (let i = 0; i < imagesBase64.length; i++) {
      console.log(`  - page ${i + 1}/${imagesBase64.length}`);
      const raw = await extractFromImage(imagesBase64[i], activeModel);
      rawChunks.push(`--- page ${i + 1} ---\n${raw}`);

      const parsed = parseModelJSON(raw);
      if (!parsed) {
        console.warn(`    (page ${i + 1}) JSON parse failed`);
        continue;
      }

      if (!reportDate && typeof parsed.reportDate === 'string' && parsed.reportDate.trim()) {
        reportDate = parsed.reportDate.trim();
      }
      if (!lab && typeof parsed.lab === 'string' && parsed.lab.trim()) {
        lab = parsed.lab.trim();
      }

      if (Array.isArray(parsed.tests)) {
        for (const t of parsed.tests) {
          const norm = normalizeTest(t);
          if (norm) allTests.push(norm);
        }
      }
    }

    const combinedRaw = rawChunks.join('\n\n');

    if (allTests.length === 0) {
      // Don't crash — return raw text for debugging.
      return res.json({ tests: [], reportDate, lab, raw: combinedRaw });
    }

    console.log(`[EXTRACT] Done. Tests: ${allTests.length}, reportDate: ${reportDate}, lab: ${lab}`);
    res.json({ tests: allTests, reportDate, lab, raw: combinedRaw });
  } catch (err) {
    console.error('Extraction error:', err);
    res.status(500).json({
      error: err.message,
      tests: [],
      reportDate,
      lab,
      raw: rawChunks.join('\n\n')
    });
  }
});

app.listen(port, () => {
  console.log(`Server listening at http://localhost:${port}`);
});
