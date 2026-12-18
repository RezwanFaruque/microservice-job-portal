const express = require('express');
const router = express.Router();
const adminAuthMiddleware = require('./middleware/adminAuth');
const {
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
} = require('./controller/adminController');


router.use(adminAuthMiddleware);

router.get('/dashboard', getDashboardStats);
router.get('/employers', getEmployers);

router.get('/jobs', getJobs);
router.post('/jobs', createJob);
router.get('/jobs/:id', getJobById);
router.patch('/jobs/:id/status', updateJobStatus);
router.patch('/jobs/:id', updateJob);
router.delete('/jobs/:id', deleteJob);

router.get('/categories', getCategories);
router.post('/categories', createCategory);
router.get('/categories/:id', getCategoryById);
router.patch('/categories/:id/status', updateCategoryStatus);
router.patch('/categories/:id', updateCategory);
router.delete('/categories/:id', deleteCategory);

router.get('/applications', getApplications);
router.get('/applications/:id/resume', downloadApplicationResume);
router.get('/applications/:id', getApplicationById);
router.patch('/applications/:id/status', updateApplicationStatus);
router.delete('/applications/:id', deleteApplication);

module.exports = router;
