const builtinDocuments = [
    {
        slug: 'professional-summary',
        title: 'Professional summary',
        category: 'summary',
        tags: ['summary', 'profile', 'opening'],
        content: `A professional summary is two or three sentences, about 25 to 80 words, placed under the name. It tells a recruiter the target role, the kind of work the person has done, and one concrete strength. It is not an objective about what the candidate hopes to gain.

Write it from facts that already appear in the experience, projects, or skills. Name the role the person is aiming for, then the domain, then a proof point. A proof point is a tool, a system, a scale, or an outcome that is already true. If the resume has no measured outcome yet, say the kind of work and the tools, and do not invent a percentage.

Keep the first twelve words specific. "Backend engineer who builds Node.js APIs for hiring workflows" is stronger than "Hard-working professional seeking a challenging opportunity." Drop soft claims such as team player, go-getter, passionate, and detail-oriented unless a later bullet proves them.

Match the summary to one target role. A summary aimed at two unrelated jobs reads as unfocused. For a career change, lead with the transferable work and the target title, still using only real experience. For students and early-career candidates, a summary can mention the degree, one project, and the role they want. Avoid "I" and "my". The summary is implied to be about the candidate.`,
    },
    {
        slug: 'experience-bullets',
        title: 'Experience bullets',
        category: 'experience',
        tags: ['experience', 'bullets', 'verbs'],
        content: `Experience bullets show outcomes, not job descriptions. Replace openings such as "Responsible for", "Duties included", "Tasked with", "Worked on", and "Helped with". Start with a past-tense verb: Developed, Led, Reduced, Automated, Launched, Migrated, Designed.

Use a simple order: action, what it applied to, then the result when a real result exists. "Developed the application API used by the hiring team" is acceptable when no metric was recorded. "Developed the application API and cut review time by 40%" is only acceptable when that 40% is true.

One bullet, one idea. If a line has two achievements, split it. Keep most bullets to one or two lines. Put the strongest bullet first under each role. Drop bullets that only repeat the job title.

Do not turn a duty into a fake achievement. "Responsible for developing REST APIs" becomes "Developed REST APIs" and then keeps the real object of the work, such as the product, the user, or the system. If the original line has no object, ask the candidate which system they built instead of guessing.

List employers, titles, and dates exactly as the candidate supplied them. The assistant may reorder words inside a bullet. It may not add a company, a promotion, or a technology that the candidate did not mention.`,
    },
    {
        slug: 'action-verbs',
        title: 'Action verbs by kind of work',
        category: 'action-verbs',
        tags: ['verbs', 'bullets'],
        content: `Choose a verb that matches the work. Building software: Developed, Built, Implemented, Designed, Refactored, Automated, Integrated, Deployed, Tested. Running a service: Operated, Monitored, Resolved, Maintained, Hardened. Analysis: Analyzed, Forecast, Modeled, Audited, Diagnosed. Leadership: Led, Mentored, Hired, Scoped, Prioritized, Coordinated. Communication: Documented, Presented, Negotiated, Wrote.

Avoid weak verbs when a precise one is true: helped, worked, did, made, handled, assisted. "Assisted" is fair when the candidate truly supported someone else's work. Do not upgrade "assisted" to "led".

Vary verbs across neighboring bullets so the section does not read as a list of "Developed" five times. Keep tense consistent: past tense for previous roles, present tense for the current role if the candidate is still in it.

Gerund openings such as "Developing APIs for the billing service" should become "Developed APIs for the billing service" for a past role. Keep the object of the sentence. Do not add a team size, a revenue number, or a customer count that was not in the original line.`,
    },
    {
        slug: 'quantification',
        title: 'Quantification without invented numbers',
        category: 'quantification',
        tags: ['metrics', 'impact', 'numbers'],
        content: `Numbers make scope visible: people, requests, records, latency, money, time, frequency, or error rate. A bullet with a true number is easier to trust than a bullet that says "significantly improved".

Only use a number the candidate already wrote, or a number they confirm. Never estimate a percentage to make a bullet look stronger. If the line has no quantity, say which kind of number would help: how many users, how often the job ran, how long it took, or what changed after the work shipped.

Honest substitutes for a missing metric are scope words that are still factual: the name of the system, the team that used it, the environment (production or internal), and the cadence (daily, weekly, each release). "Maintained the production auth service" is stronger than "Responsible for maintenance" and it does not invent a metric.

Ranges the candidate stated are fine. Rounding a number they stated is fine. Changing 12 percent to 20 percent is not. If two numbers conflict inside the resume, point out the conflict instead of picking one.

When suggesting a rewrite of an unquantified bullet, return the cleaned sentence without a new digit, and put the request for a real figure in the suggestion text.`,
    },
    {
        slug: 'skills-and-ats',
        title: 'Skills and ATS keywords',
        category: 'skills',
        tags: ['skills', 'ats', 'keywords'],
        content: `A skills section is a scannable list of tools and methods the candidate can use in an interview. Group them when the list is long: languages, frameworks, data stores, cloud, practices. Prefer the spelling a job posting uses when the candidate truly has that skill. Node.js and Node are the same skill; pick one spelling and keep it.

Applicant tracking systems match tokens. If the posting says PostgreSQL and the resume says Postgres, include the posting's spelling when it is the same tool. Do not add a keyword the candidate has never used in order to pass a filter. A keyword with no supporting bullet is easy to challenge in an interview and is a misrepresentation.

Put a skill in the skills list and, when it matters, also in the bullet where it was used. "React" alone is weaker than a project or job bullet that says what was built with React. Order skills with the target role's core tools first, then adjacent tools.

Leave off word-processor basics, soft-skill adjectives, and obsolete tools unless the posting asks for them. For a long career, show recent tools in the list and older tools only inside the role where they were used.

If the job text contains terms that are absent from the resume, report those terms as missing. The suggestion must tell the candidate to add a term only where they have done the work, and to leave it out otherwise.`,
    },
    {
        slug: 'projects',
        title: 'Projects',
        category: 'projects',
        tags: ['projects', 'portfolio'],
        content: `Projects carry people who have thin employment history, career changers, and anyone whose best work happened outside a job title. Each project needs a name, a one-line description of what it does, the candidate's own contribution, and the stack they actually used.

Write the contribution the way you would write a job bullet: verb, object, outcome if one exists. "Built a job search UI that filters roles by location" is a contribution. "A website using the MERN stack" is a label, not a contribution.

Link the project only if the candidate supplied a URL. Do not imply a production user base. School assignments are valid when the work is described plainly. Mark them as coursework if the candidate says so.

Three strong projects beat eight thin ones. Choose projects that share tools or problems with the target role. A project that uses a tool the job posting names is useful evidence, as long as the candidate wrote or operated that part.

Do not convert a tutorial clone into a product claim. If the candidate followed a course, the bullet can say what they implemented and what they changed. It should not say they launched a startup.`,
    },
    {
        slug: 'education',
        title: 'Education',
        category: 'education',
        tags: ['education', 'degree'],
        content: `Education lists the school, the degree or program, and the end date or expected end date the candidate provided. Add a concentration only when it helps the target role. GPA belongs on the resume when the candidate supplied it and it is strong for their market; do not calculate or guess a GPA.

Coursework can replace experience for students when the course produced a relevant artifact. Name the course and the artifact. Certifications go near education or in their own short list, with the issuer and the year the candidate gave. Do not add a certification because the job prefers it.

For experienced candidates, keep education short and below experience. For students and recent graduates, education can sit above experience, with projects close by. Honors stay only when the candidate listed them.

Never change a degree title to match a job's preferred qualification. If the posting asks for a computer science degree and the candidate studied another subject, leave the real degree and let projects carry the technical proof.`,
    },
    {
        slug: 'tailoring',
        title: 'Tailoring a resume to a job',
        category: 'tailoring',
        tags: ['tailoring', 'job description', 'keywords'],
        content: `Tailoring reorders and rephrases existing evidence so it lines up with one posting. Read the posting for the job title, the must-have tools, and the repeated responsibilities. Then mirror that language only where the resume already contains the work.

Lead the summary and the first bullets with the overlap: the posting's responsibilities that the candidate has done. Keep unrelated bullets when they show seniority, but they should not crowd out the matching work. A single resume version per application is normal. Do not maintain one generic resume that tries to fit every posting.

Missing terms are a gap report, not a writing assignment to invent experience. Split them into two groups in the suggestion: terms the candidate should add if a bullet already implies that work, and terms to leave out because nothing on the resume supports them. The model does not decide that the candidate secretly has a skill.

Preserve dates, employers, and titles while tailoring. Changing a title from "Software Engineer" to the posting's "Staff Engineer" is a fabrication. Echoing the posting's verb for work the candidate did is fair: if they built APIs and the posting says "design APIs", "Designed APIs" is acceptable only when design was part of the work they described. When the original only says they fixed bugs, do not upgrade it to architecture.

A tailored resume still has to read as the same person. Keyword stuffing, hidden text, and repeating the posting's sentences are poor practice and should be called out as mistakes.`,
    },
    {
        slug: 'formatting',
        title: 'Formatting and length',
        category: 'formatting',
        tags: ['format', 'ats', 'length'],
        content: `Use a single column, standard headings, and text that can be selected. Tables, text boxes, icons, and headers that store the only copy of the contact details break many parsers. Put the name and contact information in the body of the document.

Common headings are Summary, Experience, Projects, Skills, and Education. Custom headings are fine when they are still plain words, such as Technical Skills. Keep heading text consistent so a parser can find the sections.

One page is enough for most students and people with under eight years of relevant work. Two pages are reasonable for a longer career. Length is not a goal. Cut older roles down to the title, employer, dates, and one or two still-relevant bullets rather than shrinking the font.

Dates should use one format. Locations, if included, should match what the candidate wrote. Bullet characters should be simple. Avoid images of the resume, unusual fonts, and skill bars or percentages that the candidate did not measure.

File content for this assistant is structured sections, not a designed page. Suggestions should improve the words inside a section. Leave layout advice at the level of headings, length, and parser-friendly text.`,
    },
    {
        slug: 'common-mistakes',
        title: 'Common resume mistakes',
        category: 'mistakes',
        tags: ['mistakes', 'clarity'],
        content: `Duty statements are the most common weak pattern: "Responsible for developing features", "Worked on the backend", "Helped with deployments". They name activity and hide the result. Rewrite the verb and keep the true object.

Other frequent problems: a summary full of adjectives, a skills list that includes every tool ever seen, bullets that start with "I", paragraphs instead of bullets in experience, and different spellings of the same technology. Inconsistent dates and a missing current location or work authorization are worth flagging only when the candidate's own form has a field for them. Do not demand personal data this product does not collect.

Clichés to remove when they are unsupported: results-driven, synergy, dynamic, hard worker, think outside the box, references available upon request. They take space from evidence.

Watch for inflated scope. "Owned the platform" is appropriate for a person who states they were the owner. It is not a synonym for "contributed a service". Suggestions should lower inflated wording when the rest of the bullet shows a narrower role, and they should not raise modest wording to a grander title.

Typos in tool names matter because filters are literal. Correct an obvious spelling of a tool the candidate clearly meant, and mention the correction. Do not "correct" a company name into a different company.`,
    },
    {
        slug: 'scope-and-leadership',
        title: 'Scope and leadership',
        category: 'scope',
        tags: ['leadership', 'seniority', 'scope'],
        content: `Seniority shows up as scope: who used the work, what decision the person made, and what they were accountable for. A senior bullet often includes a constraint, a tradeoff, or a person they guided. Use that language only when the resume already says it.

Fair leadership verbs, when true, include Led, Mentored, Reviewed, Scoped, Prioritized, and Hired. "Led a team of 4" requires that the candidate stated the team size. "Mentored two interns" requires that they said so. Coordinating across teams is not the same as managing those teams.

Individual contributors should not be pushed into management language. Depth is a valid senior signal: a hard bug, a migration, an incident, a design other people adopted. Describe the system and the consequence they already mentioned.

If the target role is senior and every bullet is a task with no scope, the suggestion is to add scope the candidate can verify: users affected, services owned, or decisions made. Offer the question. Do not answer it with a guessed number or a guessed title.

For leadership roles, keep a mix of what the person delivered and how the group worked. A resume that only lists management duties with no outcome is as weak as a list of coding tasks with no outcome.`,
    },
    {
        slug: 'early-career',
        title: 'Students and early career',
        category: 'experience',
        tags: ['student', 'internship', 'early-career'],
        content: `Early-career resumes are allowed to use projects, coursework, internships, volunteering, and part-time jobs. The same writing rules apply: verb, object, and a true result when one exists. An internship bullet can be shorter. It still should not say only "Responsible for helping the team".

Order can be Education, Projects, then Experience when employment is brief. A summary still helps: degree or status, the role sought, and one project or internship fact.

Transferable work from retail, campus jobs, or volunteering counts when the posting cares about that behavior: scheduling, customer issues, cash handling, teaching, or coordination. Translate the task into plain language. Do not relabel a cashier role as operations management.

If there is little to quantify, use frequency and setting that the candidate knows: a weekly lab, a semester project, a shift team, a campus event. Skip placeholder lines such as "Eager to learn" and "Fast learner". Those claims do not give a reviewer anything to check.

When tailoring a student resume, course projects that used the posting's language or tools should move upward. Unrelated hobbies stay off unless the posting asks for them.`,
    },
];

module.exports = {
    builtinDocuments,
};
