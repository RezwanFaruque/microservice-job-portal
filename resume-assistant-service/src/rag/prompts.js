const SEVERITIES = new Set(['high', 'medium', 'low']);

const clip = (value, max) => String(value ?? '').trim().slice(0, max);

const sectionToText = (section) => {
    const content = section?.content;

    if (typeof content === 'string') {
        return content.trim();
    }

    if (Array.isArray(content)) {
        return content
            .map((item) => (typeof item === 'string' ? item : JSON.stringify(item)))
            .join('\n');
    }

    if (content && typeof content === 'object') {
        return JSON.stringify(content);
    }

    return '';
};

const sectionsToText = (sections) => (sections || [])
    .map((section) => `${section.title}\n${sectionToText(section)}`)
    .join('\n\n');

const buildQuery = ({ mode, sections, focus, targetRole, skills, job }) => {
    const focused = focus
        ? sections.filter((section) => section.key === focus)
        : sections;
    const source = focused.length ? focused : sections;

    return [
        mode,
        targetRole,
        (skills || []).join(' '),
        job?.title,
        job?.description ? String(job.description).slice(0, 1500) : '',
        sectionsToText(source).slice(0, 2000),
    ].filter(Boolean).join('\n');
};

const buildMessages = ({ mode, sections, focus, targetRole, skills, job, keywords, chunks, instruction }) => {
    const guidance = chunks.map((chunk, index) => (
        `[${index + 1}] ${chunk.title} (${chunk.category})\n${chunk.content.slice(0, 900)}`
    )).join('\n\n');
    const resume = (sections || []).map((section) => ({
        key: section.key,
        title: section.title,
        content: section.content,
        focus: focus ? section.key === focus : true,
    }));

    const system = [
        'You are a resume writing assistant. Ground every suggestion in the retrieved guidance and in facts the candidate already supplied.',
        'Never invent employers, job titles, dates, degrees, tools, locations, or metrics that are not in the resume or the job text.',
        'When impact is unquantified, name the kind of number the candidate should add. Do not fabricate a number.',
        'Rewrites must keep the candidate\'s real facts and may only improve order, verbs, and clarity.',
        'Evidence values must be titles copied from the retrieved guidance.',
        'Return one JSON object and nothing else.',
        'Schema: {"summary":"string","suggestions":[{"sectionKey":"string","severity":"high|medium|low","issue":"string","suggestion":"string","rewritten":"string","evidence":["guidance title"]}],"missing":["string"]}',
    ].join(' ');

    const user = {
        mode,
        targetRole: targetRole || '',
        skills: skills || [],
        focus: focus || '',
        job: job || null,
        observedKeywordOverlap: keywords || { present: [], missing: [] },
        instruction: [
            mode === 'rewrite'
                ? 'Rewrite only the focused section. Return one suggestion with the rewritten text.'
                : mode === 'tailor'
                    ? 'Tailor wording to the job posting. Recommend a missing job term only when the resume could already support it, and say to leave it out otherwise.'
                    : 'Review the resume and return the highest-value changes. Limit suggestions to six.',
            instruction || '',
        ].filter(Boolean).join(' '),
        resume,
        retrievedGuidance: guidance,
    };

    return [
        { role: 'system', content: system },
        { role: 'user', content: JSON.stringify(user) },
    ];
};

const normalizeResult = (parsed, keywords) => {
    const suggestions = Array.isArray(parsed.suggestions) ? parsed.suggestions.slice(0, 8) : [];

    return {
        summary: clip(parsed.summary, 2000),
        suggestions: suggestions.map((item) => ({
            sectionKey: clip(item?.sectionKey, 80),
            severity: SEVERITIES.has(item?.severity) ? item.severity : 'medium',
            issue: clip(item?.issue, 1000),
            suggestion: clip(item?.suggestion, 2000),
            rewritten: clip(item?.rewritten, 4000),
            evidence: Array.isArray(item?.evidence)
                ? item.evidence.map((entry) => clip(entry, 200)).filter(Boolean).slice(0, 5)
                : [],
        })).filter((item) => item.issue || item.suggestion || item.rewritten),
        missing: Array.isArray(parsed.missing)
            ? parsed.missing.map((item) => clip(item, 300)).filter(Boolean).slice(0, 12)
            : [],
        keywords: keywords || { present: [], missing: [] },
    };
};

module.exports = {
    sectionToText,
    sectionsToText,
    buildQuery,
    buildMessages,
    normalizeResult,
};
