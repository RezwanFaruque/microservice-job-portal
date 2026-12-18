const { HttpError } = require('../errors');
const { PRESETS } = require('./presets');
const { OpenAiCompatibleProvider } = require('./openaiCompatible');
const { AnthropicProvider } = require('./anthropic');
const { GeminiProvider } = require('./gemini');
const { MockProvider } = require('./mock');
const { LocalEmbeddingClient } = require('../rag/embeddings');

const optional = (value, fallback) => (value === undefined || value === '' ? fallback : value);

const resolveProviderOptions = (llm) => {
    const choice = (llm.provider || 'mock').toLowerCase();
    const preset = PRESETS[choice];

    if (!preset) {
        throw new HttpError(500, `Unknown LLM_PROVIDER "${choice}"`);
    }

    const requiresKey = llm.requireKey === undefined ? preset.requiresKey : llm.requireKey;

    return {
        name: choice,
        adapter: preset.adapter,
        baseUrl: optional(llm.baseUrl, preset.baseUrl || ''),
        apiKey: llm.apiKey || '',
        model: optional(llm.model, preset.model || ''),
        embeddingModel: optional(llm.embeddingModel, preset.embeddingModel || ''),
        temperature: llm.temperature ?? 0.3,
        maxTokens: llm.maxTokens ?? 1400,
        timeoutMs: llm.timeoutMs ?? 30000,
        jsonMode: llm.jsonMode === undefined ? Boolean(preset.jsonMode) : llm.jsonMode,
        requiresKey: Boolean(requiresKey),
        authHeader: optional(llm.authHeader, preset.authHeader || 'Authorization'),
        authScheme: llm.authScheme === undefined ? (preset.authScheme === undefined ? 'Bearer' : preset.authScheme) : llm.authScheme,
        query: llm.query || '',
        chatPath: llm.chatPath || '/chat/completions',
        embeddingsPath: llm.embeddingsPath || '/embeddings',
        supportsEmbeddings: preset.supportsEmbeddings,
    };
};

const createChatProvider = (config) => {
    const options = resolveProviderOptions(config.llm || {});

    if (options.adapter === 'mock') {
        return new MockProvider();
    }

    if (options.adapter === 'anthropic') {
        return new AnthropicProvider(options);
    }

    if (options.adapter === 'gemini') {
        return new GeminiProvider(options);
    }

    return new OpenAiCompatibleProvider(options);
};

const createEmbeddingClient = (config, chatProvider) => {
    const choice = (config.embedding?.provider || 'local').toLowerCase();
    const dimensions = config.embedding?.dimensions || 256;

    if (choice === 'local') {
        return new LocalEmbeddingClient({ dimensions });
    }

    if (choice === 'same') {
        if (chatProvider?.supportsEmbeddings && typeof chatProvider.embed === 'function') {
            return chatProvider;
        }

        return new LocalEmbeddingClient({ dimensions });
    }

    if (choice === 'gemini' || choice === 'google') {
        const chatOptions = resolveProviderOptions({
            ...(config.llm || {}),
            provider: 'gemini',
            baseUrl: config.embedding.baseUrl || config.llm?.baseUrl,
            apiKey: config.embedding.apiKey || config.llm?.apiKey,
            model: config.llm?.model || PRESETS.gemini.model,
            embeddingModel: config.embedding.model || PRESETS.gemini.embeddingModel,
        });
        return new GeminiProvider({
            ...chatOptions,
            name: 'gemini',
            model: chatOptions.model || PRESETS.gemini.model,
            embeddingModel: config.embedding.model || PRESETS.gemini.embeddingModel,
            apiKey: config.embedding.apiKey || config.llm?.apiKey || '',
            baseUrl: config.embedding.baseUrl || PRESETS.gemini.baseUrl,
        });
    }

    const preset = PRESETS[choice] || PRESETS['openai-compatible'];
    const apiKey = config.embedding.apiKey || config.llm?.apiKey || '';
    const requiresKey = config.llm?.requireKey === undefined ? preset.requiresKey !== false : config.llm.requireKey;

    return new OpenAiCompatibleProvider({
        name: choice,
        baseUrl: config.embedding.baseUrl || preset.baseUrl || '',
        apiKey,
        model: config.embedding.model || preset.embeddingModel || preset.model || 'embedding-model',
        embeddingModel: config.embedding.model || preset.embeddingModel || preset.model || '',
        timeoutMs: config.llm?.timeoutMs ?? 30000,
        requiresKey,
        authHeader: config.llm?.authHeader || preset.authHeader || 'Authorization',
        authScheme: config.llm?.authScheme === undefined
            ? (preset.authScheme === undefined ? 'Bearer' : preset.authScheme)
            : config.llm.authScheme,
        query: config.llm?.query || '',
        embeddingsPath: config.llm?.embeddingsPath || '/embeddings',
        jsonMode: false,
        temperature: 0,
        maxTokens: 1,
        chatPath: '/chat/completions',
    });
};

let chatProvider;
let embeddingClient;
let activeConfig;

const configureClients = (config) => {
    activeConfig = config;
    chatProvider = createChatProvider(config);
    embeddingClient = createEmbeddingClient(config, chatProvider);
    return { chatProvider, embeddingClient };
};

const getChatProvider = () => {
    if (!chatProvider) {
        throw new HttpError(500, 'LLM provider is not initialized');
    }

    return chatProvider;
};

const getEmbeddingClient = () => {
    if (!embeddingClient) {
        throw new HttpError(500, 'Embedding provider is not initialized');
    }

    return embeddingClient;
};

const resetClients = () => {
    chatProvider = undefined;
    embeddingClient = undefined;
    activeConfig = undefined;
};

module.exports = {
    resolveProviderOptions,
    createChatProvider,
    createEmbeddingClient,
    configureClients,
    getChatProvider,
    getEmbeddingClient,
    resetClients,
    getActiveConfig: () => activeConfig,
};
