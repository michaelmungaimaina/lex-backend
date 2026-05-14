'use strict';
const router = require('express').Router();
const ctrl   = require('../controllers/stockController');
const { authorize, authorizeMinRole } = require('../middleware/auth');

// Consumables
router.get ('/consumables',                   ctrl.listConsumables);
router.post('/consumables',                   authorizeMinRole('SUPERVISOR'), ctrl.createConsumable);
router.get ('/consumables/:id',               ctrl.getConsumable);
router.post('/consumables/:id/usage',         ctrl.recordUsage);
router.post('/consumables/:id/restock',       authorizeMinRole('SUPERVISOR'), ctrl.restockConsumable);
router.get ('/consumables/:id/logs',          ctrl.usageLogs);

// Equipment
router.get ('/equipment',                     ctrl.listEquipment);
router.post('/equipment',                     authorizeMinRole('SUPERVISOR'), ctrl.createEquipment);
router.post('/equipment/:id/status',          authorizeMinRole('SUPERVISOR'), ctrl.updateEquipmentStatus);
router.post('/equipment/:id/assign',          authorizeMinRole('SUPERVISOR'), ctrl.assignEquipment);
router.post('/equipment/:id/return',          authorizeMinRole('SUPERVISOR'), ctrl.returnEquipment);

// Assignments
router.get ('/assignments',                   ctrl.listAssignments);
router.get ('/assignments/attendant/:attendant_id', ctrl.attendantAssignments);

// Petty Cash
router.get ('/petty-cash',                    ctrl.listPettyCash);
router.post('/petty-cash',                    authorizeMinRole('SUPERVISOR'), ctrl.createPettyCash);
router.delete('/petty-cash/:id',              authorize('DIRECTOR','OPS_MANAGER'), ctrl.deletePettyCash);

module.exports = router;
