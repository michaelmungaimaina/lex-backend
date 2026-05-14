'use strict';
const jwt    = require('jsonwebtoken');
const { User } = require('../models');
const logger = require('../config/logger');

const ROLE_HIERARCHY = { DIRECTOR: 5, OPS_MANAGER: 4, PAYROLL_ADMIN: 3, SUPERVISOR: 2, ATTENDANT: 1 };

const authenticate = async (req, res, next) => {
  try {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Bearer '))
      return res.status(401).json({ success: false, message: 'No token provided' });

    const token = auth.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findByPk(decoded.id, {
      attributes: { exclude: ['password_hash'] },
      include: [{ model: require('../models').Branch, attributes: ['id','name'] }]
    });
    if (!user || !user.is_active)
      return res.status(401).json({ success: false, message: 'User inactive or not found' });

    req.user = user;
    next();
  } catch (err) {
    logger.warn('Auth error:', err.message);
    return res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
};

const authorize = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role))
    return res.status(403).json({ success: false, message: `Access denied. Required: ${roles.join(' or ')}` });
  next();
};

const authorizeMinRole = (minRole) => (req, res, next) => {
  if ((ROLE_HIERARCHY[req.user.role] || 0) < (ROLE_HIERARCHY[minRole] || 0))
    return res.status(403).json({ success: false, message: 'Insufficient permissions' });
  next();
};

module.exports = { authenticate, authorize, authorizeMinRole, ROLE_HIERARCHY };
