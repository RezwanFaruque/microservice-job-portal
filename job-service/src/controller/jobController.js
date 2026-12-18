const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const JobCategory = require('../models/JobCategory');
const Job = require('../models/Job');
const AppliedJob = require('../models/AppliedJobs');
const UserCache = require('../models/UserCache');
const mongoose = require('mongoose');

const employerSelect = 'userId userName email userType company';

function getQueryValues(value) {
    const values = Array.isArray(value) ? value : [value];
    return values
        .flatMap((item) => typeof item === 'string' ? item.split(',') : [])
        .map((item) => item.trim())
        .filter(Boolean);
}

function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function resolvePostedBy(postedByRef) {
    if (!postedByRef) return null;

    return UserCache.findOne({
        $or: [{ _id: postedByRef }, { userId: postedByRef }],
        userType: 'employer',
    }).select(employerSelect);
}

const createJob = async (req, res) => {

    const { title , description , vacancy, category , location , salaryRange , jobType , seniorityLevel, postedBy , applicationDeadline} = req.body;
    // create eventdrivent architecture here 
    try {
        const userCache = await UserCache.findOne({ userId: postedBy });
        if (!userCache) {
            return res.status(400).send({ message: 'Employer not found. Please register and try again.' });
        }

        await Job.create({
            title, description, vacancy, category, location, salaryRange, jobType,
            seniorityLevel,
            postedBy: userCache._id,
            applicationDeadline,
        });
        return res.status(201).send({ message : `Job posted successfully`}); 
         
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }

    
}


// filter job with selected value

// IN FUTURE SHOULD IMPLEMENT ELASTIC SEARCH FOR TITLE SEARCH
const getJob = async(req, res) => {
    try{
        const {
            category,
            title,
            keyword,
            search,
            location,
            salaryRange,
            jobType,
            employmentType,
            seniorityLevel,
            page = 1,
            limit = 10,
        } = req.query;
        const pageNumber = Number(page);
        const pageLimit = Number(limit);

        if (!Number.isInteger(pageNumber) || pageNumber < 1
            || !Number.isInteger(pageLimit) || pageLimit < 1 || pageLimit > 100) {
            return res.status(400).json({
                success: false,
                message: 'Page must be a positive integer and limit must be between 1 and 100',
            });
        }

        const datafilter = {
            $and: [
                { $or: [{ status: 'active' }, { status: { $exists: false } }, { status: null }] },
            ],
        };
        const keywords = getQueryValues(keyword || search || title);
        if (keywords.length) {
            const keywordPattern = new RegExp(escapeRegex(keywords.join(' ')), 'i');
            datafilter.$and.push({
                $or: [
                    { title: keywordPattern },
                    { description: keywordPattern },
                ],
            });
        }

        const categoryValues = getQueryValues(category);
        if (categoryValues.length) {
            const categoryIds = categoryValues
                .filter((value) => mongoose.Types.ObjectId.isValid(value))
                .map((value) => new mongoose.Types.ObjectId(value));
            const categoryNames = categoryValues.filter(
                (value) => !mongoose.Types.ObjectId.isValid(value)
            );

            if (categoryNames.length) {
                const matchingCategories = await JobCategory.find({
                    name: { $in: categoryNames },
                }).select('_id').lean();
                categoryIds.push(...matchingCategories.map((item) => item._id));
            }

            datafilter.category = { $in: categoryIds };
        }

        const locations = getQueryValues(location);
        if (locations.length) {
            datafilter.location = {
                $in: locations.map((value) => new RegExp(escapeRegex(value), 'i')),
            };
        }

        const salaryRanges = getQueryValues(salaryRange);
        if (salaryRanges.length) {
            datafilter.salaryRange = { $in: salaryRanges };
        }

        const jobTypes = getQueryValues(jobType || employmentType);
        if (jobTypes.length) {
            datafilter.jobType = { $in: jobTypes };
        }

        const seniorityLevels = getQueryValues(seniorityLevel);
        if (seniorityLevels.length) {
            datafilter.seniorityLevel = { $in: seniorityLevels };
        }

        const skip = (pageNumber - 1) * pageLimit;

        const [ jobs , total ] = await Promise.all([
            Job.find(datafilter).populate({
                path: 'category',
                select: 'id name'
            }).skip(skip).limit(pageLimit).lean(),
            Job.countDocuments(datafilter),
        ]);

        const jobsWithEmployer = await Promise.all(
            jobs.map(async (job) => ({
                ...job,
                postedBy: await resolvePostedBy(job.postedBy),
            }))
        );

        const data = {
            total : total,
            jobs : jobsWithEmployer,
            page : pageNumber,
            limit : pageLimit,
            totalPages: Math.ceil(total / pageLimit),
        }

        return res.status(200).send({
            message: total > 0 ? 'Jobs successfully found!' : 'No jobs found',
            data : data
        });
        
        
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message,
        });
    }
}

