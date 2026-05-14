'use strict';
const axios  = require('axios');
const logger = require('../config/logger');
const { SmsLog } = require('../models');

const formatPhone = (phone) => {
  const p = String(phone).replace(/\s+/g, '');
  if (p.startsWith('+')) return p;
  if (p.startsWith('254')) return `+${p}`;
  if (p.startsWith('0'))   return `+254${p.slice(1)}`;
  return `+254${p}`;
};

/**
 * Send SMS via Africa's Talking gateway.
 */
const sendSms = async ({ phone, message, referenceType, referenceId }) => {
  const fp = formatPhone(phone);
  let status = 'PENDING', providerResponse = null;

  try {
    const resp = await axios.post(
      'https://api.africastalking.com/version1/messaging',
      new URLSearchParams({
        username: process.env.AT_USERNAME,
        to:       fp,
        message,
        from:     process.env.AT_SENDER_ID || 'LEX'
      }),
      {
        headers: {
          apiKey:         process.env.AT_API_KEY,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept:         'application/json'
        }
      }
    );
    providerResponse = resp.data;
    status = 'SENT';
    logger.info('SMS sent', { phone: fp, referenceType, referenceId });
  } catch (err) {
    status = 'FAILED';
    providerResponse = { error: err.message };
    logger.error('SMS failed', { phone: fp, error: err.message });
  }

  await SmsLog.create({ phone: fp, message, status, provider_response: providerResponse, reference_type: referenceType, reference_id: referenceId });
  return status === 'SENT';
};

const sendPaymentConfirmation = ({ phone, amount, branch, referenceType, referenceId }) =>
  sendSms({
    phone, referenceType, referenceId,
    message: `LEX Carwash: Payment of KES ${Number(amount).toLocaleString()} received. Thank you for visiting ${branch}. We appreciate your business!`
  });

const sendReceiptSms = ({ phone, reg, services, total, balance, branch }) =>
  sendSms({
    phone,
    referenceType: 'RECEIPT',
    referenceId: null,
    message: `LEX Receipt – ${reg}\n${services}\nTotal: KES ${total}\nPaid: KES ${total - balance}\nBalance: KES ${balance}\n${branch}`
  });

const sendLoyaltyRewardSms = ({ phone, reg, washes }) =>
  sendSms({
    phone,
    referenceType: 'LOYALTY',
    referenceId: null,
    message: `🎉 Congratulations! ${reg} has earned a FREE WASH after ${washes} washes. Redeem on your next visit. – Lex Carwash`
  });

module.exports = { sendSms, sendPaymentConfirmation, sendReceiptSms, sendLoyaltyRewardSms };
