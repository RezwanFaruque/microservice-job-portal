const mongoose = require('mongoose');

const suggestionLogSchema = new mongoose.Schema({
    userId: { type: String, required: true, index: true },
    mode: { type: String, required: true },
    targetRole: { type: String, default: '' },
    focus: { type: String, default: '' },
    provider: { type: String, required: true },
    model: { type: String, required: true },
    summary: { type: String, default: '' },
    suggestions: { type: [mongoose.Schema.Types.Mixed], default: [] },
    missing: { type: [String], default: [] },
    keywords: {
        present: { type: [String], default: [] },
        missing: { type: [String], default: [] },
    },
    sources: { type: [mongoose.Schema.Types.Mixed], default: [] },
    usage: {
        promptTokens: { type: Number },
        completionTokens: { type: Number },
    },
}, { timestamps: true });

suggestionLogSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('SuggestionLog', suggestionLogSchema);
