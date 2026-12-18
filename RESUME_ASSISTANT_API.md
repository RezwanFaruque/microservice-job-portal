# Resume Assistant API

RAG-based resume suggestions. The service retrieves resume-writing guidance, then asks the configured chat model for rewrites that stay inside the facts already on the resume.

| Service | Base URL |
|---|---|
| Resume assistant | `http://localhost:5002/api/assistant` |

The chat model and the embedding model are separate. Embeddings default to an in-process model so Anthropic, Groq, DeepSeek, Ollama, and any other chat provider work without an embeddings endpoint.

Resume text and the job description are sent to the configured chat provider. `LLM_PROVIDER=mock` and `EMBEDDING_PROVIDER=local` keep both steps on this machine.

## Run it

```bash
cd resume-assistant-service
npm install
npm run dev
```

The service listens on port `5002`. It uses the same `JWT_SECRET` as the user service. Job-seeker tokens from `POST /api/users/login` authorize suggestion routes. Admin tokens from `POST /api/admin/login` authorize the knowledge routes.

On an existing Mongo volume, create the database user once. `mongo-init.js` does this only on a fresh volume.

```javascript
db = db.getSiblingDB('resume_assistant');
db.createUser({
  user: 'resume_assistant',
  pwd: 'resume_assistant',
  roles: [{ role: 'readWrite', db: 'resume_assistant' }]
});
```

Startup loads the built-in guidance library and embeds it. Changing `EMBEDDING_PROVIDER` or `EMBEDDING_DIMENSIONS` changes the embedding space, and the next startup re-embeds stored documents.

## Point it at any model

Set these in `resume-assistant-service/.env`, then restart.

| `LLM_PROVIDER` | What to set | Default model |
|---|---|---|
| `mock` | Nothing. Grounded heuristic, no network call. | `heuristic` |
| `openai` | `LLM_API_KEY`. Optional `LLM_MODEL`. | `gpt-4o-mini` |
| `groq` | `LLM_API_KEY`. Optional `LLM_MODEL`. | `llama-3.3-70b-versatile` |
| `together` | `LLM_API_KEY`. Optional `LLM_MODEL`. | Together Llama default in presets |
| `deepseek` | `LLM_API_KEY`. Optional `LLM_MODEL`. | `deepseek-chat` |
| `ollama` | Pull a model, then set `LLM_MODEL` to that tag. No key. | `llama3.1` |
| `openai-compatible` | `LLM_BASE_URL`, `LLM_MODEL`, and a key if the server checks one. | OpenAI URL until you override it |
| `azure-openai` | Deployment base URL, key, model, and `LLM_QUERY`. | none until you set them |
| `anthropic` | `LLM_API_KEY`. Optional `LLM_MODEL`. | `claude-3-5-sonnet-latest` |
| `gemini` | `LLM_API_KEY`. Optional `LLM_MODEL`. | `gemini-2.0-flash` |

`GET /api/assistant/providers` returns this catalog and the active provider. It does not return API keys.

Ollama:

```env
LLM_PROVIDER=ollama
LLM_MODEL=llama3.1
EMBEDDING_PROVIDER=local
```

LM Studio, vLLM, or another OpenAI-compatible server:

```env
LLM_PROVIDER=openai-compatible
LLM_BASE_URL=http://127.0.0.1:1234/v1
LLM_MODEL=my-local-model
LLM_API_KEY=local
LLM_REQUIRE_KEY=false
EMBEDDING_PROVIDER=local
```

Azure OpenAI. The base URL is the deployment prefix, without `/chat/completions`.

```env
LLM_PROVIDER=azure-openai
LLM_BASE_URL=https://YOUR_RESOURCE.openai.azure.com/openai/deployments/YOUR_DEPLOYMENT
LLM_API_KEY=YOUR_AZURE_KEY
LLM_MODEL=gpt-4o-mini
LLM_QUERY=api-version=2024-10-21
```

The adapter sends `api-key` for Azure. Other OpenAI-compatible servers use `Authorization: Bearer`.

Anthropic with local retrieval:

```env
LLM_PROVIDER=anthropic
LLM_API_KEY=YOUR_ANTHROPIC_KEY
LLM_MODEL=claude-3-5-sonnet-latest
EMBEDDING_PROVIDER=local
```

Hosted embeddings, when you want them, stay independent of the chat model:

```env
EMBEDDING_PROVIDER=openai
EMBEDDING_API_KEY=YOUR_OPENAI_KEY
EMBEDDING_MODEL=text-embedding-3-small
```

`EMBEDDING_PROVIDER=same` reuses the chat provider when that provider can embed. If it cannot, retrieval stays on the local embedding model.

Useful overrides: `LLM_TEMPERATURE`, `LLM_MAX_TOKENS`, `LLM_TIMEOUT_MS`, `LLM_JSON_MODE`, `LLM_CHAT_PATH`, `LLM_EMBEDDINGS_PATH`, `LLM_AUTH_HEADER`, `LLM_AUTH_SCHEME`.

## Authentication

```http
Authorization: Bearer <token>
Content-Type: application/json
```

Suggestion routes require `userType: "job_seeker"`. Knowledge routes require an admin token (`userType: "admin"`).

Sections use the same shape as `GET /api/users/resume`:

```json
{
  "key": "experience",
  "title": "Experience",
  "content": "Responsible for developing REST APIs",
  "order": 1
}
```

`content` may be a string, a list, or an object. The assistant will not invent employers, dates, degrees, tools, or metrics.

## Health and providers

### `GET /api/assistant/health`

No token.

