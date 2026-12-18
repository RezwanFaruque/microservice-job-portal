const test = require('node:test');
const assert = require('node:assert/strict');
const { OpenAiCompatibleProvider } = require('../src/llm/openaiCompatible');
const { AnthropicProvider } = require('../src/llm/anthropic');
const { GeminiProvider } = require('../src/llm/gemini');
const { createChatProvider, createEmbeddingClient } = require('../src/llm');
const { HttpError } = require('../src/errors');

const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
});

test('presets cover hosted and local models without code changes', () => {
    const groq = createChatProvider({ llm: { provider: 'groq', apiKey: 'gsk-test' } });
    assert.equal(groq.baseUrl, 'https://api.groq.com/openai/v1');
    assert.equal(groq.model, 'llama-3.3-70b-versatile');
    assert.equal(groq.adapter, 'openai-compatible');

    const ollama = createChatProvider({ llm: { provider: 'ollama' } });
    assert.equal(ollama.isConfigured(), true);
    assert.equal(ollama.baseUrl, 'http://127.0.0.1:11434/v1');

    const openai = createChatProvider({ llm: { provider: 'openai' } });
    assert.equal(openai.isConfigured(), false);

    const azure = createChatProvider({
        llm: {
            provider: 'azure-openai',
            apiKey: 'azure-key',
            model: 'gpt-4o-mini',
            baseUrl: 'https://example.openai.azure.com/openai/deployments/gpt-4o-mini',
        },
    });
    assert.equal(azure.authHeader, 'api-key');
    assert.equal(azure.authScheme, '');
    assert.equal(azure.isConfigured(), true);

    assert.throws(
        () => createChatProvider({ llm: { provider: 'unknown-vendor' } }),
        (error) => error instanceof HttpError,
    );
});

test('embeddings can stay local when the chat provider cannot embed', () => {
    const anthropic = createChatProvider({ llm: { provider: 'anthropic', apiKey: 'sk-ant-test' } });
    assert.equal(anthropic.supportsEmbeddings, false);

    const local = createEmbeddingClient({
        llm: { provider: 'anthropic', apiKey: 'sk-ant-test' },
        embedding: { provider: 'same', dimensions: 128 },
    }, anthropic);
    assert.equal(local.name, 'local');
    assert.equal(local.dimensions, 128);

    const openai = createChatProvider({ llm: { provider: 'openai', apiKey: 'sk-test', model: 'gpt-4o-mini' } });
    const shared = createEmbeddingClient({
        llm: { provider: 'openai', apiKey: 'sk-test', model: 'gpt-4o-mini' },
        embedding: { provider: 'same' },
    }, openai);
    assert.equal(shared, openai);
    assert.equal(shared.embeddingModel, 'text-embedding-3-small');
});

test('openai-compatible chat sends the selected model and retries without json mode', async () => {
    const originalFetch = global.fetch;
    const calls = [];

    global.fetch = async (url, options) => {
        const body = JSON.parse(options.body);
        calls.push({ url, authorization: options.headers.Authorization, body });

        if (calls.length === 1) {
            return jsonResponse({ error: { message: 'response_format is unsupported' } }, 400);
        }

        return jsonResponse({
            model: body.model,
            choices: [{ message: { content: '{"summary":"ok","suggestions":[]}' } }],
            usage: { prompt_tokens: 5, completion_tokens: 6 },
        });
    };

    try {
        const provider = new OpenAiCompatibleProvider({
            name: 'custom-gateway',
            baseUrl: 'http://127.0.0.1:1234/v1',
            apiKey: 'local-key',
            model: 'my-local-model',
            temperature: 0.2,
            maxTokens: 400,
            timeoutMs: 1000,
            jsonMode: true,
            requiresKey: true,
            authHeader: 'Authorization',
            authScheme: 'Bearer',
            query: '',
            chatPath: '/chat/completions',
        });
        const result = await provider.chat({
            messages: [{ role: 'user', content: 'Review this resume' }],
            json: true,
        });

        assert.equal(calls.length, 2);
        assert.equal(calls[0].url, 'http://127.0.0.1:1234/v1/chat/completions');
        assert.equal(calls[0].authorization, 'Bearer local-key');
        assert.equal(calls[0].body.model, 'my-local-model');
        assert.equal(calls[0].body.response_format.type, 'json_object');
        assert.equal(calls[1].body.response_format, undefined);
        assert.equal(result.content, '{"summary":"ok","suggestions":[]}');
        assert.equal(result.usage.promptTokens, 5);
    } finally {
        global.fetch = originalFetch;
    }
});

test('anthropic and gemini adapters use their own request shapes', async () => {
    const originalFetch = global.fetch;
    const calls = [];

    global.fetch = async (url, options) => {
        calls.push({ url, headers: options.headers, body: JSON.parse(options.body) });

        if (String(url).includes('anthropic')) {
            return jsonResponse({
                model: 'claude-test',
                content: [{ type: 'text', text: '{"summary":"claude","suggestions":[]}' }],
                usage: { input_tokens: 2, output_tokens: 3 },
            });
        }

        return jsonResponse({
            candidates: [{ content: { parts: [{ text: '{"summary":"gemini","suggestions":[]}' }] } }],
            usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 8 },
        });
    };

    try {
        const anthropic = new AnthropicProvider({
            name: 'anthropic',
            baseUrl: 'https://api.anthropic.com',
            apiKey: 'sk-ant-test',
            model: 'claude-test',
            temperature: 0.2,
            maxTokens: 300,
            timeoutMs: 1000,
            requiresKey: true,
        });
        const claude = await anthropic.chat({
            messages: [
                { role: 'system', content: 'Return JSON' },
                { role: 'user', content: 'Review the summary' },
            ],
            json: true,
        });

        assert.equal(calls[0].headers['x-api-key'], 'sk-ant-test');
        assert.equal(calls[0].body.messages.length, 1);
        assert.match(calls[0].body.system, /Return JSON/);
        assert.match(calls[0].body.system, /one JSON object/);
        assert.equal(claude.usage.completionTokens, 3);

        const gemini = new GeminiProvider({
            name: 'gemini',
            baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
            apiKey: 'gemini-key',
            model: 'gemini-test',
            temperature: 0.2,
            maxTokens: 300,
            timeoutMs: 1000,
            jsonMode: true,
            requiresKey: true,
            embeddingModel: 'text-embedding-004',
        });
        const google = await gemini.chat({
            messages: [
                { role: 'system', content: 'Return JSON' },
                { role: 'user', content: 'Review the summary' },
            ],
            json: true,
        });

        assert.match(calls[1].url, /models\/gemini-test:generateContent/);
        assert.match(calls[1].url, /key=gemini-key/);
        assert.equal(calls[1].body.contents[0].role, 'user');
        assert.equal(calls[1].body.generationConfig.responseMimeType, 'application/json');
        assert.equal(google.content, '{"summary":"gemini","suggestions":[]}');
    } finally {
        global.fetch = originalFetch;
    }
});
