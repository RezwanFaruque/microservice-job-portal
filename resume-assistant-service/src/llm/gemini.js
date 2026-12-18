const { HttpError } = require('../errors');
const { requestJson } = require('./http');

const modelPath = (model) => encodeURIComponent(model).replace(/%2F/g, '/');

class GeminiProvider {
    constructor(options) {
        this.name = options.name;
        this.adapter = 'gemini';
        this.baseUrl = options.baseUrl;
        this.apiKey = options.apiKey || '';
        this.model = options.model;
        this.embeddingModel = options.embeddingModel || '';
        this.temperature = options.temperature;
        this.maxTokens = options.maxTokens;
        this.timeoutMs = options.timeoutMs;
        this.jsonMode = options.jsonMode;
        this.requiresKey = options.requiresKey;
        this.supportsEmbeddings = Boolean(this.embeddingModel);
    }

    isConfigured() {
        if (!this.baseUrl || !this.model) {
            return false;
        }

        return !this.requiresKey || Boolean(this.apiKey);
    }

    info() {
        return {
            name: this.name,
            adapter: this.adapter,
            model: this.model,
            configured: this.isConfigured(),
            embeddings: this.supportsEmbeddings,
        };
    }

    assertReady() {
        if (!this.isConfigured()) {
            throw new HttpError(503, 'Set LLM_API_KEY and LLM_MODEL for Gemini, or choose another LLM_PROVIDER.');
        }
    }

    endpoint(action, model) {
        const url = new URL(`${this.baseUrl.replace(/\/$/, '')}/models/${modelPath(model)}:${action}`);
        if (this.apiKey) {
            url.searchParams.set('key', this.apiKey);
        }
        return url.toString();
    }

    async chat({ messages, temperature, maxTokens, json }) {
        this.assertReady();
        const systemParts = [];
        const contents = [];

        for (const message of messages) {
            if (message.role === 'system') {
                systemParts.push(message.content);
                continue;
            }

            contents.push({
                role: message.role === 'assistant' ? 'model' : 'user',
                parts: [{ text: message.content }],
            });
        }

        const generationConfig = {
            temperature: temperature ?? this.temperature,
            maxOutputTokens: maxTokens ?? this.maxTokens,
        };

        if (json && this.jsonMode) {
            generationConfig.responseMimeType = 'application/json';
        }

        const data = await requestJson(this.endpoint('generateContent', this.model), {
            body: {
                systemInstruction: systemParts.length
                    ? { parts: [{ text: systemParts.join('\n\n') }] }
                    : undefined,
                contents,
                generationConfig,
            },
            timeoutMs: this.timeoutMs,
            provider: this.name,
        });
        const parts = data.candidates?.[0]?.content?.parts || [];

        return {
            content: parts.map((part) => part.text || '').join(''),
            model: this.model,
            provider: this.name,
            usage: {
                promptTokens: data.usageMetadata?.promptTokenCount,
                completionTokens: data.usageMetadata?.candidatesTokenCount,
            },
        };
    }

    async embed(texts) {
        if (!this.embeddingModel) {
            throw new HttpError(503, 'Set EMBEDDING_MODEL to a Gemini embedding model');
        }

        if (this.requiresKey && !this.apiKey) {
            throw new HttpError(503, 'Set an API key for Gemini embeddings');
        }

        const resource = this.embeddingModel.startsWith('models/')
            ? this.embeddingModel
            : `models/${this.embeddingModel}`;
        const data = await requestJson(this.endpoint('batchEmbedContents', this.embeddingModel), {
            body: {
                requests: texts.map((text) => ({
                    model: resource,
                    content: { parts: [{ text }] },
                })),
            },
            timeoutMs: this.timeoutMs,
            provider: this.name,
        });
        const vectors = (data.embeddings || []).map((row) => row.values);

        if (vectors.length !== texts.length || vectors.some((vector) => !Array.isArray(vector))) {
            throw new HttpError(502, 'Gemini returned an unexpected embedding response');
        }

        return vectors;
    }

    get space() {
        return `${this.name}:${this.embeddingModel}`;
    }
}

module.exports = {
    GeminiProvider,
};
