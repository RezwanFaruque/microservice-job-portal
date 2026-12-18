const { HttpError } = require('../errors');
const { joinUrl, requestJson } = require('./http');

class AnthropicProvider {
    constructor(options) {
        this.name = options.name;
        this.adapter = 'anthropic';
        this.baseUrl = options.baseUrl;
        this.apiKey = options.apiKey || '';
        this.model = options.model;
        this.temperature = options.temperature;
        this.maxTokens = options.maxTokens;
        this.timeoutMs = options.timeoutMs;
        this.requiresKey = options.requiresKey;
        this.supportsEmbeddings = false;
        this.anthropicVersion = '2023-06-01';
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
            embeddings: false,
        };
    }

    assertReady() {
        if (!this.isConfigured()) {
            throw new HttpError(503, 'Set LLM_API_KEY and LLM_MODEL for Anthropic, or choose another LLM_PROVIDER.');
        }
    }

    async chat({ messages, temperature, maxTokens, json }) {
        this.assertReady();
        const systemParts = [];
        const conversation = [];

        for (const message of messages) {
            if (message.role === 'system') {
                systemParts.push(message.content);
                continue;
            }

            conversation.push({
                role: message.role === 'assistant' ? 'assistant' : 'user',
                content: message.content,
            });
        }

        if (json) {
            systemParts.push('Respond with one JSON object and no markdown.');
        }

        const data = await requestJson(joinUrl(this.baseUrl, '/v1/messages'), {
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': this.apiKey,
                'anthropic-version': this.anthropicVersion,
            },
            body: {
                model: this.model,
                max_tokens: maxTokens ?? this.maxTokens,
                temperature: temperature ?? this.temperature,
                system: systemParts.join('\n\n'),
                messages: conversation,
            },
            timeoutMs: this.timeoutMs,
            provider: this.name,
        });
        const content = (data.content || [])
            .filter((part) => part.type === 'text' || part.text)
            .map((part) => part.text || '')
            .join('');

        return {
            content,
            model: data.model || this.model,
            provider: this.name,
            usage: {
                promptTokens: data.usage?.input_tokens,
                completionTokens: data.usage?.output_tokens,
            },
        };
    }
}

module.exports = {
    AnthropicProvider,
};
