import express from 'express';
import bodyParser from 'body-parser';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import { authenticateUser, checkPermissions } from './auth/authMiddleware.js';
import aiStreamRoute from "./routes/aiStreamRoute.js";
import aiQueryRoute from "./routes/aiQueryRoute.js";
import aiChatRoute from "./routes/aiChatRoute.js";
import logger from './config/logger.js';
import cors from "cors";


// import { getVectorStore } from './ai/semantic/vectorStore.js';
// import { handleAIQuery } from './ai/pipelines/queryProcessor.js';

dotenv.config();
const app = express();
app.use(
  cors({
    origin: "*",        // allow all origins for testing
    methods: "GET,POST,DELETE",
    allowedHeaders: "Content-Type,Authorization"
  })
);
app.use(bodyParser.json());
app.use("/ai", aiQueryRoute);
app.use("/ai", aiStreamRoute);
app.use("/ai", aiChatRoute);
const PORT = process.env.PORT;


app.post('/login', (req, res) => {
    const { username } = req.body;
    if (!username) return res.status(400).json({ message: 'username required' });

    const role = username === 'admin' ? 'admin' : 'user';
    const token = jwt.sign({ username, role }, process.env.JWT_SECRET, {
        expiresIn: '2h'
    });

    res.json({ token, role });
});

// app.post('/search', authenticateUser, async (req, res) => {
//     const { query, limit = 5 } = req.body;

//     try {
//         const vectorStore = await getVectorStore();
//         const results = await vectorStore.similaritySearch(query, limit);
//         res.json({ results });
//     } catch (error) {
//         res.status(500).json({ error: error.message });
//     }
// });

const validateSearchQuery = (req, res, next) => {
    const { query } = req.body;
    if (!query || query.trim().length < 2) {
        return res.status(400).json({
            error: 'Query must be at least 2 characters long'
        });
    }
    next();
};

app.post('/semantic-query', authenticateUser, validateSearchQuery, checkPermissions, async (req, res) => {
    const { query } = req.body;
    const role = req.user.role;

    try {
        const result = await handleAIQuery(query, role);
        res.json({ role, result });
    } catch (err) {
        logger.error('semantic-query error', err);
        res.status(500).json({ error: 'internal server error' });
    }
});

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});