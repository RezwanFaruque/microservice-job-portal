const express = require('express');
const {
    health,
    providers,
    suggest,
    rewrite,
    tailor,
    retrieve,
    listHistory,
    getHistory,
} = require('./controller/assistantController');
const {
    listKnowledge,
    addKnowledge,
    deleteKnowledge,
    reindexKnowledge,
} = require('./controller/knowledgeController');
const { requireAdmin, requireJobSeeker } = require('./middleware/auth');

const router = express.Router();

router.get('/health', health);
router.get('/providers', providers);

router.post('/suggest', requireJobSeeker, suggest);
router.post('/rewrite', requireJobSeeker, rewrite);
router.post('/tailor', requireJobSeeker, tailor);
router.post('/retrieve', requireJobSeeker, retrieve);
router.get('/history', requireJobSeeker, listHistory);
router.get('/history/:id', requireJobSeeker, getHistory);

router.get('/knowledge', requireAdmin, listKnowledge);
router.post('/knowledge', requireAdmin, addKnowledge);
router.post('/knowledge/reindex', requireAdmin, reindexKnowledge);
router.delete('/knowledge/:id', requireAdmin, deleteKnowledge);

module.exports = router;
