const mongoose = require('mongoose');
const { builtinDocuments } = require('../rag/corpus');
const { chunkText } = require('../rag/chunker');
const { getEmbeddingClient } = require('../llm');
const KnowledgeDocument = require('../models/KnowledgeDocument');
const KnowledgeChunk = require('../models/KnowledgeChunk');
const { HttpError } = require('../errors');

let chunkCache = { space: null, chunks: null };
let startupWarning = null;

const invalidateChunkCache = () => {
    chunkCache = { space: null, chunks: null };
};

const embedInBatches = async (client, texts, size = 16) => {
    const vectors = [];

    for (let index = 0; index < texts.length; index += size) {
        const batch = texts.slice(index, index + size);
        const embedded = await client.embed(batch);

        if (!Array.isArray(embedded) || embedded.length !== batch.length) {
            throw new HttpError(502, 'The embedding provider returned an unexpected number of vectors');
        }

        vectors.push(...embedded);
    }

    return vectors;
};

const indexDocument = async (document) => {
    const client = getEmbeddingClient();

    if (!client.isConfigured() || !client.supportsEmbeddings) {
        throw new HttpError(503, 'Embedding provider is not configured. Set EMBEDDING_PROVIDER=local or supply an embedding model and key.');
    }

    const parts = chunkText(document.content);
    if (!parts.length) {
        throw new HttpError(400, 'Knowledge content did not produce any chunks');
    }

    const vectors = await embedInBatches(
        client,
        parts.map((part) => `${document.title}\n${part}`),
    );

    await KnowledgeChunk.deleteMany({ document: document._id });
    await KnowledgeChunk.insertMany(parts.map((content, position) => ({
        document: document._id,
        title: document.title,
        category: document.category,
        tags: document.tags || [],
        content,
        embedding: vectors[position],
        embeddingSpace: client.space,
        source: document.source,
        position,
    })));

    document.embeddingSpace = client.space;
    document.chunkCount = parts.length;
    await document.save();
    invalidateChunkCache();
    return document;
};

const syncOnStartup = async () => {
    startupWarning = null;

    try {
        const client = getEmbeddingClient();
        if (!client.isConfigured() || !client.supportsEmbeddings) {
            startupWarning = 'Embedding provider is not configured';
            return;
        }

        for (const doc of builtinDocuments) {
            const existing = await KnowledgeDocument.findOne({ slug: doc.slug });
            if (!existing) {
                await KnowledgeDocument.create({ ...doc, source: 'builtin' });
                continue;
            }

            const tags = doc.tags || [];
            const changed = existing.title !== doc.title
                || existing.category !== doc.category
                || existing.content !== doc.content
                || JSON.stringify(existing.tags || []) !== JSON.stringify(tags);

            if (changed) {
                existing.title = doc.title;
                existing.category = doc.category;
                existing.content = doc.content;
                existing.tags = tags;
                existing.source = 'builtin';
                existing.embeddingSpace = '';
                existing.chunkCount = 0;
                await existing.save();
            }
        }

        const pending = await KnowledgeDocument.find({
            $or: [
                { embeddingSpace: { $ne: client.space } },
                { chunkCount: { $lt: 1 } },
            ],
        });

        for (const document of pending) {
            await indexDocument(document);
        }
    } catch (error) {
        console.error('Knowledge sync failed:', error);
        startupWarning = error.message || 'Knowledge sync failed';
    }
};

const loadChunks = async (space) => {
    if (chunkCache.space === space && chunkCache.chunks) {
        return chunkCache.chunks;
    }

    const chunks = await KnowledgeChunk.find({ embeddingSpace: space })
        .select('document title category tags content source position embedding')
        .lean();
    chunkCache = { space, chunks };
    return chunks;
};

const listDocuments = async ({ category, source } = {}) => {
    const filter = {};
    if (category) {
        filter.category = category;
    }
    if (source) {
        filter.source = source;
    }

    const documents = await KnowledgeDocument.find(filter)
        .sort({ source: 1, category: 1, title: 1 })
        .select('slug title category tags source chunkCount embeddingSpace createdAt updatedAt')
        .lean();

    return documents.map((document) => ({
        id: String(document._id),
        slug: document.slug || '',
        title: document.title,
        category: document.category,
        tags: document.tags || [],
        source: document.source,
        chunkCount: document.chunkCount,
        embeddingSpace: document.embeddingSpace,
        createdAt: document.createdAt,
        updatedAt: document.updatedAt,
    }));
};

const addDocuments = async (documents, adminId) => {
    const saved = [];

    for (const document of documents) {
        const record = await KnowledgeDocument.create({
            ...document,
            source: 'admin',
            createdBy: adminId,
        });

        try {
            await indexDocument(record);
        } catch (error) {
            await KnowledgeChunk.deleteMany({ document: record._id });
            await record.deleteOne();
            throw error;
        }

        saved.push(record.toObject());
    }

    return saved;
};

const deleteDocument = async (id) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(404, 'Knowledge document not found');
    }

    const document = await KnowledgeDocument.findById(id);
    if (!document) {
        throw new HttpError(404, 'Knowledge document not found');
    }

    if (document.source === 'builtin') {
        throw new HttpError(409, 'Built-in guidance is part of the service corpus and is restored on startup');
    }

    await KnowledgeChunk.deleteMany({ document: document._id });
    await document.deleteOne();
    invalidateChunkCache();
};

const reindexAll = async () => {
    const client = getEmbeddingClient();
    const documents = await KnowledgeDocument.find();

    for (const document of documents) {
        await indexDocument(document);
    }

    return {
        documents: documents.length,
        chunks: await KnowledgeChunk.countDocuments({ embeddingSpace: client.space }),
        embedding: client.info(),
    };
};

const counts = async () => {
    const client = getEmbeddingClient();
    const [documents, chunks] = await Promise.all([
        KnowledgeDocument.countDocuments(),
        KnowledgeChunk.countDocuments({ embeddingSpace: client.space }),
    ]);

    return { documents, chunks, space: client.space };
};

module.exports = {
    syncOnStartup,
    loadChunks,
    listDocuments,
    addDocuments,
    deleteDocument,
    reindexAll,
    counts,
    getStartupWarning: () => startupWarning,
};
