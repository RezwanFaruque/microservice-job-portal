const { sendError } = require('../errors');
const knowledgeService = require('../services/knowledgeService');
const { normalizeKnowledgeInput } = require('../validation/input');

const listKnowledge = async (req, res) => {
    try {
        const documents = await knowledgeService.listDocuments({
            category: req.query.category ? String(req.query.category).trim().toLowerCase() : '',
            source: req.query.source ? String(req.query.source).trim().toLowerCase() : '',
        });
        return res.status(200).json({ documents });
    } catch (error) {
        return sendError(res, error);
    }
};

const addKnowledge = async (req, res) => {
    try {
        const documents = normalizeKnowledgeInput(req.body);
        const saved = await knowledgeService.addDocuments(documents, String(req.admin.adminId));
        return res.status(201).json({
            message: 'Knowledge added',
            documents: saved.map((document) => ({
                id: String(document._id),
                title: document.title,
                category: document.category,
                tags: document.tags,
                source: document.source,
                chunkCount: document.chunkCount,
                embeddingSpace: document.embeddingSpace,
            })),
        });
    } catch (error) {
        return sendError(res, error);
    }
};

const deleteKnowledge = async (req, res) => {
    try {
        await knowledgeService.deleteDocument(req.params.id);
        return res.status(200).json({ message: 'Knowledge document deleted' });
    } catch (error) {
        return sendError(res, error);
    }
};

const reindexKnowledge = async (req, res) => {
    try {
        const result = await knowledgeService.reindexAll();
        return res.status(200).json({
            message: 'Knowledge reindexed',
            ...result,
        });
    } catch (error) {
        return sendError(res, error);
    }
};

module.exports = {
    listKnowledge,
    addKnowledge,
    deleteKnowledge,
    reindexKnowledge,
};
