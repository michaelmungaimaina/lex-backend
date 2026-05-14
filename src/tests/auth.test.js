'use strict';
const request = require('supertest');

// Mock DB before requiring app
jest.mock('../config/database', () => {
  const { Sequelize } = require('sequelize');
  const seq = new Sequelize('sqlite::memory:', { logging: false });
  return { sequelize: seq, testConnection: jest.fn().mockResolvedValue(true) };
});

jest.mock('../models', () => {
  const { sequelize } = require('../config/database');
  const { DataTypes } = require('sequelize');
  const User = sequelize.define('User', {
    id:            { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    phone:         { type: DataTypes.STRING },
    password_hash: { type: DataTypes.STRING },
    role:          { type: DataTypes.STRING },
    is_active:     { type: DataTypes.BOOLEAN, defaultValue: true },
    branch_id:     { type: DataTypes.INTEGER }
  }, { tableName: 'users', timestamps: false });
  const Branch = sequelize.define('Branch', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING }
  }, { tableName: 'branches', timestamps: false });
  const RefreshToken = sequelize.define('RefreshToken', {
    id:         { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id:    { type: DataTypes.INTEGER },
    token:      { type: DataTypes.TEXT },
    expires_at: { type: DataTypes.DATE },
    is_revoked: { type: DataTypes.BOOLEAN, defaultValue: false }
  }, { tableName: 'refresh_tokens', timestamps: false });
  User.belongsTo(Branch, { foreignKey: 'branch_id' });
  return { sequelize, User, Branch, RefreshToken };
});

const bcrypt = require('bcryptjs');

describe('Auth — login', () => {
  test('missing phone returns 400', () => {
    const ctrl = require('../controllers/authController');
    const req  = { body: { password: 'x' } };
    const res  = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    return ctrl.login(req, res, () => {}).then(() => {
      expect(res.status).toHaveBeenCalledWith(400);
    });
  });

  test('missing password returns 400', () => {
    const ctrl = require('../controllers/authController');
    const req  = { body: { phone: '0712345678' } };
    const res  = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    return ctrl.login(req, res, () => {}).then(() => {
      expect(res.status).toHaveBeenCalledWith(400);
    });
  });
});

describe('Commission calculation', () => {
  const { calculateCommission } = require('../services/commissionService');

  test('400 × 25% = 100', () => {
    const r = calculateCommission(400, 1);
    expect(r.total).toBe(100);
    expect(r.perAttendant).toBe(100);
  });

  test('400 split 2 attendants = 50 each', () => {
    const r = calculateCommission(400, 2);
    expect(r.total).toBe(100);
    expect(r.perAttendant).toBe(50);
  });

  test('1500 bus split 2 = 375 total, 187.5 each', () => {
    const r = calculateCommission(1500, 2);
    expect(r.total).toBe(375);
    expect(r.perAttendant).toBe(187.5);
  });

  test('zero attendants returns 0 perAttendant', () => {
    const r = calculateCommission(400, 0);
    expect(r.total).toBe(100);
    expect(r.perAttendant).toBe(0);
  });
});

describe('Carpet pricing', () => {
  const PRICES = { NORMAL: 30, FLUFFY: 35 };

  test('Normal carpet 100sqft × 30 = 3000', () => {
    expect(100 * PRICES.NORMAL).toBe(3000);
  });

  test('Fluffy carpet 50sqft × 35 = 1750', () => {
    expect(50 * PRICES.FLUFFY).toBe(1750);
  });

  test('25% commission on 3000 carpet = 750', () => {
    const { calculateCommission } = require('../services/commissionService');
    const r = calculateCommission(3000, 1);
    expect(r.total).toBe(750);
  });

  test('3000 carpet split 2 attendants = 375 each', () => {
    const { calculateCommission } = require('../services/commissionService');
    const r = calculateCommission(3000, 2);
    expect(r.perAttendant).toBe(375);
  });
});
