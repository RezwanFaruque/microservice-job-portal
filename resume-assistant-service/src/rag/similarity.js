const { tokenize } = require('./embeddings');

const cosine = (left, right) => {
    const length = Math.min(left?.length || 0, right?.length || 0);
    let dot = 0;
    let leftNorm = 0;
    let rightNorm = 0;

    for (let index = 0; index < length; index += 1) {
        dot += left[index] * right[index];
        leftNorm += left[index] * left[index];
        rightNorm += right[index] * right[index];
    }

    if (leftNorm === 0 || rightNorm === 0) {
        return 0;
    }

    return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
};

const jaccard = (leftTokens, rightTokens) => {
    const left = leftTokens instanceof Set ? leftTokens : new Set(leftTokens);
    const right = rightTokens instanceof Set ? rightTokens : new Set(rightTokens);
    let intersection = 0;

    for (const token of left) {
        if (right.has(token)) {
            intersection += 1;
        }
    }

    const union = left.size + right.size - intersection;
    return union === 0 ? 0 : intersection / union;
};

const FOCUS_CATEGORIES = {
    summary: 'summary',
    profile: 'summary',
    objective: 'summary',
    experience: 'experience',
    work: 'experience',
    employment: 'experience',
    skills: 'skills',
    'technical-skills': 'skills',
    education: 'education',
    projects: 'projects',
    project: 'projects',
};

const categoryForFocus = (focus) => FOCUS_CATEGORIES[String(focus || '').trim().toLowerCase()] || '';

const rankChunks = (chunks, queryVector, queryTokens, { focusCategory = '', limit = 6 } = {}) => {
    const querySet = new Set(queryTokens);
    const ranked = chunks.map((chunk) => {
        const cosineScore = cosine(queryVector, chunk.embedding);
        const lexicalScore = jaccard(querySet, tokenize(`${chunk.title} ${chunk.content}`));
        let score = (0.75 * cosineScore) + (0.25 * lexicalScore);

        if (focusCategory && chunk.category === focusCategory) {
            score += 0.05;
        }

        return {
            ...chunk,
            score,
        };
    });

    ranked.sort((left, right) => right.score - left.score);
    return ranked.slice(0, limit);
};

const mergeByDocument = (groups, limit = 6) => {
    const merged = new Map();

    for (const chunks of groups) {
        for (const chunk of chunks) {
            const key = String(chunk.document);
            const existing = merged.get(key);
            if (!existing || chunk.score > existing.score) {
                merged.set(key, chunk);
            }
        }
    }

    return [...merged.values()]
        .sort((left, right) => right.score - left.score)
        .slice(0, limit);
};

module.exports = {
    cosine,
    jaccard,
    categoryForFocus,
    rankChunks,
    mergeByDocument,
};
