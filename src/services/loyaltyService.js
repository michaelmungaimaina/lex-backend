'use strict';
const { Vehicle, Client, LoyaltyReward } = require('../models');

const CARWASH_REWARD_THRESHOLD = 10;
const CARPET_REWARD_THRESHOLD  = 10;

/**
 * Increment loyalty washes for a vehicle after a successful transaction.
 * Triggers a FREE_WASH reward every 10 washes.
 */
const incrementVehicleWashes = async (vehicleId, t) => {
  const vehicle = await Vehicle.findByPk(vehicleId, { transaction: t });
  if (!vehicle) return;

  const newCount = (vehicle.loyalty_washes || 0) + 1;
  const isMilestone = newCount % CARWASH_REWARD_THRESHOLD === 0;

  await vehicle.update({
    loyalty_washes: newCount,
    loyalty_free_pending: isMilestone ? true : vehicle.loyalty_free_pending
  }, { transaction: t });

  if (isMilestone) {
    await LoyaltyReward.create({
      vehicle_id:       vehicleId,
      reward_type:      'FREE_WASH',
      washes_at_reward: newCount,
      is_redeemed:      false
    }, { transaction: t });
  }
};

/**
 * Redeem the pending free wash for a vehicle.
 */
const redeemFreeWash = async (vehicleId, transactionId, t) => {
  const vehicle = await Vehicle.findByPk(vehicleId, { transaction: t });
  if (!vehicle || !vehicle.loyalty_free_pending) return false;

  const reward = await LoyaltyReward.findOne({
    where: { vehicle_id: vehicleId, reward_type: 'FREE_WASH', is_redeemed: false },
    transaction: t
  });

  if (reward) {
    await reward.update({
      is_redeemed: true,
      redeemed_at: new Date(),
      redeemed_transaction_id: transactionId
    }, { transaction: t });
  }

  await vehicle.update({ loyalty_free_pending: false }, { transaction: t });
  return true;
};

/**
 * Increment carpet jobs count for a client.
 * Triggers a CARPET_REWARD every 10 jobs.
 */
const incrementClientCarpetJobs = async (clientId, t) => {
  const client = await Client.findByPk(clientId, { transaction: t });
  if (!client) return;

  const newCount = (client.carpet_jobs_count || 0) + 1;
  const isMilestone = newCount % CARPET_REWARD_THRESHOLD === 0;

  await client.update({
    carpet_jobs_count:    newCount,
    carpet_reward_pending: isMilestone ? true : client.carpet_reward_pending
  }, { transaction: t });

  if (isMilestone) {
    await LoyaltyReward.create({
      client_id:        clientId,
      reward_type:      'CARPET_REWARD',
      washes_at_reward: newCount,
      is_redeemed:      false
    }, { transaction: t });
  }
};

module.exports = { incrementVehicleWashes, redeemFreeWash, incrementClientCarpetJobs };
