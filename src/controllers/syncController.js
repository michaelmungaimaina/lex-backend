'use strict';
const { sequelize, VehicleTransaction, TransactionServiceLine, TransactionAttendant,
        CarpetJob, CarpetJobAttendant, Vehicle, Client, Service, ServicePricing, VehicleModel, User } = require('../models');
const { calculateCommission } = require('../services/commissionService');
const { incrementVehicleWashes, incrementClientCarpetJobs } = require('../services/loyaltyService');
const logger = require('../config/logger');

/* ─────────────────────────────────────────────────────────
   PUSH (offline → server)
   Handles:
     - UUID deduplication
     - Vehicle lookup/create by registration
     - Client lookup/create by name+phone
     - Per-service-line attendant IDs (new spec)
───────────────────────────────────────────────────────── */
exports.push = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { transactions = [], carpet_jobs = [] } = req.body;
    const results = { transactions: [], carpet_jobs: [], errors: [] };

    /* ── Vehicle Transactions ── */
    for (const txnData of transactions) {
      try {
        // 1. Dedup check
        const exists = await VehicleTransaction.findOne({ where: { uuid: txnData.uuid }, transaction: t });
        if (exists) {
          results.transactions.push({ uuid: txnData.uuid, status: 'DUPLICATE', id: exists.id });
          continue;
        }

        // 2. Resolve vehicle_id (create if not exists)
        let vehicleId = txnData.vehicle_id;
        if (!vehicleId && txnData.vehicle_registration) {
          const reg = txnData.vehicle_registration.toUpperCase().replace(/\s+/g, '');
          let vehicle = await Vehicle.findOne({ where: { registration_number: reg }, transaction: t });
          if (!vehicle) {
            vehicle = await Vehicle.create({
              registration_number: reg,
              vehicle_model_id: txnData.vehicle_model_id || 1
            }, { transaction: t });
          }
          vehicleId = vehicle.id;
        }
        if (!vehicleId) throw new Error('Cannot resolve vehicle_id');

        // 3. Create transaction
        const txn = await VehicleTransaction.create({
          uuid:             txnData.uuid,
          branch_id:        txnData.branch_id,
          vehicle_id:       vehicleId,
          supervisor_id:    txnData.supervisor_id || req.user.id,
          transaction_date: txnData.transaction_date || new Date(),
          total_amount:     txnData.total_amount,
          amount_paid:      txnData.amount_paid || 0,
          balance:          txnData.total_amount - (txnData.amount_paid || 0),
          payment_status:   txnData.payment_status || 'PENDING',
          sync_status:      'SYNCED',
          notes:            txnData.notes
        }, { transaction: t });

        // 4. Service lines — each has its own attendant list
        if (txnData.services?.length) {
          for (const svc of txnData.services) {
            const attCount = svc.attendant_ids?.length || 0;
            const comm     = calculateCommission(svc.unit_price, attCount);

            const line = await TransactionServiceLine.create({
              transaction_id:   txn.id,
              service_id:       svc.service_id,
              vehicle_model_id: svc.vehicle_model_id || txnData.vehicle_model_id || 1,
              unit_price:       svc.unit_price,
              commission_rate:  25.00,
              total_commission: comm.total
            }, { transaction: t });

            if (svc.attendant_ids?.length) {
              for (const attId of svc.attendant_ids) {
                await TransactionAttendant.create({
                  transaction_service_line_id: line.id,
                  attendant_id:                attId,
                  commission_amount:           svc.commission_per_attendant || comm.perAttendant,
                  commission_status:           'PENDING'
                }, { transaction: t });
              }
            }
          }
        }

        await incrementVehicleWashes(vehicleId, t);
        results.transactions.push({ uuid: txnData.uuid, status: 'SYNCED', id: txn.id });
        logger.debug(`Synced transaction ${txnData.uuid}`);
      } catch (err) {
        logger.error(`Sync error for txn ${txnData.uuid}:`, err.message);
        logger.error(`Full error:`, err);
        logger.error(`Transaction data:`, JSON.stringify(txnData, null, 2));
        results.errors.push({ uuid: txnData.uuid, error: err.message });
      }
    }

    /* ── Carpet Jobs ── */
    for (const jobData of carpet_jobs) {
      try {
        const exists = await CarpetJob.findOne({ where: { uuid: jobData.uuid }, transaction: t });
        if (exists) {
          results.carpet_jobs.push({ uuid: jobData.uuid, status: 'DUPLICATE', id: exists.id });
          continue;
        }

        // Resolve client_id
        let clientId = (jobData.client_id && Number(jobData.client_id) > 0) ? Number(jobData.client_id) : null;
        if (!clientId) {
          // 1. Phone match
          if (jobData.client_phone && jobData.client_phone !== '0000000000') {
            const byPhone = await Client.findOne({ where: { phone: jobData.client_phone }, transaction: t });
            if (byPhone) clientId = byPhone.id;
          }
          // 2. Name match (case-insensitive)
          if (!clientId && jobData.client_name && jobData.client_name !== 'Walk-in') {
            const byName = await Client.findOne({
              where: sequelize.where(sequelize.fn('LOWER', sequelize.col('name')), jobData.client_name.toLowerCase()),
              transaction: t
            });
            if (byName) clientId = byName.id;
          }
          // 3. Create from name/phone
          if (!clientId && (jobData.client_name || jobData.client_phone)) {
            const newClient = await Client.create({
              name:  jobData.client_name  || 'Walk-in',
              phone: jobData.client_phone || '0000000000'
            }, { transaction: t });
            clientId = newClient.id;
          }
          // 4. Guaranteed Walk-in fallback — NEVER fails
          if (!clientId) {
            const [walkin] = await Client.findOrCreate({      // ← const not let
              where:    { name: 'Walk-in', phone: '0000000000' },
              defaults: { name: 'Walk-in', phone: '0000000000' },
              transaction: t
            });
            clientId = walkin.id;
          }
        }

        // Safety net — eliminates "Cannot resolve client_id" forever
        if (!clientId) {
          throw new Error('Walk-in client could not be created — check DB connectivity');
        }
        /*if (!clientId && jobData.client_name) {
          let client = await Client.findOne({ where: { phone: jobData.client_phone || '' }, transaction: t });
          if (!client && jobData.client_name) {
            client = await Client.create({
              name:  jobData.client_name,
              phone: jobData.client_phone || '0000000000'
            }, { transaction: t });
          }
          clientId = client?.id;
        }
        if (!clientId) throw new Error('Cannot resolve client_id');*/

        const PRICES = { NORMAL: 30, FLUFFY: 35 };
        const pricePerSqft = PRICES[jobData.carpet_type] || 30;
        const totalAmount  = parseFloat(jobData.square_footage) * pricePerSqft;

        const job = await CarpetJob.create({
          uuid:           jobData.uuid,
          branch_id:      jobData.branch_id,
          supervisor_id:  jobData.supervisor_id || req.user.id,
          client_id:      clientId,
          job_date:       jobData.job_date || new Date(),
          carpet_type:    jobData.carpet_type,
          square_footage: parseFloat(jobData.square_footage),
          price_per_sqft: pricePerSqft,
          total_amount:   totalAmount,
          balance:        totalAmount,
          payment_status: 'UNPAID',
          sync_status:    'SYNCED',
          notes:          jobData.notes
        }, { transaction: t });

        // Per-carpet attendant assignment
        const attIds  = jobData.attendant_ids || [];
        const attCount = attIds.length;
        const comm     = calculateCommission(totalAmount, attCount);

        for (const attId of attIds) {
          await CarpetJobAttendant.create({
            carpet_job_id:     job.id,
            attendant_id:      attId,
            commission_amount: jobData.commission_per_attendant || comm.perAttendant,
            commission_status: 'PENDING'
          }, { transaction: t });
        }

        await incrementClientCarpetJobs(clientId, t);
        results.carpet_jobs.push({ uuid: jobData.uuid, status: 'SYNCED', id: job.id });
        logger.debug(`Synced carpet job ${jobData.uuid}`);
      } catch (err) {
        logger.error(`Sync error for carpet ${jobData.uuid}:`, err.message);
        results.errors.push({ uuid: jobData.uuid, error: err.message });
      }
    }

    await t.commit();

    logger.info('Sync push complete', {
      userId: req.user.id,
      txns:   results.transactions.length,
      carpets: results.carpet_jobs.length,
      errors:  results.errors.length
    });

    res.json({ success: true, results });
  } catch (err) { await t.rollback(); next(err); }
};

/* ─────────────────────────────────────────────────────────
   PULL (server → device: services, models, users)
───────────────────────────────────────────────────────── */
exports.pull = async (req, res, next) => {
  try {
    const { branch_id } = req.query;
    const branchId = branch_id || req.user.branch_id;

    const [services, vehicleModels, users] = await Promise.all([
      Service.findAll({
        where: { is_active: true },
        include: [{ model: ServicePricing, include: [{ model: VehicleModel, attributes: ['id','name'] }] }]
      }),
      VehicleModel.findAll({ where: { is_active: true }, order: [['name','ASC']] }),
      User.findAll({
        where: { branch_id: branchId, is_active: true },
        attributes: { exclude: ['password_hash'] }
      })
    ]);

    res.json({
      success: true,
      data: {
        services,
        vehicle_models:  vehicleModels,
        users,
        sync_timestamp:  new Date().toISOString()
      }
    });
  } catch (err) { next(err); }
};
