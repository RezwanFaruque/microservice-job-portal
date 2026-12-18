const { PRESETS } = require('./llm/presets');

const parseOptionalBoolean = (value) => {
    if (value === undefined || value === '') {
        return undefined;
    }

    return value === 'true' || value === '1';
};

const integer = (value, fallback) => {
    if (value === undefined || value === '') {
        return fallback;
    }

    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const loadConfig = () => {
    const provider = (process.env.LLM_PROVIDER || 'mock').trim().toLowerCase();
    const preset = PRESETS[provider];

    return {
        port: integer(process.env.PORT, 5002),
        mongoUri: process.env.MONGO_URI,
        jwtSecret: process.env.JWT_SECRET || 'secretkey',
        llm: {
            provider,
            baseUrl: process.env.LLM_BASE_URL || '',
            apiKey: process.env.LLM_API_KEY || '',
            model: process.env.LLM_MODEL || '',
            temperature: Number(process.env.LLM_TEMPERATURE ?? 0.3),
            maxTokens: integer(process.env.LLM_MAX_TOKENS, 1400),
            timeoutMs: integer(process.env.LLM_TIMEOUT_MS, 30000),
            jsonMode: parseOptionalBoolean(process.env.LLM_JSON_MODE),
            requireKey: parseOptionalBoolean(process.env.LLM_REQUIRE_KEY),
            authHeader: process.env.LLM_AUTH_HEADER || '',
            authScheme: process.env.LLM_AUTH_SCHEME,
            query: process.env.LLM_QUERY || '',
            chatPath: process.env.LLM_CHAT_PATH || '/chat/completions',
            embeddingsPath: process.env.LLM_EMBEDDINGS_PATH || '/embeddings',
            embeddingModel: process.env.EMBEDDING_MODEL || '',
            knownProvider: Boolean(preset),
        },
        embedding: {
            provider: (process.env.EMBEDDING_PROVIDER || 'local').trim().toLowerCase(),
            baseUrl: process.env.EMBEDDING_BASE_URL || '',
            apiKey: process.env.EMBEDDING_API_KEY || '',
            model: process.env.EMBEDDING_MODEL || '',
            dimensions: integer(process.env.EMBEDDING_DIMENSIONS, 256),
        },
    };
};

module.exports = {
    loadConfig,
};
