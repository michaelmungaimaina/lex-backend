'use strict';
const { Op }    = require('sequelize');
const { Client, Vehicle, CarpetJob } = require('../models');

exports.list = async (req, res, next) => {
  try {
    const { search, page = 1, limit = 20 } = req.query;
    const where = {};
    if (search) {
      where[Op.or] = [
        { name:  { [Op.like]: `%${search}%` } },
        { phone: { [Op.like]: `%${search}%` } }
      ];
    }
    const { count, rows } = await Client.findAndCountAll({
      where, limit: parseInt(limit), offset: (page - 1) * limit,
      order: [['name','ASC']]
    });
    res.json({ success: true, data: rows, pagination: { total: count, page: parseInt(page), pages: Math.ceil(count / limit) } });
  } catch (err) { next(err); }
};

exports.getOne = async (req, res, next) => {
  try {
    const client = await Client.findByPk(req.params.id, {
      include: [{ model: Vehicle }, { model: CarpetJob, limit: 10, order: [['job_date','DESC']] }]
    });
    if (!client) return res.status(404).json({ success: false, message: 'Client not found' });
    res.json({ success: true, data: client });
  } catch (err) { next(err); }
};

exports.create = async (req, res, next) => {
  try {
    const { name, phone, email } = req.body;
    if (!name || !phone)
      return res.status(400).json({ success: false, message: 'name and phone required' });

    const [client, created] = await Client.findOrCreate({
      where: { phone: phone.trim() },
      defaults: { name: name.trim(), email }
    });
    if (!created) {
      await client.update({ name: name.trim(), email });
    }
    res.status(created ? 201 : 200).json({ success: true, data: client, created });
  } catch (err) { next(err); }
};

exports.update = async (req, res, next) => {
  try {
    const client = await Client.findByPk(req.params.id);
    if (!client) return res.status(404).json({ success: false, message: 'Client not found' });
    await client.update(req.body);
    res.json({ success: true, data: client });
  } catch (err) { next(err); }
};

exports.enrollLoyalty = async (req, res, next) => {
  try {
    const client = await Client.findByPk(req.params.id);
    if (!client) return res.status(404).json({ success: false, message: 'Client not found' });
    if (client.is_loyalty_member)
      return res.json({ success: true, message: 'Already enrolled', data: client });

    await client.update({ is_loyalty_member: true, loyalty_enrolled_at: new Date() });
    res.json({ success: true, message: 'Enrolled in loyalty programme', data: client });
  } catch (err) { next(err); }
};

exports.loyaltyStatus = async (req, res, next) => {
  try {
    const client = await Client.findByPk(req.params.id);
    if (!client) return res.status(404).json({ success: false, message: 'Client not found' });

    const { LoyaltyReward } = require('../models');
    const rewards = await LoyaltyReward.findAll({
      where: { client_id: client.id },
      order: [['createdAt','DESC']]
    });
    res.json({
      success: true,
      data: {
        client,
        carpet_jobs_count: client.carpet_jobs_count,
        reward_pending:    client.carpet_reward_pending,
        rewards
      }
    });
  } catch (err) { next(err); }
};
