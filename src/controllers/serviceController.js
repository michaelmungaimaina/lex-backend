'use strict';
const { Service, ServicePricing, VehicleModel } = require('../models');

exports.list = async (req, res, next) => {
  try {
    const where = {};
    if (req.query.service_type) where.service_type = req.query.service_type;
    if (req.query.active !== 'false') where.is_active = true;

    const services = await Service.findAll({
      where,
      include: [{
        model: ServicePricing,
        include: [{ model: VehicleModel, attributes: ['id','name'] }]
      }],
      order: [['name','ASC']]
    });
    res.json({ success: true, data: services });
  } catch (err) { next(err); }
};

exports.getOne = async (req, res, next) => {
  try {
    const service = await Service.findByPk(req.params.id, {
      include: [{ model: ServicePricing, include: [{ model: VehicleModel }] }]
    });
    if (!service) return res.status(404).json({ success: false, message: 'Service not found' });
    res.json({ success: true, data: service });
  } catch (err) { next(err); }
};

exports.create = async (req, res, next) => {
  try {
    const { name, description, service_type, pricing } = req.body;
    if (!name || !service_type)
      return res.status(400).json({ success: false, message: 'name and service_type required' });

    const service = await Service.create({ name, description, service_type });

    if (pricing && Array.isArray(pricing)) {
      for (const p of pricing) {
        await ServicePricing.create({
          service_id: service.id,
          vehicle_model_id: p.vehicle_model_id,
          price: p.price
        });
      }
    }

    const result = await Service.findByPk(service.id, {
      include: [{ model: ServicePricing, include: [VehicleModel] }]
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) { next(err); }
};

exports.update = async (req, res, next) => {
  try {
    const service = await Service.findByPk(req.params.id);
    if (!service) return res.status(404).json({ success: false, message: 'Service not found' });

    const { name, description, service_type, is_active } = req.body;
    await service.update({ name, description, service_type, is_active });
    res.json({ success: true, data: service });
  } catch (err) { next(err); }
};

exports.upsertPricing = async (req, res, next) => {
  try {
    const { vehicle_model_id, price } = req.body;
    if (!vehicle_model_id || price === undefined)
      return res.status(400).json({ success: false, message: 'vehicle_model_id and price required' });

    const [pricing, created] = await ServicePricing.upsert({
      service_id: req.params.id,
      vehicle_model_id,
      price
    }, { returning: true });

    res.json({ success: true, data: pricing, created });
  } catch (err) { next(err); }
};

exports.deletePricing = async (req, res, next) => {
  try {
    await ServicePricing.destroy({
      where: { service_id: req.params.id, vehicle_model_id: req.params.modelId }
    });
    res.json({ success: true, message: 'Pricing deleted' });
  } catch (err) { next(err); }
};

exports.listVehicleModels = async (req, res, next) => {
  try {
    const models = await VehicleModel.findAll({ where: { is_active: true }, order: [['name','ASC']] });
    res.json({ success: true, data: models });
  } catch (err) { next(err); }
};

exports.createVehicleModel = async (req, res, next) => {
  try {
    const { name } = req.body;
    if (!name) return res.status(400).json({ success: false, message: 'Name required' });
    const model = await VehicleModel.create({ name });
    res.status(201).json({ success: true, data: model });
  } catch (err) { next(err); }
};
