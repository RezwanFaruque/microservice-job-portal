const STOPWORDS = new Set([
    'a', 'an', 'the', 'and', 'or', 'to', 'of', 'for', 'in', 'on', 'with', 'by', 'from', 'at', 'as',
    'is', 'are', 'was', 'were', 'be', 'been', 'being', 'that', 'this', 'it', 'its', 'into', 'over',
    'your', 'you', 'we', 'our', 'their', 'they', 'them', 'i', 'my', 'me', 'not', 'but', 'if', 'than',
    'then', 'so', 'such', 'can', 'will', 'just', 'about', 'using', 'use', 'used', 'resume', 'section',
]);

const tokenize = (text) => String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, ' ')
    .split(/[\s-]+/)
    .map((token) => token.replace(/\.+$/g, ''))
    .filter((token) => token.length > 1 && !STOPWORDS.has(token));

const embedTokens = (tokens, dimensions) => {
    const vector = new Array(dimensions).fill(0);

    const add = (token, weight) => {
        let hash = 2166136261;
        for (let index = 0; index < token.length; index += 1) {
            hash ^= token.charCodeAt(index);
            hash = Math.imul(hash, 16777619);
        }
        hash >>>= 0;
        vector[hash % dimensions] += ((hash & 1) === 0 ? 1 : -1) * weight;
    };

    for (let index = 0; index < tokens.length; index += 1) {
        add(tokens[index], 1);
        if (index > 0) {
            add(`${tokens[index - 1]}_${tokens[index]}`, 0.75);
        }
    }

    let norm = 0;
    for (const value of vector) {
        norm += value * value;
    }
    norm = Math.sqrt(norm);

    if (norm === 0) {
        return vector;
    }

    return vector.map((value) => value / norm);
};

const embedText = (text, dimensions) => embedTokens(tokenize(text), dimensions);

class LocalEmbeddingClient {
    constructor({ dimensions = 256 } = {}) {
        this.name = 'local';
        this.adapter = 'local';
        this.model = 'hashing-trick-v1';
        this.dimensions = dimensions;
        this.supportsEmbeddings = true;
        this.requiresKey = false;
    }

    isConfigured() {
        return this.dimensions > 0;
    }

    info() {
        return {
            name: this.name,
            adapter: this.adapter,
            model: this.model,
            dimensions: this.dimensions,
            configured: true,
            space: this.space,
        };
    }

    get space() {
        return `local:${this.model}:${this.dimensions}`;
    }

    async embed(texts) {
        return texts.map((text) => embedText(text, this.dimensions));
    }
}

module.exports = {
    STOPWORDS,
    tokenize,
    embedText,
    LocalEmbeddingClient,
};
