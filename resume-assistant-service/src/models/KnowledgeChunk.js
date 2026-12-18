const mongoose = require('mongoose');

const knowledgeChunkSchema = new mongoose.Schema({
    document: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'KnowledgeDocument',
        required: true,
        index: true,
    },
    title: { type: String, required: true },
    category: { type: String, required: true },
    tags: { type: [String], default: [] },
    content: { type: String, required: true },
    embedding: { type: [Number], required: true },
    embeddingSpace: { type: String, required: true, index: true },
    source: { type: String, required: true },
    position: { type: Number, required: true },
}, { timestamps: true });

knowledgeChunkSchema.index({ embeddingSpace: 1, category: 1 });

module.exports = mongoose.model('KnowledgeChunk', knowledgeChunkSchema);
