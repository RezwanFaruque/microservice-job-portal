const { sendError } = require('../errors');
const { getChatProvider, getEmbeddingClient } = require('../llm');
const { PRESETS, PRESET_NOTES } = require('../llm/presets');
const { counts, getStartupWarning } = require('../services/knowledgeService');
const suggestionService = require('../services/suggestionService');
const { normalizeSuggestionInput } = require('../validation/input');

const health = async (req, res) => {
    const chat = getChatProvider().info();
    const embeddings = getEmbeddingClient().info();
    let knowledge = { documents: 0, chunks: 0 };

    try {
        knowledge = await counts();
    } catch (error) {
        knowledge = { documents: 0, chunks: 0 };
    }

    return res.status(200).json({
        status: 'ok',
        chat,
        embeddings,
        knowledge,
        warning: getStartupWarning(),
    });
};

const providers = (req, res) => {
    const catalog = Object.entries(PRESETS)
        .filter(([id]) => id !== 'google')
        .map(([id, preset]) => ({
            id,
            adapter: preset.adapter,
            defaultModel: preset.model || '',
            defaultBaseUrl: preset.baseUrl || '',
            requiresKey: Boolean(preset.requiresKey),
            embeddings: Boolean(preset.supportsEmbeddings),
            notes: PRESET_NOTES[id] || '',
        }));

    return res.status(200).json({
        active: {
            chat: getChatProvider().info(),
            embeddings: getEmbeddingClient().info(),
        },
        providers: catalog,
    });
};

const runSuggestion = (mode) => async (req, res) => {
    try {
        const input = normalizeSuggestionInput(req.body, { mode });
        const result = await suggestionService.suggest(req.user, input);
        return res.status(200).json(result);
    } catch (error) {
        return sendError(res, error);
    }
};

const retrieve = async (req, res) => {
    try {
        const input = normalizeSuggestionInput(req.body, { mode: 'suggest' });
        const result = await suggestionService.retrieve(input);
        return res.status(200).json(result);
    } catch (error) {
        return sendError(res, error);
    }
};

const listHistory = async (req, res) => {
    try {
        const requested = Number(req.query.limit);
        const limit = Math.min(50, Math.max(1, Number.isFinite(requested) && requested > 0 ? requested : 20));
        const history = await suggestionService.listHistory(req.user.userId, limit);
        return res.status(200).json({ history });
    } catch (error) {
        return sendError(res, error);
    }
};

const getHistory = async (req, res) => {
    try {
        const suggestion = await suggestionService.getHistory(req.user.userId, req.params.id);
        return res.status(200).json({ suggestion });
    } catch (error) {
        return sendError(res, error);
    }
};

module.exports = {
    health,
    providers,
    suggest: runSuggestion('suggest'),
    rewrite: runSuggestion('rewrite'),
    tailor: runSuggestion('tailor'),
    retrieve,
    listHistory,
    getHistory,
};
