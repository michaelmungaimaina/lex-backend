'use strict';
const bcrypt = require('bcryptjs');
const jwt    = require('jsonwebtoken');
const { User, Branch, RefreshToken } = require('../models');
const logger = require('../config/logger');

const signAccess = (user) =>
  jwt.sign({ id: user.id, role: user.role, branch_id: user.branch_id },
    process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '8h' });

const signRefresh = (userId) =>
  jwt.sign({ id: userId },
    process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' });

exports.login = async (req, res, next) => {
  try {
    const { last_name, password } = req.body;
    if (!last_name || !password)
      return res.status(400).json({ success: false, message: 'Last name and password are required' });

    const user = await User.findOne({
      where: { last_name: last_name.trim() },
      include: [{ model: Branch, attributes: ['id','name'] }]
    });

    if (!user || !user.is_active)
      return res.status(401).json({ success: false, message: 'Invalid credentials' });

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid)
      return res.status(401).json({ success: false, message: 'Invalid credentials' });

    const accessToken  = signAccess(user);
    const refreshToken = signRefresh(user.id);

    // Store refresh token
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await RefreshToken.create({ user_id: user.id, token: refreshToken, expires_at: expiresAt });

    logger.info('Login', { userId: user.id, role: user.role });

    res.json({
      success: true,
      token:   accessToken,
      refresh_token: refreshToken,
      user: {
        id:          user.id,
        name:        `${user.first_name} ${user.last_name}`,
        first_name:  user.first_name,
        last_name:   user.last_name,
        phone:       user.phone,
        email:       user.email,
        role:        user.role,
        branch_id:   user.branch_id,
        branch_name: user.Branch?.name || '',
        commission_rate: user.commission_rate
      }
    });
  } catch (err) { next(err); }
};

exports.refresh = async (req, res, next) => {
  try {
    const { refresh_token } = req.body;
    if (!refresh_token)
      return res.status(400).json({ success: false, message: 'Refresh token required' });

    const decoded = jwt.verify(
      refresh_token,
      process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET
    );

    const stored = await RefreshToken.findOne({
      where: { user_id: decoded.id, token: refresh_token, is_revoked: false }
    });
    if (!stored || stored.expires_at < new Date())
      return res.status(401).json({ success: false, message: 'Refresh token expired or invalid' });

    const user = await User.findByPk(decoded.id);
    if (!user || !user.is_active)
      return res.status(401).json({ success: false, message: 'User not found or inactive' });

    const newAccess  = signAccess(user);
    const newRefresh = signRefresh(user.id);

    // Rotate refresh token
    await stored.update({ is_revoked: true });
    await RefreshToken.create({
      user_id:    user.id,
      token:      newRefresh,
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    });

    res.json({ success: true, token: newAccess, refresh_token: newRefresh });
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError')
      return res.status(401).json({ success: false, message: 'Invalid refresh token' });
    next(err);
  }
};

exports.logout = async (req, res, next) => {
  try {
    const { refresh_token } = req.body;
    if (refresh_token) {
      await RefreshToken.update(
        { is_revoked: true },
        { where: { user_id: req.user.id, token: refresh_token } }
      );
    }
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) { next(err); }
};

exports.me = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.user.id, {
      attributes: { exclude: ['password_hash'] },
      include: [{ model: Branch, attributes: ['id','name','location'] }]
    });
    res.json({ success: true, data: user });
  } catch (err) { next(err); }
};

exports.changePassword = async (req, res, next) => {
  try {
    const { current_password, new_password } = req.body;
    if (!current_password || !new_password)
      return res.status(400).json({ success: false, message: 'Both fields required' });
    if (new_password.length < 8)
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters' });

    const user = await User.findByPk(req.user.id);
    const valid = await bcrypt.compare(current_password, user.password_hash);
    if (!valid)
      return res.status(401).json({ success: false, message: 'Current password incorrect' });

    const hash = await bcrypt.hash(new_password, 12);
    await user.update({ password_hash: hash });

    // Revoke all refresh tokens to force re-login on other devices
    await RefreshToken.update({ is_revoked: true }, { where: { user_id: user.id } });

    res.json({ success: true, message: 'Password changed. Please log in again on all devices.' });
  } catch (err) { next(err); }
};