```json
{
  "status": "ok",
  "chat": {
    "name": "mock",
    "adapter": "mock",
    "model": "heuristic",
    "configured": true,
    "embeddings": false
  },
  "embeddings": {
    "name": "local",
    "adapter": "local",
    "model": "hashing-trick-v1",
    "dimensions": 256,
    "configured": true,
    "space": "local:hashing-trick-v1:256"
  },
  "knowledge": {
    "documents": 12,
    "chunks": 24,
    "space": "local:hashing-trick-v1:256"
  },
  "warning": null
}
```

`configured: false` means a suggestion call will return `503` until `LLM_API_KEY` and `LLM_MODEL` are set. Retrieval still works with local embeddings.

### `GET /api/assistant/providers`

No token. Returns `active` plus the provider catalog.

## Suggestions

### `POST /api/assistant/suggest`

Job-seeker token. Reviews the resume and returns up to six changes. `job` is optional. When `job` or `skills` is present, the response includes terms that appear in that text and terms that do not appear in the resume.

```json
{
  "targetRole": "Backend engineer",
  "skills": ["Node.js", "MongoDB"],
  "focus": "experience",
  "sections": [
    {
      "key": "summary",
      "title": "Summary",
      "content": "Backend engineer.",
      "order": 0
    },
    {
      "key": "experience",
      "title": "Experience",
      "content": "Responsible for developing REST APIs for the hiring team",
      "order": 1
    }
  ],
  "job": {
    "title": "Backend engineer",
    "description": "Build Node.js APIs. PostgreSQL experience is required.",
    "location": "Dhaka",
    "jobType": "full-time"
  }
}
```

`focus` limits the review to that section key. Omit it to review every section.

### `POST /api/assistant/rewrite`

Job-seeker token. Rewrites one section. Send `sections` and `focus`, or a single block:

```json
{
  "sectionKey": "experience",
  "sectionTitle": "Experience",
  "content": "Responsible for developing REST APIs",
  "instruction": "Keep it to one line"
}
```

### `POST /api/assistant/tailor`

Job-seeker token. Same body as suggest, and `job.title` or `job.description` is required. Suggestions may reuse the posting's wording only for work already on the resume.

### Response

All three routes return the same shape. `sources` are the guidance chunks retrieved for the request. `keywords` is computed here from the resume and the job or skills text, so it does not depend on the chat model.

```json
{
  "id": "675b0d5f0d5f0d5f0d5f0d5f",
  "mode": "suggest",
  "provider": { "name": "mock", "model": "heuristic" },
  "summary": "Found 2 changes from the resume guidance library.",
  "suggestions": [
    {
      "sectionKey": "experience",
      "severity": "high",
      "issue": "Bullets describe duties instead of outcomes.",
      "suggestion": "Start each line with a past-tense verb and keep only facts already written in the resume.",
      "rewritten": "Developed REST APIs for the hiring team",
      "evidence": ["Experience bullets"]
    }
  ],
  "missing": ["A verified quantity in the experience section"],
  "keywords": {
    "present": ["apis"],
    "missing": ["node.js", "postgresql"]
  },
  "sources": [
    {
      "documentId": "675b0d5f0d5f0d5f0d5f0d5e",
      "title": "Experience bullets",
      "category": "experience",
      "excerpt": "Experience bullets show outcomes, not job descriptions.",
      "score": 0.41
    }
  ],
  "usage": { "promptTokens": 0, "completionTokens": 0 }
}
```

`rewritten` is plain text, one bullet per line. An empty string means the assistant is asking for a fact instead of inventing one. With `LLM_PROVIDER=mock`, rewrites are rule-based. A hosted model uses the same retrieved sources and the same response fields, and it can produce fuller sentences.

### `POST /api/assistant/retrieve`

Job-seeker token. Same body as suggest. Returns `query`, `keywords`, and `sources` and does not call the chat model. Use it to inspect retrieval before a provider is configured.

### `GET /api/assistant/history?limit=20`

### `GET /api/assistant/history/:id`

Job-seeker token. History is limited to the signed-in user. `limit` defaults to 20 and caps at 50.

## Knowledge library

Built-in documents cover summary, experience, action verbs, quantification, skills, projects, education, tailoring, formatting, and early-career resumes. They are restored and re-embedded on startup. Add your own documents to extend retrieval. Custom documents are included in the same search.

### `GET /api/assistant/knowledge`

Admin token. Optional query: `category`, `source` (`builtin` or `admin`).

### `POST /api/assistant/knowledge`

Admin token.

```json
{
  "title": "Security engineering bullets",
  "category": "experience",
  "tags": ["security"],
  "content": "At least 80 characters describing how a security resume should present incidents, tooling, and scope without inventing findings or certifications."
}
```

Or send `{ "documents": [ ... ] }` with up to 20 documents.

### `POST /api/assistant/knowledge/reindex`

Admin token. Rebuilds every chunk with the current embedding provider. Startup already does this when the embedding space changes.

### `DELETE /api/assistant/knowledge/:id`

Admin token. Deletes a custom document and its chunks. Built-in documents return `409`.

## Errors

| Status | When |
|---|---|
| `400` | Sections, focus, or job payload is invalid. Tailor was called without a job. |
| `401` | Missing or invalid token. |
| `403` | The token is not a job seeker, or not an admin on knowledge routes. |
| `404` | Unknown history id, unknown custom document, or unknown route. |
| `413` | Body is over 2 MB. |
| `429` | The chat provider rate-limited the request. |
| `502` | The provider rejected the key, the model name, or the response was not JSON. |
| `503` | The chat provider is not configured, or the guidance library is empty. |
| `504` | The model timed out. `LLM_TIMEOUT_MS` defaults to 30000. |

```json
{ "message": "Set LLM_API_KEY and LLM_MODEL for the selected provider, or set LLM_PROVIDER=mock to use grounded suggestions without a hosted model." }
```
