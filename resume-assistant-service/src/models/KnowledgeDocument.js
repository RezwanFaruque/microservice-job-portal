const mongoose = require('mongoose');

const knowledgeDocumentSchema = new mongoose.Schema({
    slug: { type: String, trim: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    category: { type: String, required: true, trim: true, maxlength: 40 },
    tags: { type: [String], default: [] },
    content: { type: String, required: true },
    source: { type: String, required: true, default: 'admin' },
    embeddingSpace: { type: String, default: '' },
    chunkCount: { type: Number, default: 0 },
    createdBy: { type: String },
}, { timestamps: true });

knowledgeDocumentSchema.index({ slug: 1 }, { unique: true, sparse: true });
knowledgeDocumentSchema.index({ category: 1, source: 1 });

module.exports = mongoose.model('KnowledgeDocument', knowledgeDocumentSchema);
