'use strict';
require('dotenv').config();
const express     = require('express');
const cors        = require('cors');
const helmet      = require('helmet');
const morgan      = require('morgan');
const rateLimit   = require('express-rate-limit');
const path        = require('path');
const fs          = require('fs');

const { testConnection, sequelize } = require('./config/database');
const logger      = require('./config/logger');
const errorHandler= require('./middleware/errorHandler');
const routes      = require('./routes');

const app = express();

/* ── Security headers ── */
app.use(helmet());

/* ── CORS ── */
app.use(cors({
  origin: process.env.CORS_ORIGIN || '*',
  credentials: true,
  methods: ['GET','POST','PUT','DELETE','PATCH','OPTIONS'],
  allowedHeaders: ['Content-Type','Authorization','Accept']
}));

/* ── Rate limiting: 500 req/15min globally, 10 req/15min on auth ── */
app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 500, message: { success: false, message: 'Too many requests, try again later' } }));
app.use('/api/auth/login', rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: { success: false, message: 'Too many login attempts' } }));

/* ── Body parsing ── */
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

/* ── Request logging ── */
app.use(morgan('combined', { stream: { write: (msg) => logger.info(msg.trim()) } }));

/* ── Static uploads ── */
const uploadPath = process.env.UPLOAD_PATH || './uploads';
if (!fs.existsSync(uploadPath)) fs.mkdirSync(uploadPath, { recursive: true });
app.use('/uploads', express.static(path.resolve(uploadPath)));

/* ── Health check ── */
app.get('/health', async (req, res) => {
  try {
    await sequelize.authenticate();
    res.json({ status: 'OK', timestamp: new Date().toISOString(), service: 'Lex Car & Carpet API v2', db: 'connected' });
  } catch (err) {
    res.status(503).json({ status: 'ERROR', db: 'disconnected', error: err.message });
  }
});

/* ── API version prefix ── */
app.use('/api', routes);

/* ── 404 ── */
app.use((req, res) => {
  res.status(404).json({ success: false, message: `Route ${req.method} ${req.url} not found` });
});

/* ── Error handler ── */
app.use(errorHandler);

/* ── Bootstrap ── */
const PORT = process.env.PORT || 3000;

const start = async () => {
  await testConnection();
  if (process.env.NODE_ENV !== 'test') {
    await sequelize.sync({ alter: process.env.DB_SYNC === 'true' });
    logger.info(`✅ Database schema synchronised (DB_SYNC=${process.env.DB_SYNC})`);
  }
  app.listen(PORT, () => {
    logger.info(`🚀 Lex Server running on port ${PORT} [${process.env.NODE_ENV || 'development'}]`);
    logger.info(`📍 API base: http://localhost:${PORT}/api`);
    logger.info(`🏥 Health:   http://localhost:${PORT}/health`);
  });
};

start().catch(err => {
  logger.error('❌ Startup failed:', err);
  process.exit(1);
});

module.exports = app;
