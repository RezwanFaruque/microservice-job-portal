const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Job = require('../models/Job');
const JobCategory = require('../models/JobCategory');
const AppliedJob = require('../models/AppliedJobs');
const SavedJob = require('../models/SavedJob');
const UserCache = require('../models/UserCache');

const employerSelect = 'userId userName email userType company';
const JOB_STATUSES = ['pending', 'active', 'inactive', 'closed', 'rejected'];
const APPLICATION_STATUSES = ['pending', 'reviewed', 'shortlisted', 'rejected', 'hired'];
const JOB_TYPES = ['full-time', 'part-time', 'contract', 'remote', 'internship', 'freelance', 'training'];
const SENIORITY_LEVELS = ['student-level', 'entry-level', 'mid-level', 'senior-level'];
const uploadsRoot = path.resolve(__dirname, '../uploads');

function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parsePagination(query, res) {
    const page = Number(query.page || 1);
    const limit = Number(query.limit || 10);

    if (!Number.isInteger(page) || page < 1
        || !Number.isInteger(limit) || limit < 1 || limit > 100) {
        res.status(400).json({
            success: false,
            message: 'Page must be a positive integer and limit must be between 1 and 100',
        });
        return null;
    }

    return { page, limit, skip: (page - 1) * limit };
}

function isValidObjectId(id) {
    return mongoose.Types.ObjectId.isValid(id);
}

async function resolvePostedBy(postedByRef) {
    if (!postedByRef) return null;

    return UserCache.findOne({
        $or: [{ _id: postedByRef }, { userId: postedByRef }],
        userType: 'employer',
    }).select(employerSelect);
}

async function resolveEmployerCache(postedBy) {
    if (!postedBy) return null;
    return UserCache.findOne({
        $or: [{ userId: postedBy }, { _id: postedBy }],
    });
}

function withJobStatus(job) {
    return {
        ...job,
        status: job.status || 'active',
    };
}

function withApplicationStatus(application) {
    return {
        ...application,
        status: application.status || 'pending',
    };
}

async function attachApplicationCounts(jobs) {
    if (!jobs.length) return jobs;

    const counts = await AppliedJob.aggregate([
        { $match: { job: { $in: jobs.map((job) => job._id) } } },
        { $group: { _id: '$job', count: { $sum: 1 } } },
    ]);
    const countMap = new Map(counts.map((item) => [String(item._id), item.count]));

    return jobs.map((job) => ({
        ...job,
        applicationCount: countMap.get(String(job._id)) || 0,
    }));
}

function resolveResumeFile(resumePath) {
    if (!resumePath || typeof resumePath !== 'string') return null;

    const fileName = path.basename(resumePath.replace(/\\/g, '/'));
    if (!fileName) return null;

    const candidates = [
        path.resolve(uploadsRoot, 'resumes', fileName),
        path.isAbsolute(resumePath) ? path.resolve(resumePath) : path.resolve(__dirname, '..', resumePath),
    ];

    for (const candidate of candidates) {
        const relative = path.relative(uploadsRoot, candidate);
        if (relative.startsWith('..') || path.isAbsolute(relative)) continue;
        if (fs.existsSync(candidate)) return candidate;
    }

    return null;
}

