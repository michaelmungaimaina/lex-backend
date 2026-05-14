'use strict';
const { sequelize, StockConsumable, StockUsageLog, StockEquipment, StockAssignment, PettyCash, User, Branch } = require('../models');
const { Op } = require('sequelize');

/* ══════════════════════════════════════════════════════════
   CONSUMABLES
══════════════════════════════════════════════════════════ */
exports.listConsumables = async (req, res, next) => {
  try {
    const where = { branch_id: req.query.branch_id || req.user.branch_id };
    if (req.query.status)   where.status = req.query.status;
    if (req.query.category) where.category = req.query.category;

    const items = await StockConsumable.findAll({
      where,
      include: [{ model: User, as: 'adder', attributes: ['id','first_name','last_name'] }],
      order: [['status','ASC'], ['opened_at','DESC']]
    });
    res.json({ success: true, data: items });
  } catch (err) { next(err); }
};

exports.getConsumable = async (req, res, next) => {
  try {
    const item = await StockConsumable.findByPk(req.params.id, {
      include: [{ model: StockUsageLog, include: [{ model: User, as: 'recorder', attributes: ['id','first_name','last_name'] }], order: [['recorded_at','DESC']] }]
    });
    if (!item) return res.status(404).json({ success: false, message: 'Consumable not found' });
    res.json({ success: true, data: item });
  } catch (err) { next(err); }
};

exports.createConsumable = async (req, res, next) => {
  try {
    const { name, category, unit, opening_quantity, notes } = req.body;
    if (!name || !category || !opening_quantity)
      return res.status(400).json({ success: false, message: 'name, category, opening_quantity required' });

    const item = await StockConsumable.create({
      branch_id:        req.body.branch_id || req.user.branch_id,
      name, category,
      unit:             unit || 'unit',
      opening_quantity: parseFloat(opening_quantity),
      current_quantity: parseFloat(opening_quantity),
      status:           'OPEN',
      opened_at:        new Date(),
      added_by:         req.user.id,
      notes
    });
    res.status(201).json({ success: true, data: item });
  } catch (err) { next(err); }
};

exports.recordUsage = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { amount_used, note } = req.body;
    if (!amount_used || amount_used <= 0)
      throw Object.assign(new Error('amount_used must be > 0'), { status: 400 });

    const item = await StockConsumable.findByPk(req.params.id, { transaction: t });
    if (!item) throw Object.assign(new Error('Consumable not found'), { status: 404 });
    if (item.status === 'FINISHED') throw Object.assign(new Error('Item is already marked finished'), { status: 400 });

    await StockUsageLog.create({
      consumable_id: item.id,
      amount_used:   parseFloat(amount_used),
      note,
      recorded_by:   req.user.id,
      recorded_at:   new Date()
    }, { transaction: t });

    const newQty = Math.max(0, parseFloat(item.current_quantity) - parseFloat(amount_used));
    const newStatus = newQty <= 0 ? 'FINISHED' : 'OPEN';
    await item.update({
      current_quantity: newQty,
      status:           newStatus,
      finished_at:      newStatus === 'FINISHED' ? new Date() : null
    }, { transaction: t });

    await t.commit();
    res.json({ success: true, data: item, remaining: newQty, status: newStatus });
  } catch (err) { await t.rollback(); next(err); }
};

exports.restockConsumable = async (req, res, next) => {
  try {
    const { new_quantity, notes } = req.body;
    const old = await StockConsumable.findByPk(req.params.id);
    if (!old) return res.status(404).json({ success: false, message: 'Consumable not found' });

    // Mark old as finished if open
    if (old.status === 'OPEN') {
      await old.update({ status: 'FINISHED', finished_at: new Date() });
    }

    // Create new item
    const newItem = await StockConsumable.create({
      branch_id:        old.branch_id,
      name:             old.name,
      category:         old.category,
      unit:             old.unit,
      opening_quantity: parseFloat(new_quantity || old.opening_quantity),
      current_quantity: parseFloat(new_quantity || old.opening_quantity),
      status:           'OPEN',
      opened_at:        new Date(),
      added_by:         req.user.id,
      notes
    });

    res.status(201).json({ success: true, message: 'New stock opened', data: newItem });
  } catch (err) { next(err); }
};

