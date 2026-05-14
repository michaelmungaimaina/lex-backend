'use strict';
require('dotenv').config();
const { Sequelize } = require('sequelize');
const logger = require('./logger');

const sequelize = new Sequelize(
  process.env.DB_NAME    || 'lex_carwash_db',
  process.env.DB_USER    || 'lex_user',
  process.env.DB_PASSWORD|| 'password',
  {
    host:    process.env.DB_HOST || 'localhost',
    port:    parseInt(process.env.DB_PORT) || 3306,
    dialect: 'mysql',
    timezone: '+03:00',
    logging: process.env.NODE_ENV === 'development' ? (msg) => logger.debug(msg) : false,
    pool:    { max: 10, min: 0, acquire: 30000, idle: 10000 },
    define:  { timestamps: true, paranoid: true, underscored: false }
  }
);

const testConnection = async () => {
  try {
    await sequelize.authenticate();
    logger.info('✅ MySQL connection established');
  } catch (err) {
    logger.error('❌ MySQL connection failed:', err.message);
    throw err;
  }
};

module.exports = { sequelize, testConnection };
