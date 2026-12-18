const test = require('node:test');
const assert = require('node:assert/strict');
const { heuristicSuggest, rewriteDutyText } = require('../src/rag/heuristic');
const { MockProvider } = require('../src/llm/mock');
const { normalizeSuggestionInput } = require('../src/validation/input');
const { HttpError } = require('../src/errors');

test('duty lines become past-tense verbs without new facts', () => {
    const rewritten = rewriteDutyText([
        'Responsible for developing REST APIs',
        'Worked on the billing service',
        'Helped with deployments',
    ].join('\n'));

    assert.match(rewritten, /Developed REST APIs/);
    assert.match(rewritten, /Contributed to the billing service/);
    assert.match(rewritten, /Contributed to deployments/);
    assert.doesNotMatch(rewritten, /\d/);
});

test('mock provider returns grounded suggestions for weak bullets', async () => {
    const provider = new MockProvider();
    const completion = await provider.chat({
        context: {
            mode: 'suggest',
            targetRole: 'Backend engineer',
            sections: [
                {
                    key: 'experience',
                    title: 'Experience',
                    content: 'Responsible for developing REST APIs for the hiring team',
                },
            ],
            chunks: [
                { title: 'Experience bullets', category: 'experience', content: 'Replace Responsible for.' },
                { title: 'Quantification without invented numbers', category: 'quantification', content: 'Do not invent a percentage.' },
            ],
            keywords: { present: [], missing: ['postgresql'] },
        },
    });
    const body = JSON.parse(completion.content);

    assert.equal(completion.provider, 'mock');
    assert.match(body.suggestions[0].rewritten, /Developed REST APIs/);
    assert.ok(body.suggestions.some((item) => item.evidence.includes('Quantification without invented numbers')));
    assert.ok(body.missing.some((item) => item.includes('postgresql')));
});

test('suggestion input matches resume sections and rejects a tailor request without a job', () => {
    const input = normalizeSuggestionInput({
        targetRole: 'Backend engineer',
        skills: 'Node.js, MongoDB',
        sections: [
            { key: 'summary', title: 'Summary', content: 'Backend engineer who builds hiring APIs.', order: 0 },
        ],
    }, { mode: 'suggest' });

    assert.deepEqual(input.skills, ['Node.js', 'MongoDB']);
    assert.equal(input.sections[0].key, 'summary');

    assert.throws(
        () => normalizeSuggestionInput({ sections: input.sections }, { mode: 'tailor' }),
        (error) => error instanceof HttpError && error.status === 400,
    );
});

test('rewrite accepts a single block of text', () => {
    const input = normalizeSuggestionInput({
        sectionKey: 'experience',
        sectionTitle: 'Experience',
        content: 'Responsible for maintaining the production auth service',
    }, { mode: 'rewrite' });

    assert.equal(input.focus, 'experience');
    assert.equal(input.sections[0].content, 'Responsible for maintaining the production auth service');
});