exports.usageLogs = async (req, res, next) => {
  try {
    const logs = await StockUsageLog.findAll({
      where: { consumable_id: req.params.id },
      include: [{ model: User, as: 'recorder', attributes: ['id','first_name','last_name'] }],
      order: [['recorded_at','DESC']]
    });
    res.json({ success: true, data: logs });
  } catch (err) { next(err); }
};

/* ══════════════════════════════════════════════════════════
   EQUIPMENT
══════════════════════════════════════════════════════════ */
exports.listEquipment = async (req, res, next) => {
  try {
    const where = { branch_id: req.query.branch_id || req.user.branch_id };
    if (req.query.status) where.status = req.query.status;
    if (req.query.type)   where.type = req.query.type;

    const items = await StockEquipment.findAll({
      where,
      include: [{ model: User, as: 'assignedTo', attributes: ['id','first_name','last_name'], required: false }],
      order: [['status','ASC'], ['name','ASC']]
    });
    res.json({ success: true, data: items });
  } catch (err) { next(err); }
};

exports.createEquipment = async (req, res, next) => {
  try {
    const { name, type, serial_number, notes, quantity } = req.body;
    if (!name || !type)
      return res.status(400).json({ success: false, message: 'name and type required' });

    const qty = parseInt(quantity) || 1;
    const created = [];
    for (let i = 0; i < qty; i++) {
      const eq = await StockEquipment.create({
        branch_id:     req.body.branch_id || req.user.branch_id,
        name:          qty > 1 ? `${name} #${i + 1}` : name,
        type,
        serial_number: qty === 1 ? serial_number : null,
        status:        'AVAILABLE',
        added_by:      req.user.id,
        notes
      });
      created.push(eq);
    }
    res.status(201).json({ success: true, data: created, count: created.length });
  } catch (err) { next(err); }
};

exports.updateEquipmentStatus = async (req, res, next) => {
  try {
    const { status, notes } = req.body;
    const valid = ['AVAILABLE','ASSIGNED','MAINTENANCE','OUT_OF_SERVICE'];
    if (!valid.includes(status))
      return res.status(400).json({ success: false, message: `status must be one of: ${valid.join(', ')}` });

    const eq = await StockEquipment.findByPk(req.params.id);
    if (!eq) return res.status(404).json({ success: false, message: 'Equipment not found' });

    await eq.update({ status, notes: notes || eq.notes });
    res.json({ success: true, data: eq });
  } catch (err) { next(err); }
};

/* ══════════════════════════════════════════════════════════
   ASSIGNMENTS — item ↔ attendant (liability tracking)
══════════════════════════════════════════════════════════ */
exports.assignEquipment = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { attendant_id, notes } = req.body;
    if (!attendant_id)
      throw Object.assign(new Error('attendant_id required'), { status: 400 });

    const eq = await StockEquipment.findByPk(req.params.id, { transaction: t });
    if (!eq) throw Object.assign(new Error('Equipment not found'), { status: 404 });
    if (eq.status === 'ASSIGNED') throw Object.assign(new Error('Equipment is already assigned'), { status: 400 });

    const attendant = await User.findByPk(attendant_id, { transaction: t });
    if (!attendant) throw Object.assign(new Error('Attendant not found'), { status: 404 });

    const assignment = await StockAssignment.create({
      equipment_id: eq.id,
      attendant_id,
      branch_id:    eq.branch_id,
      assigned_by:  req.user.id,
      assigned_at:  new Date(),
      status:       'ASSIGNED',
      notes
    }, { transaction: t });

    await eq.update({ status: 'ASSIGNED', assigned_to_id: attendant_id, assigned_at: new Date() }, { transaction: t });
    await t.commit();

    res.status(201).json({ success: true, data: assignment, message: `${eq.name} assigned to ${attendant.first_name}` });
  } catch (err) { await t.rollback(); next(err); }
};

exports.returnEquipment = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { notes } = req.body;
    const eq = await StockEquipment.findByPk(req.params.id, { transaction: t });
    if (!eq) throw Object.assign(new Error('Equipment not found'), { status: 404 });
    if (eq.status !== 'ASSIGNED') throw Object.assign(new Error('Equipment is not currently assigned'), { status: 400 });

    // Close all open assignments
    const open = await StockAssignment.findAll({
      where: { equipment_id: eq.id, status: 'ASSIGNED' },
      transaction: t
    });
    for (const a of open) {
      await a.update({ status: 'RETURNED', returned_at: new Date(), notes: notes || a.notes }, { transaction: t });
    }

    await eq.update({ status: 'AVAILABLE', assigned_to_id: null, assigned_at: null }, { transaction: t });
    await t.commit();
    res.json({ success: true, message: `${eq.name} marked as returned` });
  } catch (err) { await t.rollback(); next(err); }
};

