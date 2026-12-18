const { HttpError } = require('../errors');

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const clip = (value, max) => String(value ?? '').trim().slice(0, max);

const isValidContent = (content) => {
    if (typeof content === 'string') {
        return content.trim().length > 0 && content.length <= 8000;
    }

    if (Array.isArray(content)) {
        return content.length > 0
            && content.length <= 40
            && content.every((item) => item !== null && item !== undefined)
            && JSON.stringify(content).length <= 8000;
    }

    if (isPlainObject(content)) {
        return Object.keys(content).length > 0 && JSON.stringify(content).length <= 8000;
    }

    return false;
};

const normalizeSection = (section, index) => {
    if (!isPlainObject(section)) {
        throw new HttpError(400, 'Each section must be an object');
    }

    const key = clip(section.key, 80);
    const title = clip(section.title, 120);

    if (!key || !title) {
        throw new HttpError(400, 'Sections need a key, title, non-null content, and an optional numeric order');
    }

    if (!isValidContent(section.content)) {
        throw new HttpError(400, 'Section content must be text, a list, or an object within the size limit');
    }

    if (section.order !== undefined && (typeof section.order !== 'number' || !Number.isFinite(section.order))) {
        throw new HttpError(400, 'Section order must be a number');
    }

    return {
        key,
        title,
        content: section.content,
        order: section.order ?? index,
    };
};

const normalizeSkills = (skills) => {
    if (skills === undefined || skills === null || skills === '') {
        return [];
    }

    let list = [];
    if (Array.isArray(skills)) {
        list = skills;
    } else if (typeof skills === 'string') {
        list = skills.split(',');
    } else {
        throw new HttpError(400, 'Skills must be a list of strings or a comma-separated string');
    }

    return list.map((skill) => clip(skill, 60)).filter(Boolean).slice(0, 40);
};

const normalizeJob = (job) => {
    if (job === undefined || job === null) {
        return null;
    }

    if (!isPlainObject(job)) {
        throw new HttpError(400, 'Job must be an object');
    }

    const normalized = {
        title: clip(job.title, 160),
        description: clip(job.description, 8000),
        location: clip(job.location, 160),
        jobType: clip(job.jobType, 40),
    };

    if (!normalized.title && !normalized.description) {
        return null;
    }

    return normalized;
};

const normalizeSuggestionInput = (body, { mode }) => {
    if (!isPlainObject(body)) {
        throw new HttpError(400, 'Request body must be a JSON object');
    }

    let sections = body.sections;
    if (!Array.isArray(sections) && mode === 'rewrite' && body.content !== undefined) {
        sections = [{
            key: body.sectionKey || 'section',
            title: body.sectionTitle || body.sectionKey || 'Section',
            content: body.content,
            order: 0,
        }];
    }

    if (!Array.isArray(sections) || sections.length < 1 || sections.length > 30) {
        throw new HttpError(400, 'Provide between 1 and 30 resume sections');
    }

    const normalizedSections = sections.map(normalizeSection);
    if (JSON.stringify(normalizedSections).length > 30000) {
        throw new HttpError(400, 'Resume content is too large');
    }

    let focus = clip(body.focus, 80);
    if (!focus && mode === 'rewrite' && normalizedSections.length === 1) {
        focus = normalizedSections[0].key;
    }

    if (focus && !normalizedSections.some((section) => section.key === focus)) {
        throw new HttpError(400, 'Focus must match a section key');
    }

    if (mode === 'rewrite' && !focus) {
        throw new HttpError(400, 'Rewrite needs a focus section key when more than one section is sent');
    }

    const job = normalizeJob(body.job);
    if (mode === 'tailor' && !job) {
        throw new HttpError(400, 'Tailoring needs a job title or description');
    }

    return {
        mode,
        sections: normalizedSections,
        focus,
        targetRole: clip(body.targetRole, 120),
        skills: normalizeSkills(body.skills),
        job,
        instruction: clip(body.instruction, 500),
    };
};

const normalizeKnowledgeDocument = (body) => {
    if (!isPlainObject(body)) {
        throw new HttpError(400, 'Each knowledge document must be an object');
    }

    const title = clip(body.title, 140);
    const category = clip(body.category, 40).toLowerCase();
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    const tags = Array.isArray(body.tags)
        ? body.tags.map((tag) => clip(tag, 40).toLowerCase()).filter(Boolean).slice(0, 12)
        : [];

    if (!title || !category) {
        throw new HttpError(400, 'Knowledge documents need a title and a category');
    }

    if (content.length < 80 || content.length > 20000) {
        throw new HttpError(400, 'Knowledge content must be between 80 and 20000 characters');
    }

    return { title, category, content, tags };
};

const normalizeKnowledgeInput = (body) => {
    if (!isPlainObject(body)) {
        throw new HttpError(400, 'Request body must be a JSON object');
    }

    const documents = Array.isArray(body.documents) ? body.documents : [body];
    if (documents.length < 1 || documents.length > 20) {
        throw new HttpError(400, 'Send one knowledge document or up to 20 in documents');
    }

    return documents.map(normalizeKnowledgeDocument);
};

module.exports = {
    normalizeSuggestionInput,
    normalizeKnowledgeInput,
};
