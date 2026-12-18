const test = require('node:test');
const assert = require('node:assert/strict');
const { embedText, tokenize } = require('../src/rag/embeddings');
const { cosine, mergeByDocument, rankChunks } = require('../src/rag/similarity');
const { chunkText } = require('../src/rag/chunker');
const { keywordOverlap } = require('../src/rag/keywords');
const { builtinDocuments } = require('../src/rag/corpus');
const { parseAssistantJson } = require('../src/rag/parse');
const { normalizeResult } = require('../src/rag/prompts');
const { ModelOutputError } = require('../src/errors');

const library = () => {
    const chunks = [];

    for (const document of builtinDocuments) {
        for (const content of chunkText(document.content)) {
            const text = `${document.title}\n${content}`;
            chunks.push({
                document: document.slug,
                title: document.title,
                category: document.category,
                content,
                embedding: embedText(text, 256),
            });
        }
    }

    return chunks;
};

const search = (query, focusCategory = '') => {
    const chunks = library();
    return rankChunks(chunks, embedText(query, 256), tokenize(query), {
        focusCategory,
        limit: 4,
    });
};

test('local embeddings rank related resume text above unrelated text', () => {
    const query = embedText('Developed Node.js APIs for a hiring portal', 256);
    const related = embedText('Built Node.js APIs used by recruiters', 256);
    const unrelated = embedText('oil painting watercolor gallery exhibition canvas', 256);

    assert.ok(cosine(query, related) > cosine(query, unrelated));
});

test('retrieval prefers experience guidance for duty-style bullets', () => {
    const ranked = search('Responsible for developing REST APIs and the bullets have no metrics or numbers');
    assert.ok(
        ['experience', 'quantification', 'mistakes', 'action-verbs'].includes(ranked[0].category),
        `${ranked[0].title} (${ranked[0].category})`,
    );
});

test('retrieval prefers education guidance for degree questions', () => {
    const ranked = search('Where should GPA degree school and coursework go on a student resume', 'education');
    assert.equal(ranked[0].category, 'education');
});

test('chunker keeps short text whole and splits long text', () => {
    assert.deepEqual(chunkText(''), []);
    assert.deepEqual(chunkText('One short paragraph.'), ['One short paragraph.']);

    const paragraph = Array.from({ length: 40 }, () => 'Developed a service and documented the result for reviewers.').join(' ');
    const chunks = chunkText(paragraph, { maxChars: 180, overlap: 40 });
    assert.ok(chunks.length > 1);
    assert.ok(chunks.every((chunk) => chunk.length <= 180 + 40));
});

test('keyword overlap reports posting terms that are absent from the resume', () => {
    const overlap = keywordOverlap(
        'Developed Node.js APIs and maintained MongoDB collections.',
        'We need a backend engineer with Node.js, PostgreSQL, and Docker experience for this role.',
    );

    assert.ok(overlap.present.includes('node.js'));
    assert.ok(overlap.missing.includes('postgresql'));
    assert.ok(overlap.missing.includes('docker'));

    const dotted = keywordOverlap('Built REST APIs', 'Build REST APIs. Docker is required.');
    assert.ok(dotted.present.includes('apis'));
    assert.ok(dotted.missing.every((token) => !token.endsWith('.')));
});

test('parser accepts fenced JSON and ignores surrounding prose', () => {
    const fenced = parseAssistantJson('```json\n{"summary":"Tightened the summary","suggestions":[]}\n```');
    assert.equal(fenced.summary, 'Tightened the summary');

    const wrapped = parseAssistantJson('Here you go:\n{"summary":"Ok","suggestions":[{"sectionKey":"skills","severity":"urgent","issue":"The skills list is unordered"}]}\nThanks');
    const normalized = normalizeResult(wrapped, { present: ['node.js'], missing: ['docker'] });
    assert.equal(normalized.suggestions[0].severity, 'medium');
    assert.deepEqual(normalized.keywords.missing, ['docker']);
});

test('parser rejects non-json model output', () => {
    assert.throws(() => parseAssistantJson('I cannot help with that.'), ModelOutputError);
});

test('retrieval keeps one chunk per guidance document', () => {
    const merged = mergeByDocument([
        [
            { document: 'a', title: 'A', score: 0.2 },
            { document: 'b', title: 'B', score: 0.4 },
        ],
        [
            { document: 'a', title: 'A later', score: 0.5 },
        ],
    ], 2);

    assert.deepEqual(merged.map((chunk) => chunk.title), ['A later', 'B']);
});

test('builtin corpus covers the main resume sections', () => {
    const categories = new Set(builtinDocuments.map((document) => document.category));
    for (const category of ['summary', 'experience', 'skills', 'education', 'projects', 'tailoring', 'quantification']) {
        assert.ok(categories.has(category), category);
    }
    assert.ok(library().length >= builtinDocuments.length);
});