exports.listAssignments = async (req, res, next) => {
  try {
    const where = {};
    if (req.query.branch_id)    where.branch_id = req.query.branch_id || req.user.branch_id;
    if (req.query.attendant_id) where.attendant_id = req.query.attendant_id;
    if (req.query.status)       where.status = req.query.status;
    if (req.query.equipment_id) where.equipment_id = req.query.equipment_id;

    const assignments = await StockAssignment.findAll({
      where,
      include: [
        { model: StockEquipment, attributes: ['id','name','type','serial_number'] },
        { model: User, as: 'attendant',  attributes: ['id','first_name','last_name'] },
        { model: User, as: 'assigner',   attributes: ['id','first_name','last_name'] }
      ],
      order: [['assigned_at','DESC']]
    });
    res.json({ success: true, data: assignments });
  } catch (err) { next(err); }
};

exports.attendantAssignments = async (req, res, next) => {
  try {
    const assignments = await StockAssignment.findAll({
      where: { attendant_id: req.params.attendant_id, status: 'ASSIGNED' },
      include: [{ model: StockEquipment, attributes: ['id','name','type','serial_number'] }],
      order: [['assigned_at','DESC']]
    });
    res.json({ success: true, data: assignments });
  } catch (err) { next(err); }
};

/* ══════════════════════════════════════════════════════════
   PETTY CASH
══════════════════════════════════════════════════════════ */
exports.listPettyCash = async (req, res, next) => {
  try {
    const where = { branch_id: req.query.branch_id || req.user.branch_id };
    if (req.query.type)      where.type = req.query.type;
    if (req.query.category)  where.category = req.query.category;
    if (req.query.date_from && req.query.date_to) {
      where.recorded_at = { [Op.between]: [req.query.date_from, req.query.date_to + ' 23:59:59'] };
    }

    const entries = await PettyCash.findAll({
      where,
      include: [{ model: User, as: 'recorder', attributes: ['id','first_name','last_name'] }],
      order: [['recorded_at','DESC']]
    });

    // Running balance
    let balance = 0;
    const withBalance = entries.slice().reverse().map(e => {
      if (e.type === 'CREDIT') balance += parseFloat(e.amount);
      else                     balance -= parseFloat(e.amount);
      return { ...e.toJSON(), running_balance: Math.round(balance * 100) / 100 };
    }).reverse();

    res.json({
      success: true,
      data:    withBalance,
      summary: {
        total_credits:  entries.filter(e => e.type === 'CREDIT').reduce((s,e) => s + parseFloat(e.amount), 0),
        total_expenses: entries.filter(e => e.type === 'EXPENSE').reduce((s,e) => s + parseFloat(e.amount), 0),
        balance
      }
    });
  } catch (err) { next(err); }
};

exports.createPettyCash = async (req, res, next) => {
  try {
    const { type, amount, description, category, receipt_ref } = req.body;
    if (!type || !amount || !description || !category)
      return res.status(400).json({ success: false, message: 'type, amount, description, category required' });
    if (!['EXPENSE','CREDIT'].includes(type))
      return res.status(400).json({ success: false, message: 'type must be EXPENSE or CREDIT' });

    const entry = await PettyCash.create({
      branch_id:   req.body.branch_id || req.user.branch_id,
      type, amount: parseFloat(amount), description, category, receipt_ref,
      recorded_by: req.user.id,
      recorded_at: new Date()
    });
    res.status(201).json({ success: true, data: entry });
  } catch (err) { next(err); }
};

exports.deletePettyCash = async (req, res, next) => {
  try {
    if (!['DIRECTOR','OPS_MANAGER'].includes(req.user.role))
      return res.status(403).json({ success: false, message: 'Only Director or Ops Manager can delete petty cash entries' });
    const entry = await PettyCash.findByPk(req.params.id);
    if (!entry) return res.status(404).json({ success: false, message: 'Entry not found' });
    await entry.destroy();
    res.json({ success: true, message: 'Entry deleted' });
  } catch (err) { next(err); }
};
