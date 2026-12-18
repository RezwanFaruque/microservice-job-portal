const { LlmError, llmClientMessage } = require('../errors');

const joinUrl = (baseUrl, path, query) => {
    const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const url = new URL(String(path || '').replace(/^\//, ''), base);

    if (query) {
        const params = new URLSearchParams(query);
        for (const [key, value] of params) {
            url.searchParams.set(key, value);
        }
    }

    return url.toString();
};

const appendQuery = (rawUrl, query) => {
    const url = new URL(rawUrl);
    if (query) {
        const params = new URLSearchParams(query);
        for (const [key, value] of params) {
            url.searchParams.set(key, value);
        }
    }
    return url.toString();
};

const authHeaders = ({ apiKey, authHeader = 'Authorization', authScheme = 'Bearer', extra = {} }) => {
    const headers = {
        'Content-Type': 'application/json',
        ...extra,
    };

    if (!apiKey) {
        return headers;
    }

    headers[authHeader] = authScheme ? `${authScheme} ${apiKey}` : apiKey;
    return headers;
};

const requestJson = async (url, { method = 'POST', headers, body, timeoutMs = 30000, provider } = {}) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetch(url, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: controller.signal,
        });
        const text = await response.text();
        let data = {};

        if (text) {
            try {
                data = JSON.parse(text);
            } catch (error) {
                data = { raw: text.slice(0, 500) };
            }
        }

        if (!response.ok) {
            const providerMessage = data.error?.message || data.error?.status || data.message || data.raw || response.statusText;
            throw new LlmError(llmClientMessage(response.status, providerMessage), {
                status: response.status,
                provider,
            });
        }

        return data;
    } catch (error) {
        if (error instanceof LlmError) {
            throw error;
        }

        if (error.name === 'AbortError') {
            throw new LlmError(llmClientMessage(504), { status: 504, provider });
        }

        throw new LlmError('The LLM provider could not be reached', {
            status: 502,
            provider,
        });
    } finally {
        clearTimeout(timer);
    }
};

module.exports = {
    joinUrl,
    appendQuery,
    authHeaders,
    requestJson,
};
