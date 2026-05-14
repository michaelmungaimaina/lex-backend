'use strict';
const { Branch, User } = require('../models');

exports.list = async (req, res, next) => {
  try {
    const branches = await Branch.findAll({
      where: { is_active: true },
      include: [{ model: User, attributes: ['id','first_name','last_name','role'], where: { is_active: true }, required: false }]
    });
    res.json({ success: true, data: branches });
  } catch (err) { next(err); }
};

exports.getOne = async (req, res, next) => {
  try {
    const branch = await Branch.findByPk(req.params.id);
    if (!branch) return res.status(404).json({ success: false, message: 'Branch not found' });
    res.json({ success: true, data: branch });
  } catch (err) { next(err); }
};

exports.create = async (req, res, next) => {
  try {
    const { name, location, mpesa_cw_paybill, mpesa_cw_consumer_key, mpesa_cw_consumer_secret,
            mpesa_cw_passkey, mpesa_cp_paybill, mpesa_cp_consumer_key, mpesa_cp_consumer_secret, mpesa_cp_passkey } = req.body;
    if (!name) return res.status(400).json({ success: false, message: 'Branch name required' });
    const branch = await Branch.create({
      name, location,
      mpesa_cw_paybill, mpesa_cw_consumer_key, mpesa_cw_consumer_secret, mpesa_cw_passkey,
      mpesa_cp_paybill, mpesa_cp_consumer_key, mpesa_cp_consumer_secret, mpesa_cp_passkey
    });
    res.status(201).json({ success: true, data: branch });
  } catch (err) { next(err); }
};

exports.update = async (req, res, next) => {
  try {
    const branch = await Branch.findByPk(req.params.id);
    if (!branch) return res.status(404).json({ success: false, message: 'Branch not found' });
    await branch.update(req.body);
    res.json({ success: true, data: branch });
  } catch (err) { next(err); }
};

exports.updateMpesa = async (req, res, next) => {
  try {
    const branch = await Branch.findByPk(req.params.id);
    if (!branch) return res.status(404).json({ success: false, message: 'Branch not found' });
    const mpesaFields = [
      'mpesa_cw_paybill','mpesa_cw_consumer_key','mpesa_cw_consumer_secret','mpesa_cw_passkey',
      'mpesa_cp_paybill','mpesa_cp_consumer_key','mpesa_cp_consumer_secret','mpesa_cp_passkey'
    ];
    const updates = {};
    mpesaFields.forEach(f => { if (req.body[f] !== undefined) updates[f] = req.body[f]; });
    await branch.update(updates);
    res.json({ success: true, message: 'M-Pesa credentials updated', data: branch });
  } catch (err) { next(err); }
};

exports.deactivate = async (req, res, next) => {
  try {
    const branch = await Branch.findByPk(req.params.id);
    if (!branch) return res.status(404).json({ success: false, message: 'Branch not found' });
    await branch.update({ is_active: false });
    res.json({ success: true, message: 'Branch deactivated' });
  } catch (err) { next(err); }
};
