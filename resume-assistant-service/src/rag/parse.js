const { ModelOutputError } = require('../errors');

const parseAssistantJson = (text) => {
    const raw = String(text || '').trim();
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenced ? fenced[1].trim() : raw;

    const parse = (value) => {
        const parsed = JSON.parse(value);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new ModelOutputError();
        }
        return parsed;
    };

    try {
        return parse(candidate);
    } catch (error) {
        if (error instanceof ModelOutputError) {
            throw error;
        }

        const start = candidate.indexOf('{');
        const end = candidate.lastIndexOf('}');
        if (start === -1 || end <= start) {
            throw new ModelOutputError();
        }

        try {
            return parse(candidate.slice(start, end + 1));
        } catch (inner) {
            throw new ModelOutputError();
        }
    }
};

module.exports = {
    parseAssistantJson,
};
