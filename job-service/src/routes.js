const express = require('express');
const router = express.Router();
const { upload , handleMulterError , saveToDisk } = require('./middleware/fileUpload');
const authMiddleware = require('./middleware/auth');
const checkDuplicateApplication = require('./controller/validation/checkDupplicateApply');
const { createJob, getJob, getJobDetails ,createCategory , getAllCategory,getJobFilterInfo , applidedJobs, getMyAppliedJobs, getSuggestedJobs} = require('./controller/jobController');
const { saveJob, getSavedJobs, removeSavedJob } = require('./controller/savedJobController');


router.post('/create', createJob);
router.get('/get-jobs',getJob);
router.post('/suggested-jobs', authMiddleware, getSuggestedJobs);
router.get('/get-job-details/:id',getJobDetails);
router.post('/job-category/create',createCategory);
router.get('/job-category/getall',getAllCategory);
router.get('/get-job-filter-info',getJobFilterInfo);
router.post('/apply', authMiddleware, upload.single('resume'), handleMulterError, checkDuplicateApplication, saveToDisk, applidedJobs);
router.get('/my-applications', authMiddleware, getMyAppliedJobs);
router.post('/saved-jobs/:jobId', authMiddleware, saveJob);
router.get('/saved-jobs', authMiddleware, getSavedJobs);
router.delete('/saved-jobs/:jobId', authMiddleware, removeSavedJob);



module.exports = router;