const getDashboardStats = async (req, res) => {
    try {
        const [
            totalJobs,
            pendingJobs,
            inactiveJobs,
            closedJobs,
            rejectedJobs,
            activeJobs,
            totalApplications,
            pendingReview,
            reviewedApplications,
            shortlistedApplications,
            rejectedApplications,
            hiredApplications,
            totalCategories,
            activeCategories,
            recentJobs,
            recentApplications,
        ] = await Promise.all([
            Job.countDocuments(),
            Job.countDocuments({ status: 'pending' }),
            Job.countDocuments({ status: 'inactive' }),
            Job.countDocuments({ status: 'closed' }),
            Job.countDocuments({ status: 'rejected' }),
            Job.countDocuments({ $or: [{ status: 'active' }, { status: { $exists: false } }] }),
            AppliedJob.countDocuments(),
            AppliedJob.countDocuments({ $or: [{ status: 'pending' }, { status: { $exists: false } }] }),
            AppliedJob.countDocuments({ status: 'reviewed' }),
            AppliedJob.countDocuments({ status: 'shortlisted' }),
            AppliedJob.countDocuments({ status: 'rejected' }),
            AppliedJob.countDocuments({ status: 'hired' }),
            JobCategory.countDocuments(),
            JobCategory.countDocuments({ isActive: true }),
            Job.find()
                .populate({ path: 'category', select: 'name' })
                .sort({ createdAt: -1 })
                .limit(5)
                .lean(),
            AppliedJob.find()
                .populate({ path: 'job', select: 'title location jobType status' })
                .populate({ path: 'employer', select: 'userName email company' })
                .sort({ createdAt: -1 })
                .limit(5)
                .lean(),
        ]);

        const recentJobsWithEmployer = await Promise.all(
            recentJobs.map(async (job) => withJobStatus({
                ...job,
                postedBy: await resolvePostedBy(job.postedBy),
            }))
        );

        return res.status(200).json({
            status: 'success',
            message: 'Job dashboard stats fetched successfully',
            data: {
                totalJobs,
                activeJobs,
                pendingJobs,
                inactiveJobs,
                closedJobs,
                rejectedJobs,
                totalApplications,
                pendingReview,
                reviewedApplications,
                shortlistedApplications,
                rejectedApplications,
                hiredApplications,
                totalCategories,
                activeCategories,
                recentJobs: recentJobsWithEmployer,
                recentApplications: recentApplications.map(withApplicationStatus),
            },
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const getJobs = async (req, res) => {
    const pagination = parsePagination(req.query, res);
    if (!pagination) return;

    try {
        const filter = {};
        const { search, status, jobType, category, location, seniorityLevel } = req.query;

        if (search) {
            const pattern = new RegExp(escapeRegex(String(search).trim()), 'i');
            filter.$or = [{ title: pattern }, { description: pattern }, { location: pattern }];
        }

        if (status) {
            if (!JOB_STATUSES.includes(status)) {
                return res.status(400).json({ success: false, message: `status must be one of: ${JOB_STATUSES.join(', ')}` });
            }
            if (status === 'active') {
                filter.$and = [
                    ...(filter.$and || []),
                    { $or: [{ status: 'active' }, { status: { $exists: false } }] },
                ];
            } else {
                filter.status = status;
            }
        }

        if (jobType) {
            if (!JOB_TYPES.includes(jobType)) {
                return res.status(400).json({ success: false, message: `jobType must be one of: ${JOB_TYPES.join(', ')}` });
            }
            filter.jobType = jobType;
        }

        if (category) {
            if (!isValidObjectId(category)) {
                return res.status(400).json({ success: false, message: 'Invalid category ID' });
            }
            filter.category = category;
        }

        if (location) {
            filter.location = new RegExp(escapeRegex(String(location).trim()), 'i');
        }

        if (seniorityLevel) {
            if (!SENIORITY_LEVELS.includes(seniorityLevel)) {
                return res.status(400).json({ success: false, message: `seniorityLevel must be one of: ${SENIORITY_LEVELS.join(', ')}` });
            }
            filter.seniorityLevel = seniorityLevel;
        }

        const [jobs, total] = await Promise.all([
            Job.find(filter)
                .populate({ path: 'category', select: 'name' })
                .sort({ createdAt: -1 })
                .skip(pagination.skip)
                .limit(pagination.limit)
                .lean(),
            Job.countDocuments(filter),
        ]);

        const jobsWithEmployer = await Promise.all(
            jobs.map(async (job) => withJobStatus({
                ...job,
                postedBy: await resolvePostedBy(job.postedBy),
            }))
        );

        return res.status(200).json({
            status: 'success',
            message: total ? 'Jobs fetched successfully' : 'No jobs found',
            data: {
                total,
                page: pagination.page,
                limit: pagination.limit,
                totalPages: Math.ceil(total / pagination.limit),
                jobs: await attachApplicationCounts(jobsWithEmployer),
            },
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const getJobById = async (req, res) => {
    if (!isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Invalid job ID' });
    }

    try {
        const job = await Job.findById(req.params.id)
            .populate({ path: 'category', select: 'name description isActive' })
            .lean();

        if (!job) {
            return res.status(404).json({ success: false, message: 'Job not found' });
        }

        const applications = await AppliedJob.find({ job: job._id })
            .populate({ path: 'appliedBy', select: 'userId userName email userType' })
            .sort({ createdAt: -1 })
            .lean();

        return res.status(200).json({
            status: 'success',
            message: 'Job details found!',
            data: withJobStatus({
                ...job,
                postedBy: await resolvePostedBy(job.postedBy),
                applications: applications.map(withApplicationStatus),
                applicationCount: applications.length,
            }),
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const createJob = async (req, res) => {
    const {
        title, description, vacancy, category, location, salaryRange,
        jobType, seniorityLevel, postedBy, applicationDeadline, status = 'active',
    } = req.body || {};

    if (!title || !description || vacancy === undefined || !category || !location || !jobType || !postedBy) {
        return res.status(400).json({
            success: false,
            message: 'title, description, vacancy, category, location, jobType and postedBy are required',
        });
    }

    if (!isValidObjectId(category)) {
        return res.status(400).json({ success: false, message: 'Invalid category ID' });
    }

    if (!JOB_TYPES.includes(jobType)) {
        return res.status(400).json({ success: false, message: `jobType must be one of: ${JOB_TYPES.join(', ')}` });
    }

    if (seniorityLevel && !SENIORITY_LEVELS.includes(seniorityLevel)) {
        return res.status(400).json({ success: false, message: `seniorityLevel must be one of: ${SENIORITY_LEVELS.join(', ')}` });
    }

    if (!JOB_STATUSES.includes(status)) {
        return res.status(400).json({ success: false, message: `status must be one of: ${JOB_STATUSES.join(', ')}` });
    }

    try {
        const categoryExists = await JobCategory.exists({ _id: category });
        if (!categoryExists) {
            return res.status(404).json({ success: false, message: 'Job category not found' });
        }

        const userCache = await resolveEmployerCache(postedBy);
        if (!userCache) {
            return res.status(400).json({ success: false, message: 'Employer not found. Please register and try again.' });
        }

        const job = await Job.create({
            title,
            description,
            vacancy,
            category,
            location,
            salaryRange,
            jobType,
            seniorityLevel,
            postedBy: userCache._id,
            applicationDeadline,
            status,
        });

        return res.status(201).json({
            status: 'success',
            message: 'Job posted successfully',
            data: job,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const updateJob = async (req, res) => {
    if (!isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Invalid job ID' });
    }

    const allowedFields = [
        'title', 'description', 'vacancy', 'category', 'location', 'salaryRange',
        'jobType', 'seniorityLevel', 'postedBy', 'applicationDeadline', 'status',
    ];
    const updates = {};

    for (const field of allowedFields) {
        if (Object.prototype.hasOwnProperty.call(req.body || {}, field)) {
            updates[field] = req.body[field];
        }
    }

    if (!Object.keys(updates).length) {
        return res.status(400).json({ success: false, message: 'Provide at least one field to update' });
    }

    if (updates.category && !isValidObjectId(updates.category)) {
        return res.status(400).json({ success: false, message: 'Invalid category ID' });
    }

    if (updates.jobType && !JOB_TYPES.includes(updates.jobType)) {
        return res.status(400).json({ success: false, message: `jobType must be one of: ${JOB_TYPES.join(', ')}` });
    }

    if (updates.seniorityLevel && !SENIORITY_LEVELS.includes(updates.seniorityLevel)) {
        return res.status(400).json({ success: false, message: `seniorityLevel must be one of: ${SENIORITY_LEVELS.join(', ')}` });
    }

    if (updates.status && !JOB_STATUSES.includes(updates.status)) {
        return res.status(400).json({ success: false, message: `status must be one of: ${JOB_STATUSES.join(', ')}` });
    }

    try {
        const job = await Job.findById(req.params.id);
        if (!job) {
            return res.status(404).json({ success: false, message: 'Job not found' });
        }

        if (updates.category) {
            const categoryExists = await JobCategory.exists({ _id: updates.category });
            if (!categoryExists) {
                return res.status(404).json({ success: false, message: 'Job category not found' });
            }
        }

        if (updates.postedBy) {
            const userCache = await resolveEmployerCache(updates.postedBy);
            if (!userCache) {
                return res.status(400).json({ success: false, message: 'Employer not found. Please register and try again.' });
            }
            updates.postedBy = userCache._id;
        }

        Object.assign(job, updates, { updatedAt: Date.now() });
        await job.save();

        return res.status(200).json({
            status: 'success',
            message: 'Job updated successfully',
            data: job,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const updateJobStatus = async (req, res) => {
    if (!isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Invalid job ID' });
    }

    const { status } = req.body || {};
    if (!JOB_STATUSES.includes(status)) {
        return res.status(400).json({ success: false, message: `status must be one of: ${JOB_STATUSES.join(', ')}` });
    }

    try {
        const job = await Job.findByIdAndUpdate(
            req.params.id,
            { $set: { status, updatedAt: Date.now() } },
            { new: true, runValidators: true }
        );

        if (!job) {
            return res.status(404).json({ success: false, message: 'Job not found' });
        }

        return res.status(200).json({
            status: 'success',
            message: 'Job status updated successfully',
            data: job,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const deleteJob = async (req, res) => {
    if (!isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Invalid job ID' });
    }

    try {
        const job = await Job.findById(req.params.id);
        if (!job) {
            return res.status(404).json({ success: false, message: 'Job not found' });
        }

        const applications = await AppliedJob.find({ job: job._id }).select('resume');
        for (const application of applications) {
            const filePath = resolveResumeFile(application.resume);
            if (filePath) {
                try {
                    fs.unlinkSync(filePath);
                } catch (error) {
                    if (error.code !== 'ENOENT') {
                        console.error('Failed to remove application resume:', error);
                    }
                }
            }
        }

        await Promise.all([
            AppliedJob.deleteMany({ job: job._id }),
            SavedJob.deleteMany({ job: job._id }),
            job.deleteOne(),
        ]);

        return res.status(200).json({
            status: 'success',
            message: 'Job deleted successfully',
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const getCategories = async (req, res) => {
    try {
        const filter = {};
        const { search, isActive } = req.query;

        if (search) {
            const pattern = new RegExp(escapeRegex(String(search).trim()), 'i');
            filter.$or = [{ name: pattern }, { description: pattern }];
        }

        if (isActive !== undefined) {
            if (!['true', 'false'].includes(String(isActive))) {
                return res.status(400).json({ success: false, message: 'isActive must be true or false' });
            }
            filter.isActive = String(isActive) === 'true';
        }

        const categories = await JobCategory.find(filter).sort({ createdAt: -1 }).lean();
        const counts = await Job.aggregate([
            { $group: { _id: '$category', count: { $sum: 1 } } },
        ]);
        const countMap = new Map(counts.map((item) => [String(item._id), item.count]));

        return res.status(200).json({
            status: 'success',
            message: categories.length ? 'Job category found' : 'Job category empty',
            data: categories.map((category) => ({
                ...category,
                jobCount: countMap.get(String(category._id)) || 0,
            })),
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const getCategoryById = async (req, res) => {
    if (!isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Invalid category ID' });
    }

    try {
        const category = await JobCategory.findById(req.params.id).lean();
        if (!category) {
            return res.status(404).json({ success: false, message: 'Job category not found' });
        }

        const jobCount = await Job.countDocuments({ category: category._id });

        return res.status(200).json({
            status: 'success',
            message: 'Job category found',
            data: { ...category, jobCount },
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const createCategory = async (req, res) => {
    const { name, description, isActive } = req.body || {};

    if (!name || !description) {
        return res.status(400).json({ success: false, message: 'name and description are required' });
    }

    try {
        const category = await JobCategory.create({
            name: String(name).trim(),
            description,
            ...(typeof isActive === 'boolean' ? { isActive } : {}),
        });

        return res.status(201).json({
            status: 'success',
            message: 'Job Category created successfully',
            data: category,
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ success: false, message: 'Category name already exists' });
        }
        return res.status(500).json({ success: false, message: error.message });
    }
};

const updateCategory = async (req, res) => {
    if (!isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Invalid category ID' });
    }

    const updates = {};
    const { name, description, isActive } = req.body || {};

    if (name !== undefined) {
        if (typeof name !== 'string' || !name.trim()) {
            return res.status(400).json({ success: false, message: 'name must be a non-empty string' });
        }
        updates.name = name.trim();
    }

    if (description !== undefined) {
        if (typeof description !== 'string' || !description.trim()) {
            return res.status(400).json({ success: false, message: 'description must be a non-empty string' });
        }
        updates.description = description;
    }

    if (isActive !== undefined) {
        if (typeof isActive !== 'boolean') {
            return res.status(400).json({ success: false, message: 'isActive must be a boolean' });
        }
        updates.isActive = isActive;
    }

    if (!Object.keys(updates).length) {
        return res.status(400).json({ success: false, message: 'Provide at least one field to update' });
    }

    try {
        const category = await JobCategory.findByIdAndUpdate(
            req.params.id,
            { $set: updates },
            { new: true, runValidators: true }
        );

        if (!category) {
            return res.status(404).json({ success: false, message: 'Job category not found' });
        }

        return res.status(200).json({
            status: 'success',
            message: 'Job category updated successfully',
            data: category,
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ success: false, message: 'Category name already exists' });
        }
        return res.status(500).json({ success: false, message: error.message });
    }
};

const updateCategoryStatus = async (req, res) => {
    if (!isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Invalid category ID' });
    }

    if (typeof req.body?.isActive !== 'boolean') {
        return res.status(400).json({ success: false, message: 'isActive must be a boolean' });
    }

    try {
        const category = await JobCategory.findByIdAndUpdate(
            req.params.id,
            { $set: { isActive: req.body.isActive } },
            { new: true, runValidators: true }
        );

        if (!category) {
            return res.status(404).json({ success: false, message: 'Job category not found' });
        }

        return res.status(200).json({
            status: 'success',
            message: `Job category ${req.body.isActive ? 'activated' : 'deactivated'} successfully`,
            data: category,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const deleteCategory = async (req, res) => {
    if (!isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Invalid category ID' });
    }

    try {
        const category = await JobCategory.findById(req.params.id);
        if (!category) {
            return res.status(404).json({ success: false, message: 'Job category not found' });
        }

        const jobCount = await Job.countDocuments({ category: category._id });
        if (jobCount > 0) {
            return res.status(409).json({
                success: false,
                message: 'Cannot delete a category that is assigned to existing jobs',
            });
        }

        await category.deleteOne();

        return res.status(200).json({
            status: 'success',
            message: 'Job category deleted successfully',
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const getApplications = async (req, res) => {
    const pagination = parsePagination(req.query, res);
    if (!pagination) return;

    try {
        const filter = {};
        const { search, status, job, employer, userId } = req.query;

        if (search) {
            const pattern = new RegExp(escapeRegex(String(search).trim()), 'i');
            filter.$or = [
                { firstName: pattern },
                { lastName: pattern },
                { email: pattern },
                { phone: pattern },
                { location: pattern },
            ];
        }

        if (status) {
            if (!APPLICATION_STATUSES.includes(status)) {
                return res.status(400).json({
                    success: false,
                    message: `status must be one of: ${APPLICATION_STATUSES.join(', ')}`,
                });
            }
            if (status === 'pending') {
                filter.$and = [
                    ...(filter.$and || []),
                    { $or: [{ status: 'pending' }, { status: { $exists: false } }] },
                ];
            } else {
                filter.status = status;
            }
        }

        if (job) {
            if (!isValidObjectId(job)) {
                return res.status(400).json({ success: false, message: 'Invalid job ID' });
            }
            filter.job = job;
        }

        if (employer) {
            if (!isValidObjectId(employer)) {
                return res.status(400).json({ success: false, message: 'Invalid employer ID' });
            }
            filter.employer = employer;
        }

        if (userId) {
            if (!isValidObjectId(userId)) {
                return res.status(400).json({ success: false, message: 'Invalid user ID' });
            }
            filter.userId = userId;
        }

        const [applications, total] = await Promise.all([
            AppliedJob.find(filter)
                .populate({
                    path: 'job',
                    select: 'title location jobType salaryRange status createdAt category',
                    populate: { path: 'category', select: 'name' },
                })
                .populate({ path: 'appliedBy', select: 'userId userName email userType' })
                .populate({ path: 'employer', select: 'userId userName email company' })
                .sort({ createdAt: -1 })
                .skip(pagination.skip)
                .limit(pagination.limit)
                .lean(),
            AppliedJob.countDocuments(filter),
        ]);

        return res.status(200).json({
            status: 'success',
            message: total ? 'Applications fetched successfully' : 'No applications found',
            data: {
                total,
                page: pagination.page,
                limit: pagination.limit,
                totalPages: Math.ceil(total / pagination.limit),
                applications: applications.map((application) => ({
                    ...withApplicationStatus(application),
                    resumeUrl: application.resume ? `/${application.resume}` : null,
                })),
            },
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const getApplicationById = async (req, res) => {
    if (!isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Invalid application ID' });
    }

    try {
        const application = await AppliedJob.findById(req.params.id)
            .populate({
                path: 'job',
                select: 'title description vacancy location jobType salaryRange seniorityLevel status applicationDeadline createdAt category postedBy',
                populate: { path: 'category', select: 'name' },
            })
            .populate({ path: 'appliedBy', select: 'userId userName email userType company' })
            .populate({ path: 'employer', select: 'userId userName email company' })
            .lean();

        if (!application) {
            return res.status(404).json({ success: false, message: 'Application not found' });
        }

        if (application.job) {
            application.job = withJobStatus({
                ...application.job,
                postedBy: await resolvePostedBy(application.job.postedBy),
            });
        }

        return res.status(200).json({
            status: 'success',
            message: 'Application details found!',
            data: {
                ...withApplicationStatus(application),
                resumeUrl: application.resume ? `/${application.resume}` : null,
            },
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const updateApplicationStatus = async (req, res) => {
    if (!isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Invalid application ID' });
    }

    const { status } = req.body || {};
    if (!APPLICATION_STATUSES.includes(status)) {
        return res.status(400).json({
            success: false,
            message: `status must be one of: ${APPLICATION_STATUSES.join(', ')}`,
        });
    }

    try {
        const application = await AppliedJob.findByIdAndUpdate(
            req.params.id,
            { $set: { status, updatedAt: Date.now() } },
            { new: true, runValidators: true }
        );

        if (!application) {
            return res.status(404).json({ success: false, message: 'Application not found' });
        }

        return res.status(200).json({
            status: 'success',
            message: 'Application status updated successfully',
            data: application,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const downloadApplicationResume = async (req, res) => {
    if (!isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Invalid application ID' });
    }

    try {
        const application = await AppliedJob.findById(req.params.id).lean();
        if (!application) {
            return res.status(404).json({ success: false, message: 'Application not found' });
        }

        const filePath = resolveResumeFile(application.resume);
        if (!filePath) {
            return res.status(404).json({ success: false, message: 'Resume file not found' });
        }

        return res.download(filePath, path.basename(filePath), (error) => {
            if (error) {
                console.error('Error downloading application resume:', error);
                if (!res.headersSent) {
                    res.status(500).json({ success: false, message: 'Failed to download resume' });
                }
            }
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const deleteApplication = async (req, res) => {
    if (!isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Invalid application ID' });
    }

    try {
        const application = await AppliedJob.findById(req.params.id);
        if (!application) {
            return res.status(404).json({ success: false, message: 'Application not found' });
        }

        const filePath = resolveResumeFile(application.resume);
        await application.deleteOne();

        if (filePath) {
            try {
                fs.unlinkSync(filePath);
            } catch (error) {
                if (error.code !== 'ENOENT') {
                    console.error('Failed to remove application resume:', error);
                }
            }
        }

        return res.status(200).json({
            status: 'success',
            message: 'Application deleted successfully',
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const getEmployers = async (req, res) => {
    const pagination = parsePagination(req.query, res);
    if (!pagination) return;

    try {
        const filter = { userType: 'employer' };
        if (req.query.search) {
            const pattern = new RegExp(escapeRegex(String(req.query.search).trim()), 'i');
            filter.$or = [
                { userName: pattern },
                { email: pattern },
                { 'company.name': pattern },
            ];
        }

        const [employers, total] = await Promise.all([
            UserCache.find(filter)
                .select(employerSelect)
                .sort({ createdAt: -1 })
                .skip(pagination.skip)
                .limit(pagination.limit)
                .lean(),
            UserCache.countDocuments(filter),
        ]);

        return res.status(200).json({
            status: 'success',
            message: total ? 'Employers fetched successfully' : 'No employers found',
            data: {
                total,
                page: pagination.page,
                limit: pagination.limit,
                totalPages: Math.ceil(total / pagination.limit),
                employers,
            },
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = {
    getDashboardStats,
    getJobs,
    getJobById,
    createJob,
    updateJob,
    updateJobStatus,
    deleteJob,
    getCategories,
    getCategoryById,
    createCategory,
    updateCategory,
    updateCategoryStatus,
    deleteCategory,
    getApplications,
    getApplicationById,
    updateApplicationStatus,
    downloadApplicationResume,
    deleteApplication,
    getEmployers,
};
