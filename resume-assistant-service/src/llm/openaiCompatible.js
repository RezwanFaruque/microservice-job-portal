const { HttpError } = require('../errors');
const { appendQuery, authHeaders, joinUrl, requestJson } = require('./http');

const messageText = (message) => {
    if (!message) {
        return '';
    }

    if (typeof message.content === 'string') {
        return message.content;
    }

    if (Array.isArray(message.content)) {
        return message.content.map((part) => part.text || part.content || '').join('');
    }

    return '';
};

class OpenAiCompatibleProvider {
    constructor(options) {
        this.name = options.name;
        this.adapter = 'openai-compatible';
        this.baseUrl = options.baseUrl;
        this.apiKey = options.apiKey || '';
        this.model = options.model;
        this.embeddingModel = options.embeddingModel || '';
        this.temperature = options.temperature;
        this.maxTokens = options.maxTokens;
        this.timeoutMs = options.timeoutMs;
        this.jsonMode = options.jsonMode;
        this.requiresKey = options.requiresKey;
        this.authHeader = options.authHeader;
        this.authScheme = options.authScheme;
        this.query = options.query;
        this.chatPath = options.chatPath || '/chat/completions';
        this.embeddingsPath = options.embeddingsPath || '/embeddings';
        this.supportsEmbeddings = Boolean(this.embeddingModel);
    }

    isConfigured() {
        if (!this.baseUrl || !this.model) {
            return false;
        }

        if (this.requiresKey && !this.apiKey) {
            return false;
        }

        return true;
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
            throw new HttpError(
                503,
                'Set LLM_API_KEY and LLM_MODEL for the selected provider, or set LLM_PROVIDER=mock to use grounded suggestions without a hosted model.',
            );
        }
    }

    chatUrl() {
        if (/\/chat\/completions\/?$/i.test(this.baseUrl)) {
            return appendQuery(this.baseUrl, this.query);
        }

        return joinUrl(this.baseUrl, this.chatPath, this.query);
    }

    embeddingsUrl() {
        if (/\/embeddings\/?$/i.test(this.baseUrl)) {
            return appendQuery(this.baseUrl, this.query);
        }

        return joinUrl(this.baseUrl, this.embeddingsPath, this.query);
    }

    headers() {
        return authHeaders({
            apiKey: this.apiKey,
            authHeader: this.authHeader,
            authScheme: this.authScheme,
        });
    }

    async postChat(body) {
        const data = await requestJson(this.chatUrl(), {
            headers: this.headers(),
            body,
            timeoutMs: this.timeoutMs,
            provider: this.name,
        });
        const choice = data.choices?.[0];

        return {
            content: messageText(choice?.message),
            model: data.model || this.model,
            provider: this.name,
            usage: {
                promptTokens: data.usage?.prompt_tokens,
                completionTokens: data.usage?.completion_tokens,
            },
        };
    }

    async chat({ messages, temperature, maxTokens, json }) {
        this.assertReady();
        const body = {
            model: this.model,
            messages,
            temperature: temperature ?? this.temperature,
            max_tokens: maxTokens ?? this.maxTokens,
        };
        const useJsonMode = Boolean(json && this.jsonMode);

        if (useJsonMode) {
            body.response_format = { type: 'json_object' };
        }

        try {
            return await this.postChat(body);
        } catch (error) {
            if (!useJsonMode || error.status !== 400) {
                throw error;
            }

            delete body.response_format;
            return this.postChat(body);
        }
    }

    async embed(texts) {
        if (!this.embeddingModel) {
            throw new HttpError(503, 'This chat provider has no embedding model configured');
        }

        if (this.requiresKey && !this.apiKey) {
            throw new HttpError(503, 'Set an API key for the embedding provider');
        }

        if (!this.baseUrl) {
            throw new HttpError(503, 'Set a base URL for the embedding provider');
        }

        const data = await requestJson(this.embeddingsUrl(), {
            headers: this.headers(),
            body: {
                model: this.embeddingModel,
                input: texts,
            },
            timeoutMs: this.timeoutMs,
            provider: this.name,
        });
        const rows = Array.isArray(data.data) ? [...data.data] : [];
        rows.sort((left, right) => (left.index ?? 0) - (right.index ?? 0));
        const vectors = rows.map((row) => row.embedding);

        if (vectors.length !== texts.length || vectors.some((vector) => !Array.isArray(vector))) {
            throw new HttpError(502, 'The embedding provider returned an unexpected response');
        }

        return vectors;
    }

    get space() {
        return `${this.name}:${this.embeddingModel}`;
    }
}

module.exports = {
    OpenAiCompatibleProvider,
};
