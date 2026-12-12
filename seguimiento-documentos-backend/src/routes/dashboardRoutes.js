const express = require('express');
const router = express.Router();
const controller = require('../controllers/dashboardController');
const { authenticateToken } = require('../middleware/auth');

/**
 * @swagger
 * tags:
 *   name: Dashboard
 *   description: Resumen de asignaciones, respuestas y llamadas según el perfil del usuario
 */

/**
 * @swagger
 * /api/dashboard/resumen:
 *   get:
 *     summary: Indicadores y atención requerida del usuario
 *     description: Admin, jefe y secretaria ven todo; el resto solo lo asignado a sí mismo o sus llamadas.
 *     tags: [Dashboard]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Resumen del dashboard
 */
router.get('/resumen', authenticateToken, controller.resumen);

/**
 * @swagger
 * /api/dashboard/monitor-llamadas:
 *   get:
 *     summary: Llamadas sin respuesta ordenadas por fecha límite
 *     tags: [Dashboard]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Resumen y lista de llamadas sin respuesta
 */
router.get('/monitor-llamadas', authenticateToken, controller.monitorLlamadas);
// Audio (Piper, local) de un aviso de nueva llamada. Mismos permisos que el monitor.
router.get('/monitor-llamadas/voz/:codigo', authenticateToken, require('../controllers/vozController').audioNuevaLlamada);
// Campana: avisos temporales para el monitor (en memoria, expiran solos).
// Alerta de plazo con voz (vencida, vence hoy, próxima).
router.get('/monitor-llamadas/alerta/:id/voz', authenticateToken, require('../controllers/vozController').audioAlertaPlazo);
router.get('/monitor-llamadas/avisos', authenticateToken, require('../controllers/vozController').avisosCampana);
// Recordatorio de campana (voz con la palabra "Recordatorio").
router.get('/monitor-llamadas/recordatorio/:id/voz', authenticateToken, require('../controllers/vozController').audioRecordatorio);

module.exports = router;
