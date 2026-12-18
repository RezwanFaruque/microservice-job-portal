const { sectionToText } = require('./prompts');

const GERUNDS = {
    developing: 'Developed',
    managing: 'Managed',
    leading: 'Led',
    creating: 'Created',
    building: 'Built',
    designing: 'Designed',
    maintaining: 'Maintained',
    implementing: 'Implemented',
    writing: 'Wrote',
    testing: 'Tested',
    deploying: 'Deployed',
    supporting: 'Supported',
    coordinating: 'Coordinated',
    analyzing: 'Analyzed',
    analysing: 'Analysed',
    improving: 'Improved',
    optimizing: 'Optimized',
    optimising: 'Optimised',
    automating: 'Automated',
    integrating: 'Integrated',
    monitoring: 'Monitored',
    documenting: 'Documented',
    delivering: 'Delivered',
    owning: 'Owned',
    running: 'Ran',
    handling: 'Handled',
};

const LEAD = /^(responsible for|duties included|tasked with|worked on|helped with)\s+/i;

const findSection = (sections, keys) => {
    const names = keys.map((key) => key.toLowerCase());
    return (sections || []).find((section) => {
        const key = String(section.key || '').toLowerCase();
        const title = String(section.title || '').toLowerCase();
        return names.some((name) => key === name || title.includes(name));
    });
};

const rewriteLine = (line) => {
    const prefixMatch = String(line).match(/^(\s*(?:[-*•]\s*)?)(.*)$/);
    const prefix = prefixMatch[1];
    const body = prefixMatch[2];
    const lead = body.match(LEAD);

    if (!lead) {
        return line;
    }

    const rest = body.slice(lead[0].length).trim();
    const kind = lead[1].toLowerCase();

    if (!rest) {
        return line;
    }

    if (kind === 'worked on' || kind === 'helped with') {
        return `${prefix}Contributed to ${rest}`;
    }

    const gerund = rest.match(/^([A-Za-z]+ing)\b([\s\S]*)$/);
    if (gerund && GERUNDS[gerund[1].toLowerCase()]) {
        return `${prefix}${GERUNDS[gerund[1].toLowerCase()]}${gerund[2]}`;
    }

    return `${prefix}${rest.charAt(0).toUpperCase()}${rest.slice(1)}`;
};

const rewriteDutyText = (text) => String(text || '')
    .split('\n')
    .map((line) => rewriteLine(line))
    .join('\n');

const evidenceFor = (chunks, category) => (chunks || [])
    .filter((chunk) => chunk.category === category)
    .slice(0, 2)
    .map((chunk) => chunk.title)
    .filter(Boolean);

const wordCount = (text) => {
    const words = String(text || '').trim().match(/[A-Za-z0-9+#.][A-Za-z0-9+#.']*/g);
    return words ? words.length : 0;
};

const heuristicSuggest = (context) => {
    const sections = context.sections || [];
    const chunks = context.chunks || [];
    const suggestions = [];
    const missing = [];
    const experience = findSection(sections, ['experience', 'work', 'employment']);
    const summary = findSection(sections, ['summary', 'profile', 'objective']);
    const skills = findSection(sections, ['skills', 'technical skills', 'technical-skills']);
    const focusSection = context.focus
        ? sections.find((section) => section.key === context.focus)
        : null;

    const considerExperience = !context.focus || context.focus === experience?.key;
    if (experience && considerExperience) {
        const body = sectionToText(experience);
        if (/responsible for|duties included|worked on|helped with|tasked with/i.test(body)) {
            suggestions.push({
                sectionKey: experience.key,
                severity: 'high',
                issue: 'Bullets describe duties instead of outcomes.',
                suggestion: 'Start each line with a past-tense verb and keep only facts already written in the resume. Put a real result first when you have one.',
                rewritten: rewriteDutyText(body),
                evidence: evidenceFor(chunks, 'experience'),
            });
        }

        if (body && !/\d/.test(body)) {
            suggestions.push({
                sectionKey: experience.key,
                severity: 'medium',
                issue: 'Experience does not show a quantity.',
                suggestion: 'Add a count, duration, frequency, or rate you can verify. Leave the number out until you have it.',
                rewritten: '',
                evidence: evidenceFor(chunks, 'quantification'),
            });
            missing.push('A verified quantity in the experience section');
        }
    }

    const considerSummary = !context.focus || context.focus === summary?.key;
    if (considerSummary) {
        if (!summary) {
            suggestions.push({
                sectionKey: 'summary',
                severity: 'medium',
                issue: 'The resume has no professional summary.',
                suggestion: context.targetRole
                    ? `Add two or three sentences aimed at ${context.targetRole}, using roles and tools already listed elsewhere.`
                    : 'Add two or three sentences that name the role you want and the skills already listed elsewhere.',
                rewritten: '',
                evidence: evidenceFor(chunks, 'summary'),
            });
            missing.push('Professional summary');
        } else {
            const words = wordCount(sectionToText(summary));
            if (words > 0 && (words < 25 || words > 80)) {
                suggestions.push({
                    sectionKey: summary.key,
                    severity: 'low',
                    issue: words < 25
                        ? 'The summary is too short to show scope.'
                        : 'The summary is longer than a recruiter will read.',
                    suggestion: 'Keep the summary between 25 and 80 words. Name the target role, the strongest skill already on the resume, and one real outcome.',
                    rewritten: '',
                    evidence: evidenceFor(chunks, 'summary'),
                });
            }
        }
    }

    const missingTerms = context.keywords?.missing || [];
    const tailorMode = context.mode === 'tailor' || missingTerms.length > 0;
    if (tailorMode && missingTerms.length && (!context.focus || context.focus === (skills?.key || context.focus))) {
        const sectionKey = context.focus || skills?.key || 'skills';
        suggestions.push({
            sectionKey,
            severity: 'high',
            issue: 'The job posting uses terms that do not appear in the resume.',
            suggestion: `Where the work already happened, add only the terms you have used: ${missingTerms.slice(0, 8).join(', ')}. Leave out any term you have not used.`,
            rewritten: '',
            evidence: evidenceFor(chunks, 'tailoring'),
        });
        missing.push(`Job terms not in the resume: ${missingTerms.slice(0, 8).join(', ')}`);
    }

    if (context.mode === 'rewrite' && focusSection) {
        const rewritten = rewriteDutyText(sectionToText(focusSection));
        const alreadyCovered = suggestions.some((item) => item.sectionKey === focusSection.key && item.rewritten);
        if (!alreadyCovered) {
            suggestions.unshift({
                sectionKey: focusSection.key,
                severity: 'medium',
                issue: 'This section can be tightened without adding new facts.',
                suggestion: 'Keep every employer, date, tool, and result that is already true. Change only weak lead-ins.',
                rewritten,
                evidence: evidenceFor(chunks, 'experience'),
            });
        }
    }

    const limited = context.mode === 'rewrite' ? suggestions.slice(0, 2) : suggestions.slice(0, 6);
    const summaryText = limited.length
        ? `Found ${limited.length} change${limited.length === 1 ? '' : 's'} from the resume guidance library.`
        : 'The supplied resume already follows the main patterns in the guidance library.';

    return {
        summary: summaryText,
        suggestions: limited,
        missing,
    };
};

module.exports = {
    findSection,
    rewriteLine,
    rewriteDutyText,
    heuristicSuggest,
};
