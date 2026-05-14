'use strict';
const bcrypt = require('bcryptjs');
const { User, Branch } = require('../models');
const { Op } = require('sequelize');

exports.list = async (req, res, next) => {
  try {
    const where = { is_active: true };
    if (req.query.branch_id) where.branch_id = req.query.branch_id;
    if (req.query.role)      where.role = req.query.role;

    // Supervisors and attendants can only see their own branch
    if (['SUPERVISOR','ATTENDANT'].includes(req.user.role))
      where.branch_id = req.user.branch_id;

    const users = await User.findAll({
      where,
      attributes: { exclude: ['password_hash'] },
      include: [{ model: Branch, attributes: ['id','name'] }],
      order: [['first_name','ASC']]
    });
    res.json({ success: true, data: users });
  } catch (err) { next(err); }
};

exports.getOne = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.params.id, {
      attributes: { exclude: ['password_hash'] },
      include: [{ model: Branch, attributes: ['id','name'] }]
    });
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    res.json({ success: true, data: user });
  } catch (err) { next(err); }
};

exports.create = async (req, res, next) => {
  try {
    const { first_name, last_name, email, phone, password, role, branch_id, national_id, kra_pin, bank_account } = req.body;
    if (!first_name || !last_name || !phone || !password || !role)
      return res.status(400).json({ success: false, message: 'Required: first_name, last_name, phone, password, role' });

    if (!['DIRECTOR','OPS_MANAGER','PAYROLL_ADMIN','SUPERVISOR','ATTENDANT'].includes(role))
      return res.status(400).json({ success: false, message: 'Invalid role' });

    const existing = await User.findOne({ where: { phone } });
    if (existing) return res.status(409).json({ success: false, message: 'Phone already registered' });

    const hash = await bcrypt.hash(password, 12);
    const user = await User.create({
      first_name, last_name, email, phone, password_hash: hash,
      role, branch_id: branch_id || req.user.branch_id,
      national_id, kra_pin, bank_account
    });

    const result = await User.findByPk(user.id, { attributes: { exclude: ['password_hash'] } });
    res.status(201).json({ success: true, data: result });
  } catch (err) { next(err); }
};

exports.update = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    const { first_name, last_name, email, phone, role, branch_id, is_active, national_id, kra_pin, bank_account, commission_rate } = req.body;
    await user.update({ first_name, last_name, email, phone, role, branch_id, is_active, national_id, kra_pin, bank_account, commission_rate });

    const result = await User.findByPk(user.id, { attributes: { exclude: ['password_hash'] } });
    res.json({ success: true, data: result });
  } catch (err) { next(err); }
};

exports.resetPassword = async (req, res, next) => {
  try {
    if (!['DIRECTOR','OPS_MANAGER'].includes(req.user.role))
      return res.status(403).json({ success: false, message: 'Only Director or Ops Manager can reset passwords' });

    const { new_password } = req.body;
    if (!new_password || new_password.length < 8)
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters' });

    const user = await User.findByPk(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    await user.update({ password_hash: await bcrypt.hash(new_password, 12) });
    res.json({ success: true, message: 'Password reset successfully' });
  } catch (err) { next(err); }
};

exports.deactivate = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    await user.update({ is_active: false });
    res.json({ success: true, message: 'User deactivated' });
  } catch (err) { next(err); }
};
