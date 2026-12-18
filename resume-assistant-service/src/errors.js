class HttpError extends Error {
    constructor(status, message, details) {
        super(message);
        this.name = 'HttpError';
        this.status = status;
        this.details = details;
    }
}

class LlmError extends Error {
    constructor(message, { status = 502, provider, code } = {}) {
        super(message);
        this.name = 'LlmError';
        this.status = status;
        this.provider = provider;
        this.code = code;
    }
}

class ModelOutputError extends Error {
    constructor() {
        super('The model did not return valid JSON');
        this.name = 'ModelOutputError';
        this.code = 'INVALID_MODEL_JSON';
    }
}

const llmClientMessage = (status, providerMessage) => {
    const clean = String(providerMessage || '').replace(/\s+/g, ' ').trim().slice(0, 300);

    if (status === 401 || status === 403) {
        return 'The LLM provider rejected the API key';
    }

    if (status === 404) {
        return clean
            ? `The LLM model was not found: ${clean}`
            : 'The LLM model was not found';
    }

    if (status === 429) {
        return 'The LLM provider rate limit was reached';
    }

    if (status === 504) {
        return 'The model took too long to respond';
    }

    return clean || 'The LLM request failed';
};

const sendError = (res, error) => {
    if (error instanceof HttpError) {
        const body = { message: error.message };
        if (error.details) {
            body.details = error.details;
        }
        return res.status(error.status).json(body);
    }

    if (error instanceof ModelOutputError) {
        return res.status(502).json({ message: error.message });
    }

    if (error instanceof LlmError) {
        const status = error.status === 429 || error.status === 504 ? error.status : 502;
        return res.status(status).json({
            message: error.message,
            provider: error.provider,
        });
    }

    console.error(error);
    return res.status(500).json({ message: 'Resume assistant failed' });
};

module.exports = {
    HttpError,
    LlmError,
    ModelOutputError,
    llmClientMessage,
    sendError,
};
