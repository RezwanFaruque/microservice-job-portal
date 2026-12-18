require('dotenv').config();

const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const { loadConfig } = require('./config');
const { configureClients } = require('./llm');
const routes = require('./routes');
const { syncOnStartup } = require('./services/knowledgeService');

const config = loadConfig();
configureClients(config);

const app = express();

app.use(cors({
    origin: 'http://localhost:3000',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

app.get('/', (req, res) => {
    res.send('Resume assistant service is running');
});

app.use('/api/assistant', routes);

app.use((req, res) => {
    res.status(404).json({ message: 'Route not found' });
});

app.use((error, req, res, next) => {
    if (res.headersSent) {
        return next(error);
    }

    if (error.type === 'entity.too.large') {
        return res.status(413).json({ message: 'Request body is too large' });
    }

    if (error instanceof SyntaxError && error.status === 400) {
        return res.status(400).json({ message: 'Request body must be valid JSON' });
    }

    console.error(error);
    return res.status(500).json({ message: 'Resume assistant failed' });
});

const start = async () => {
    if (!config.mongoUri) {
        console.error('MONGO_URI is required');
        process.exit(1);
    }

    try {
        await mongoose.connect(config.mongoUri);
        console.log('Connected to MongoDB');
        await syncOnStartup();
        app.listen(config.port, () => {
            console.log(`Resume assistant service running on port ${config.port}`);
        });
    } catch (error) {
        console.error('Failed to start resume assistant service', error);
        process.exit(1);
    }
};

if (require.main === module) {
    start();
}

module.exports = {
    app,
    start,
};
