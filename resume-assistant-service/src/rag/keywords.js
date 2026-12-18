const { tokenize } = require('./embeddings');

const NOISE = new Set([
    'job', 'role', 'work', 'team', 'teams', 'year', 'years', 'including', 'across', 'within',
    'ability', 'strong', 'experience', 'experienced', 'looking', 'seek', 'seeking', 'required',
    'requirements', 'responsibility', 'responsibilities', 'preferred', 'plus', 'must', 'will',
    'build', 'built', 'need', 'needs', 'make', 'makes', 'well', 'have', 'has', 'had',
    'candidate', 'candidates', 'position', 'company', 'join', 'our', 'we', 'you', 'their',
]);

const significantTokens = (text) => tokenize(text).filter((token) => token.length > 2 && !NOISE.has(token));

const keywordOverlap = (resumeText, jobText, limit = 12) => {
    const resumeTokens = new Set(significantTokens(resumeText));
    const counts = new Map();

    for (const token of significantTokens(jobText)) {
        counts.set(token, (counts.get(token) || 0) + 1);
    }

    const ranked = [...counts.entries()]
        .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
        .map(([token]) => token);
    const present = [];
    const missing = [];

    for (const token of ranked) {
        if (resumeTokens.has(token)) {
            if (present.length < limit) {
                present.push(token);
            }
        } else if (missing.length < limit) {
            missing.push(token);
        }
    }

    return { present, missing };
};

module.exports = {
    keywordOverlap,
    significantTokens,
};