const getJobDetails= async(req, res) =>{

    try {
        
        const { id } = req.params;
        const job = await Job.findOne({
                _id: id,
                $or: [{ status: 'active' }, { status: { $exists: false } }, { status: null }],
            }).populate({
                path: 'category',
                select: 'id name'
            }).lean();

        if(job){
            job.postedBy = await resolvePostedBy(job.postedBy);

            return res.status(200).send({
                status : 'success',
                message: 'Job detaiils found!',
                data: job
            });
        }else{
             return res.status(404).send({
                status : 'not_found',
                message: 'Job detaiils not found!',
                data: []
            });
        }

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }

   


}

const createCategory = async( req, res) =>{

   const { name , description } = req.body;

   try {
    const category = await JobCategory.create({ name , description});
    return res.status(201).send({ status : 'success' , message:  'Job Category created successfully', date: category });
    
   } catch (error) {

    return res.status(500).json({
        success: false,
        message: error.message,
    });
   }


}



const getAllCategory= async( req, res) =>{

     try {
        
        const categories = await JobCategory.find();
        let response ;

        if(categories.length > 0){

            response = { status: 'success' , 'message' : 'Job category found' ,data : categories };
            
        }else{

            response = { status : 'success' , message: ' Job category empty' , data: categories};
        }


        return res.status(201).send(response);

     } catch (error) {
        
        return res.status(500).json({
            success: false,
            message: error.message,
        });

     }
}

const getJobFilterInfo = async(req , res) =>{

    try {

        const  [ jobtypestats , jobsalarystats ] = await Promise.all([

            Job.aggregate([
                {
                    $group : {
                        _id : '$jobType',
                        count: {$sum: 1}

                    }
                },

                {
                    $project:{
                        _id : 0,
                        jobType : '$_id',
                        count: 1,
                    }
                }
            ]),

            Job.aggregate([
                {
                    $group : {
                        _id: '$salaryRange',
                        count: { $sum : 1}
                    }
                },

                {
                    $project:{
                        _id: 0 , 
                        salaryRange: '$_id',
                        count: 1
                    }
                }
            ])
        ]);

        const response = { status: 'success' , message: 'filter stats fetched successfully!' , jobType: jobtypestats , salaryrange : jobsalarystats }
        
        return res.status(201).send(response);

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }

}

const applidedJobs = async (req, res) => {
    try {
        const {
            job,
            employer,
            firstName,
            lastName,
            email,
            phone,
            location,
            coverLetter,
        } = req.body;

        const userId = req.user.userId;
        const userCache = await UserCache.findOne({ userId });

        if (!userCache) {
            return res.status(404).json({
                success: false,
                message: 'User not found. Please log in again.',
            });
        }

        const requiredFields = { job, employer, firstName, lastName, email, phone, location, coverLetter };
        const missing = Object.entries(requiredFields)
            .filter(([, value]) => !value?.trim?.() && !value)
            .map(([key]) => key);

        if (missing.length) {
            return res.status(400).json({
                success: false,
                message: `Missing required fields: ${missing.join(', ')}`,
            });
        }

        await AppliedJob.create({
            job,
            employer,
            appliedBy: userCache._id,
            userId,
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            email: email.trim().toLowerCase(),
            phone: phone.trim(),
            location: location.trim(),
            coverLetter: coverLetter.trim(),
            resume: req.file.relativePath,
        });

        res.status(200).json({
            success: true,
            message: 'Job applied successfully',
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: 'You have already applied for this job',
            });
        }

        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};

