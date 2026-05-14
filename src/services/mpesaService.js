'use strict';
const axios  = require('axios');
const logger = require('../config/logger');

const BASE_URL = process.env.MPESA_ENV === 'production'
  ? 'https://api.safaricom.co.ke'
  : 'https://sandbox.safaricom.co.ke';

/**
 * Get per-branch, per-service-type M-Pesa credentials.
 * Credentials can come from environment variables OR from the branches DB table.
 */
const getBranchConfig = (branchId, serviceType, branchRow = null) => {
  // If branch row was passed (from DB), use its stored credentials
  if (branchRow) {
    if (serviceType === 'CARWASH' && branchRow.mpesa_cw_paybill) {
      return {
        paybill:        branchRow.mpesa_cw_paybill,
        consumerKey:    branchRow.mpesa_cw_consumer_key,
        consumerSecret: branchRow.mpesa_cw_consumer_secret,
        passkey:        branchRow.mpesa_cw_passkey
      };
    }
    if (serviceType === 'CARPET' && branchRow.mpesa_cp_paybill) {
      return {
        paybill:        branchRow.mpesa_cp_paybill,
        consumerKey:    branchRow.mpesa_cp_consumer_key,
        consumerSecret: branchRow.mpesa_cp_consumer_secret,
        passkey:        branchRow.mpesa_cp_passkey
      };
    }
  }

  // Fall back to environment-variable config
  const key = `${branchId}_${serviceType}`;
  const envConfigs = {
    '1_CARWASH': { paybill: process.env.MPESA_CW_LK_PAYBILL || '4168143',  consumerKey: process.env.MPESA_CW_LK_CONSUMER_KEY, consumerSecret: process.env.MPESA_CW_LK_CONSUMER_SECRET, passkey: process.env.MPESA_CW_LK_PASSKEY },
    '2_CARWASH': { paybill: process.env.MPESA_CW_KM_PAYBILL || '41681431', consumerKey: process.env.MPESA_CW_KM_CONSUMER_KEY, consumerSecret: process.env.MPESA_CW_KM_CONSUMER_SECRET, passkey: process.env.MPESA_CW_KM_PASSKEY },
    '1_CARPET':  { paybill: process.env.MPESA_CP_LK_PAYBILL || '4141576',  consumerKey: process.env.MPESA_CP_LK_CONSUMER_KEY, consumerSecret: process.env.MPESA_CP_LK_CONSUMER_SECRET, passkey: process.env.MPESA_CP_LK_PASSKEY }
  };
  return envConfigs[key] || null;
};

const getAccessToken = async (consumerKey, consumerSecret) => {
  const auth = Buffer.from(`${consumerKey}:${consumerSecret}`).toString('base64');
  const resp = await axios.get(
    `${BASE_URL}/oauth/v1/generate?grant_type=client_credentials`,
    { headers: { Authorization: `Basic ${auth}` } }
  );
  return resp.data.access_token;
};

const getTimestamp = () =>
  new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);

const getPassword = (paybill, passkey, ts) =>
  Buffer.from(`${paybill}${passkey}${ts}`).toString('base64');

const formatPhone = (phone) =>
  phone.replace(/^0/, '254').replace(/^\+/, '').replace(/\s+/g, '');

/**
 * Initiate STK Push (Lipa Na M-Pesa Online).
 */
const initiateSTKPush = async ({ branchId, serviceType, phone, amount, accountRef, description, branchRow = null }) => {
  const cfg = getBranchConfig(branchId, serviceType, branchRow);
  if (!cfg || !cfg.consumerKey)
    throw Object.assign(new Error('M-Pesa credentials not configured for this branch/type'), { status: 400 });

  const token = await getAccessToken(cfg.consumerKey, cfg.consumerSecret);
  const ts    = getTimestamp();
  const pw    = getPassword(cfg.paybill, cfg.passkey, ts);
  const fPhone = formatPhone(String(phone));
  const cbUrl  = `${process.env.MPESA_CALLBACK_BASE_URL}/api/payments/mpesa/callback/${serviceType.toLowerCase()}`;

  const resp = await axios.post(
    `${BASE_URL}/mpesa/stkpush/v1/processrequest`,
    {
      BusinessShortCode: cfg.paybill,
      Password:          pw,
      Timestamp:         ts,
      TransactionType:   'CustomerPayBillOnline',
      Amount:            Math.ceil(parseFloat(amount)),
      PartyA:            fPhone,
      PartyB:            cfg.paybill,
      PhoneNumber:       fPhone,
      CallBackURL:       cbUrl,
      AccountReference:  accountRef,
      TransactionDesc:   description || 'Lex Payment'
    },
    { headers: { Authorization: `Bearer ${token}` } }
  );

  logger.info('STK Push initiated', { accountRef, phone: fPhone, branchId, serviceType });
  return resp.data;
};

module.exports = { initiateSTKPush, getBranchConfig };
