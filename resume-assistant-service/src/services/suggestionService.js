const mongoose = require('mongoose');
const { HttpError, ModelOutputError } = require('../errors');
const { getChatProvider, getEmbeddingClient } = require('../llm');
const { tokenize } = require('../rag/embeddings');
const { categoryForFocus, mergeByDocument, rankChunks } = require('../rag/similarity');
const { keywordOverlap } = require('../rag/keywords');
const {
    sectionToText,
    sectionsToText,
    buildQuery,
    buildMessages,
    normalizeResult,
} = require('../rag/prompts');
const { parseAssistantJson } = require('../rag/parse');
const { loadChunks } = require('./knowledgeService');
const SuggestionLog = require('../models/SuggestionLog');

const toSources = (chunks) => chunks.map((chunk) => ({
    documentId: String(chunk.document),
    title: chunk.title,
    category: chunk.category,
    excerpt: String(chunk.content || '').slice(0, 280),
    score: Number(chunk.score.toFixed(4)),
}));

const ground = async (input) => {
    const client = getEmbeddingClient();
    if (!client.isConfigured() || !client.supportsEmbeddings) {
        throw new HttpError(503, 'Embedding provider is not configured. Set EMBEDDING_PROVIDER=local or supply an embedding model and key.');
    }

    const stored = await loadChunks(client.space);
    if (!stored.length) {
        throw new HttpError(503, 'Resume guidance library is empty. Check the service logs, then call the knowledge reindex endpoint.');
    }

    const queries = [{
        text: buildQuery(input),
        category: categoryForFocus(input.focus),
    }];
    const sections = input.focus
        ? input.sections.filter((section) => section.key === input.focus)
        : input.sections;

    for (const section of sections.slice(0, 8)) {
        queries.push({
            text: `${section.title}\n${sectionToText(section)}`.slice(0, 2000),
            category: categoryForFocus(section.key) || categoryForFocus(section.title),
        });
    }

    if (input.job?.title || input.job?.description) {
        queries.push({
            text: `${input.job.title || ''}\n${input.job.description || ''}`.trim(),
            category: 'tailoring',
        });
    }

    const vectors = await client.embed(queries.map((query) => query.text));
    let chunks = mergeByDocument(queries.map((query, index) => rankChunks(
        stored,
        vectors[index],
        tokenize(query.text),
        { focusCategory: query.category, limit: 3 },
    )), 6);
    const wantedCategories = [];

    if (input.job?.title || input.job?.description) {
        wantedCategories.push('tailoring');
    }

    const focusCategory = categoryForFocus(input.focus);
    if (focusCategory) {
        wantedCategories.push(focusCategory);
    }

    for (const category of wantedCategories) {
        if (chunks.some((chunk) => chunk.category === category)) {
            continue;
        }

        const queryIndex = Math.max(0, queries.findIndex((query) => query.category === category));
        const [best] = rankChunks(
            stored.filter((chunk) => chunk.category === category),
            vectors[queryIndex],
            tokenize(queries[queryIndex].text),
            { limit: 1 },
        );

        if (best) {
            chunks = [...chunks.filter((chunk) => String(chunk.document) !== String(best.document)).slice(0, 5), best];
        }
    }
    const resumeText = sectionsToText(input.sections);
    const jobText = [input.job?.title, input.job?.description, (input.skills || []).join(' ')]
        .filter(Boolean)
        .join('\n');

    return {
        ...input,
        query: queries[0].text,
        chunks,
        keywords: jobText ? keywordOverlap(resumeText, jobText) : { present: [], missing: [] },
    };
};

const complete = async (grounding) => {
    const provider = getChatProvider();
    if (!provider.isConfigured()) {
        throw new HttpError(
            503,
            'Set LLM_API_KEY and LLM_MODEL for the selected provider, or set LLM_PROVIDER=mock to use grounded suggestions without a hosted model.',
        );
    }

    const messages = buildMessages(grounding);
    const first = await provider.chat({
        messages,
        json: true,
        temperature: undefined,
        maxTokens: undefined,
        context: grounding,
    });

    try {
        return { completion: first, parsed: parseAssistantJson(first.content) };
    } catch (error) {
        if (!(error instanceof ModelOutputError) || provider.name === 'mock') {
            throw error;
        }
    }

    const second = await provider.chat({
        messages: [
            ...messages,
            { role: 'assistant', content: first.content },
            { role: 'user', content: 'Reply again with one JSON object only. No markdown.' },
        ],
        json: true,
        context: grounding,
    });

    return { completion: second, parsed: parseAssistantJson(second.content) };
};

const present = (log, result, grounding, completion) => ({
    id: String(log._id),
    mode: grounding.mode,
    provider: {
        name: completion.provider,
        model: completion.model,
    },
    summary: result.summary,
    suggestions: result.suggestions,
    missing: result.missing,
    keywords: result.keywords,
    sources: toSources(grounding.chunks),
    usage: completion.usage || {},
});

const suggest = async (user, input) => {
    const provider = getChatProvider();
    if (!provider.isConfigured()) {
        throw new HttpError(
            503,
            'Set LLM_API_KEY and LLM_MODEL for the selected provider, or set LLM_PROVIDER=mock to use grounded suggestions without a hosted model.',
        );
    }

    const grounding = await ground(input);
    const { completion, parsed } = await complete(grounding);
    const result = normalizeResult(parsed, grounding.keywords);
    const log = await SuggestionLog.create({
        userId: String(user.userId),
        mode: input.mode,
        targetRole: input.targetRole,
        focus: input.focus,
        provider: completion.provider,
        model: completion.model,
        summary: result.summary,
        suggestions: result.suggestions,
        missing: result.missing,
        keywords: result.keywords,
        sources: toSources(grounding.chunks),
        usage: completion.usage || {},
    });

    return present(log, result, grounding, completion);
};

const retrieve = async (input) => {
    const grounding = await ground(input);
    return {
        query: grounding.query,
        keywords: grounding.keywords,
        sources: toSources(grounding.chunks),
    };
};

const listHistory = async (userId, limit) => {
    const logs = await SuggestionLog.find({ userId: String(userId) })
        .sort({ createdAt: -1 })
        .limit(limit)
        .select('mode targetRole focus provider model summary createdAt')
        .lean();

    return logs.map((log) => ({
        id: String(log._id),
        mode: log.mode,
        targetRole: log.targetRole,
        focus: log.focus,
        provider: { name: log.provider, model: log.model },
        summary: log.summary,
        createdAt: log.createdAt,
    }));
};

const getHistory = async (userId, id) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(404, 'Suggestion not found');
    }

    const log = await SuggestionLog.findOne({ _id: id, userId: String(userId) }).lean();
    if (!log) {
        throw new HttpError(404, 'Suggestion not found');
    }

    return {
        id: String(log._id),
        mode: log.mode,
        targetRole: log.targetRole,
        focus: log.focus,
        provider: { name: log.provider, model: log.model },
        summary: log.summary,
        suggestions: log.suggestions,
        missing: log.missing,
        keywords: log.keywords,
        sources: log.sources,
        usage: log.usage,
        createdAt: log.createdAt,
    };
};

module.exports = {
    suggest,
    retrieve,
    listHistory,
    getHistory,
};
