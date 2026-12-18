const { heuristicSuggest } = require('../rag/heuristic');

class MockProvider {
    constructor() {
        this.name = 'mock';
        this.adapter = 'mock';
        this.model = 'heuristic';
        this.requiresKey = false;
        this.supportsEmbeddings = false;
    }

    isConfigured() {
        return true;
    }

    info() {
        return {
            name: this.name,
            adapter: this.adapter,
            model: this.model,
            configured: true,
            embeddings: false,
        };
    }

    async chat({ context }) {
        const drafted = context
            ? heuristicSuggest(context)
            : {
                summary: 'Mock provider is ready.',
                suggestions: [],
                missing: [],
            };

        return {
            content: JSON.stringify(drafted),
            model: this.model,
            provider: this.name,
            usage: {
                promptTokens: 0,
                completionTokens: 0,
            },
        };
    }
}

module.exports = {
    MockProvider,
};