const getMyAppliedJobs = async (req, res) => {
    try {
        const userId = req.user.userId;
        const { page = 1, limit = 10 } = req.query;

        const userCache = await UserCache.findOne({ userId });
        if (!userCache) {
            return res.status(404).json({
                status: 'not_found',
                success: false,
                message: 'User not found',
            });
        }

        const pageNumber = parseInt(page, 10);
        const pageLimit = parseInt(limit, 10);
        const skip = (pageNumber - 1) * pageLimit;

        const filter = { appliedBy: userCache._id };

        const [applications, total] = await Promise.all([
            AppliedJob.find(filter)
                .populate({
                    path: 'job',
                    select: 'title description vacancy location jobType salaryRange applicationDeadline createdAt category postedBy',
                    populate: { path: 'category', select: 'name' },
                })
                .populate({
                    path: 'appliedBy',
                    select: 'userId userName email userType',
                })
                .populate({
                    path: 'employer',
                    select: 'userId userName email company',
                })
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(pageLimit)
                .lean(),
            AppliedJob.countDocuments(filter),
        ]);

        const enrichedApplications = await Promise.all(
            applications.map(async (application) => {
                const job = application.job
                    ? {
                        ...application.job,
                        postedBy: await resolvePostedBy(application.job.postedBy),
                    }
                    : null;

                return {
                    _id: application._id,
                    appliedAt: application.createdAt,
                    updatedAt: application.updatedAt,
                    applicant: {
                        firstName: application.firstName,
                        lastName: application.lastName,
                        email: application.email,
                        phone: application.phone,
                        location: application.location,
                        coverLetter: application.coverLetter,
                        resume: application.resume,
                        resumeUrl: `/${application.resume}`,
                        profile: application.appliedBy,
                    },
                    job,
                    employer: application.employer,
                };
            })
        );

        const data = {
            total,
            page: pageNumber,
            limit: pageLimit,
            applications: enrichedApplications,
        };

        return res.status(200).send({
            status: 'success',
            message: total > 0 ? 'Applied jobs fetched successfully' : 'No applied jobs found',
            data,
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};

function normalizeSuggestionList(value, field) {
    if (value === undefined || value === null) return [];

    let values = value;
    if (typeof values === 'string') {
        const trimmed = values.trim();
        if (!trimmed) return [];
        try {
            const parsed = JSON.parse(trimmed);
            values = Array.isArray(parsed) ? parsed : trimmed.split(',');
        } catch (error) {
            values = trimmed.split(',');
        }
    }

    if (!Array.isArray(values) || values.length > 50
        || values.some((item) => typeof item !== 'string' || !item.trim() || item.trim().length > 100)) {
        return { error: `${field} must be an array of up to 50 non-empty strings, each 100 characters or fewer` };
    }

    return [...new Set(values.map((item) => item.trim()))];
}

function skillAppearsIn(text, skill) {
    if (!text || !skill) return false;
    const pattern = new RegExp(
        `(?:^|[^A-Za-z0-9+#])${escapeRegex(skill)}(?=$|[^A-Za-z0-9+#])`,
        'i'
    );
    return pattern.test(text);
}

const getSuggestedJobs = async (req, res) => {
    try {
        if (req.user?.userType && req.user.userType !== 'job_seeker') {
            return res.status(403).json({
                success: false,
                message: 'Suggested jobs are available for job seekers',
            });
        }

        const body = req.body || {};
        const pageNumber = Number(body.page ?? req.query.page ?? 1);
        const pageLimit = Number(body.limit ?? req.query.limit ?? 10);

        if (!Number.isInteger(pageNumber) || pageNumber < 1
            || !Number.isInteger(pageLimit) || pageLimit < 1 || pageLimit > 100) {
            return res.status(400).json({
                success: false,
                message: 'Page must be a positive integer and limit must be between 1 and 100',
            });
        }

        const bodyHasCriteria = Object.prototype.hasOwnProperty.call(body, 'jobCategory')
            || Object.prototype.hasOwnProperty.call(body, 'skills');

        let jobCategory = normalizeSuggestionList(
            bodyHasCriteria ? body.jobCategory : undefined,
            'jobCategory'
        );
        let skills = normalizeSuggestionList(
            bodyHasCriteria ? body.skills : undefined,
            'skills'
        );

        if (jobCategory?.error) {
            return res.status(400).json({ success: false, message: jobCategory.error });
        }
        if (skills?.error) {
            return res.status(400).json({ success: false, message: skills.error });
        }

        if (!bodyHasCriteria) {
            if (!mongoose.Types.ObjectId.isValid(req.user?.userId)) {
                return res.status(401).json({
                    success: false,
                    message: 'Unauthorized: Invalid user identity',
                });
            }

            const cachedUser = await UserCache.findOne({ userId: req.user.userId })
                .select('jobCategory skills')
                .lean();
            jobCategory = Array.isArray(cachedUser?.jobCategory) ? cachedUser.jobCategory.filter(Boolean) : [];
            skills = Array.isArray(cachedUser?.skills) ? cachedUser.skills.filter(Boolean) : [];
        }

        if (!jobCategory.length && !skills.length) {
            return res.status(400).json({
                success: false,
                message: 'Provide jobCategory or skills, or save them on your profile',
            });
        }

        const categoryNames = jobCategory.map((name) => name.toLowerCase());
        const matchingCategories = categoryNames.length
            ? await JobCategory.find({
                $or: jobCategory.map((name) => ({
                    name: new RegExp(`^${escapeRegex(name)}$`, 'i'),
                })),
            }).select('_id name').lean()
            : [];
        const categoryIds = matchingCategories.map((category) => category._id);

        const matchClauses = [];
        if (categoryIds.length) {
            matchClauses.push({ category: { $in: categoryIds } });
        }
        for (const skill of skills) {
            const pattern = new RegExp(escapeRegex(skill), 'i');
            matchClauses.push({ title: pattern }, { description: pattern });
        }

        const data = {
            total: 0,
            jobs: [],
            page: pageNumber,
            limit: pageLimit,
            totalPages: 0,
            criteria: { jobCategory, skills },
        };

        if (!matchClauses.length) {
            return res.status(200).send({
                message: 'No suggested jobs found',
                data,
            });
        }

        const jobs = await Job.find({
            $and: [
                { $or: [{ status: 'active' }, { status: { $exists: false } }, { status: null }] },
                { $or: matchClauses },
            ],
        }).populate({
            path: 'category',
            select: 'id name',
        }).lean();

        const ranked = jobs.flatMap((job) => {
            const categoryName = job.category?.name || '';
            const matchedCategory = categoryNames.includes(categoryName.toLowerCase());
            const matchedSkills = skills.filter((skill) => (
                skillAppearsIn(job.title, skill) || skillAppearsIn(job.description, skill)
            ));

            if (!matchedCategory && !matchedSkills.length) return [];

            return [{
                ...job,
                match: {
                    category: matchedCategory ? categoryName : null,
                    skills: matchedSkills,
                    score: (matchedCategory ? 3 : 0) + (matchedSkills.length * 2),
                },
            }];
        }).sort((left, right) => {
            const byScore = right.match.score - left.match.score;
            if (byScore) return byScore;
            return new Date(right.createdAt) - new Date(left.createdAt);
        });

        const skip = (pageNumber - 1) * pageLimit;
        const pageJobs = ranked.slice(skip, skip + pageLimit);
        const jobsWithEmployer = await Promise.all(
            pageJobs.map(async (job) => ({
                ...job,
                postedBy: await resolvePostedBy(job.postedBy),
            }))
        );

        data.total = ranked.length;
        data.jobs = jobsWithEmployer;
        data.totalPages = Math.ceil(ranked.length / pageLimit);

        return res.status(200).send({
            message: ranked.length ? 'Suggested jobs found' : 'No suggested jobs found',
            data,
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};

module.exports = { createJob , getJob , getJobDetails ,createCategory , getAllCategory , getJobFilterInfo , applidedJobs, getMyAppliedJobs, getSuggestedJobs };