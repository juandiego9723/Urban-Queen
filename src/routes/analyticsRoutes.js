const controlMensualService = require('../services/controlMensualService');

function isSessionSuperAdmin(req) {
    const sess = req && req.session;
    if (!sess) return false;
    const u = String(sess.user || '').trim().toLowerCase();
    const role = String(sess.role || '').trim().toLowerCase();
    return u === 'admin' || u === 'master' || role === 'superadmin';
}

function isSessionAdmin(req) {
    const sess = req && req.session;
    if (!sess) return false;
    const role = String(sess.role || '').trim().toLowerCase();
    return isSessionSuperAdmin(req) || role === 'admin';
}

function requireAdmin(req, res, next) {
    if (!isSessionAdmin(req)) {
        return res.status(403).json({ error: 'Acceso restringido: solo administradores pueden ver analíticas avanzadas.' });
    }
    if (!isSessionSuperAdmin(req)) {
        const myAgency = String((req.session && req.session.agencySlug) || '').trim().toLowerCase();
        const targetAgency = String((req.userSession && req.userSession.agencySlug) || '').trim().toLowerCase();
        if (myAgency && targetAgency && myAgency !== targetAgency) {
            return res.status(403).json({ error: 'Solo puedes consultar cuentas de tu propia agencia.' });
        }
    }
    next();
}

function ensureOwnAccountOrAdmin(req, res, next) {
    if (isSessionAdmin(req)) {
        if (!isSessionSuperAdmin(req)) {
            const myAgency = String((req.session && req.session.agencySlug) || '').trim().toLowerCase();
            const targetAgency = String((req.userSession && req.userSession.agencySlug) || '').trim().toLowerCase();
            if (myAgency && targetAgency && myAgency !== targetAgency) {
                return res.status(403).json({ error: 'Solo puedes consultar cuentas de tu propia agencia.' });
            }
        }
        return next();
    }
    const sessUser = req.session && req.session.user ? String(req.session.user).trim().toLowerCase() : null;
    const targetUser = req.username ? String(req.username).trim().toLowerCase() : null;
    if (sessUser && targetUser && sessUser !== targetUser) {
        return res.status(403).json({ error: 'Solo puedes consultar tus propias analíticas.' });
    }
    next();
}

const BASIC_ALLOWED_PERIODS = new Set(['diario', 'semanal', 'mensual', 'rango']);

function resolveBasicPeriod(rawPeriodo) {
    const p = String(rawPeriodo || '').trim().toLowerCase();
    return BASIC_ALLOWED_PERIODS.has(p) ? p : 'mensual';
}

function sanitizeDateParam(val) {
    if (!val) return null;
    const s = String(val).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function setupAnalyticsRoutes(app, requireSession) {
    // ── Analíticas Básicas (Disponibles para Streamers sobre su propia cuenta y para Admin) ──
    app.get('/api/analytics/resumen', requireSession, ensureOwnAccountOrAdmin, async (req, res) => {
        try {
            const admin = isSessionAdmin(req);
            const periodo = admin ? (req.query.periodo || 'historico') : resolveBasicPeriod(req.query.periodo);
            const fechaInicio = admin ? (req.query.fechaInicio || req.query.desde || null) : sanitizeDateParam(req.query.fechaInicio || req.query.desde);
            const fechaFin = admin ? (req.query.fechaFin || req.query.hasta || null) : sanitizeDateParam(req.query.fechaFin || req.query.hasta);
            const data = await req.userSession.db.getResumenAnalytics(periodo, fechaInicio, fechaFin);
            res.json(data);
        } catch (e) {
            res.status(500).send(e.message);
        }
    });

    app.get('/api/analytics/top-gifters', requireSession, ensureOwnAccountOrAdmin, async (req, res) => {
        try {
            const admin = isSessionAdmin(req);
            const limite = parseInt(req.query.limite) || 5;
            const periodo = admin ? (req.query.periodo || 'historico') : resolveBasicPeriod(req.query.periodo);
            const fechaInicio = admin ? (req.query.fechaInicio || req.query.desde || null) : sanitizeDateParam(req.query.fechaInicio || req.query.desde);
            const fechaFin = admin ? (req.query.fechaFin || req.query.hasta || null) : sanitizeDateParam(req.query.fechaFin || req.query.hasta);
            const data = await req.userSession.db.getTopGifters(limite, periodo, fechaInicio, fechaFin);
            res.json(data);
        } catch (e) {
            res.status(500).send(e.message);
        }
    });

    app.get('/api/analytics/grafica', requireSession, ensureOwnAccountOrAdmin, async (req, res) => {
        try {
            const admin = isSessionAdmin(req);
            const periodo = admin ? (req.query.periodo || 'historico') : resolveBasicPeriod(req.query.periodo);
            const fechaInicio = admin ? (req.query.fechaInicio || req.query.desde || null) : sanitizeDateParam(req.query.fechaInicio || req.query.desde);
            const fechaFin = admin ? (req.query.fechaFin || req.query.hasta || null) : sanitizeDateParam(req.query.fechaFin || req.query.hasta);
            const data = await req.userSession.db.getRegalosPorDia(periodo, fechaInicio, fechaFin);
            res.json(data);
        } catch (e) {
            res.status(500).send(e.message);
        }
    });

    app.get('/api/analytics/grafica-mensual', requireSession, ensureOwnAccountOrAdmin, async (req, res) => {
        try {
            const data = await req.userSession.db.getRegalosPorMes();
            res.json(data);
        } catch (e) {
            res.status(500).send(e.message);
        }
    });

    app.get('/api/analytics/meses', requireSession, ensureOwnAccountOrAdmin, async (req, res) => {
        try {
            const filas = await req.userSession.db.getMesesConHistorial();
            const meses = (filas || []).map(f => typeof f === 'string' ? f : (f && f.mes)).filter(Boolean);
            res.json(meses);
        } catch (e) {
            res.status(500).send(e.message);
        }
    });

    // ── Analíticas Profundas (Exclusivo Administradores) ──
    app.get('/api/analytics/historial', requireSession, requireAdmin, async (req, res) => {
        try {
            const limite = parseInt(req.query.limite) || 50;
            const periodo = req.query.periodo || 'historico';
            const fechaInicio = req.query.fechaInicio || req.query.desde || null;
            const fechaFin = req.query.fechaFin || req.query.hasta || null;
            const data = await req.userSession.db.getHistorialRegalos(limite, periodo, fechaInicio, fechaFin);
            res.json(data);
        } catch (e) {
            res.status(500).send(e.message);
        }
    });

    app.get('/api/analytics/queens-periodo', requireSession, requireAdmin, async (req, res) => {
        try {
            const periodo = req.query.periodo || 'historico';
            const fechaInicio = req.query.fechaInicio || req.query.desde || null;
            const fechaFin = req.query.fechaFin || req.query.hasta || null;
            const data = await req.userSession.db.getQueensAnalyticsPorPeriodo(periodo, fechaInicio, fechaFin);
            res.json(data);
        } catch (e) {
            res.status(500).send(e.message);
        }
    });

    app.get('/api/analytics/bailarina', requireSession, requireAdmin, async (req, res) => {
        try {
            const name = req.query.name || '';
            const periodo = req.query.periodo || 'historico';
            const fechaInicio = req.query.fechaInicio || req.query.desde || null;
            const fechaFin = req.query.fechaFin || req.query.hasta || null;
            const db = req.userSession.db;
            const stats = await db.getDatosBailarina(name, periodo, fechaInicio, fechaFin);
            const topDonadores = await db.getTopDonadoresBailarina(name, 5, periodo, fechaInicio, fechaFin);
            const distribucionRegalos = await db.getDistribucionRegalosBailarina(name, periodo, fechaInicio, fechaFin);
            const evolucion = await db.getEvolucionBailarina(name, periodo, fechaInicio, fechaFin);
            res.json({ stats, topDonadores, distribucionRegalos, evolucion });
        } catch (e) {
            res.status(500).send(e.message);
        }
    });

    app.get('/api/analytics/horas-pico', requireSession, requireAdmin, async (req, res) => {
        try {
            const periodo = req.query.periodo || 'historico';
            const fechaInicio = req.query.fechaInicio || req.query.desde || null;
            const fechaFin = req.query.fechaFin || req.query.hasta || null;
            const data = await req.userSession.db.getDonacionesPorHora(periodo, fechaInicio, fechaFin);
            res.json(data);
        } catch (e) {
            res.status(500).send(e.message);
        }
    });

    // ── Control Mensual, Conciliación Manual y Bonificaciones (Exclusivo Administradores) ──
    app.get('/api/analytics/control-mensual', requireSession, requireAdmin, async (req, res) => {
        try {
            const mes = req.query.mes || null;
            const data = await controlMensualService.getControlMensual(req.userSession.db, mes);
            res.json(data);
        } catch (e) {
            res.status(400).json({ error: e.message || 'Error cargando control mensual' });
        }
    });

    app.post('/api/analytics/control-mensual/dia', requireSession, requireAdmin, async (req, res) => {
        try {
            const updatedBy = (req.session && req.session.user) || 'admin';
            const items = Array.isArray(req.body && req.body.dias) ? req.body.dias : req.body;
            const saved = await controlMensualService.guardarDiasConciliacion(req.userSession.db, items, updatedBy);
            const mes = (req.body && req.body.mes) || (Array.isArray(items) && items[0] && items[0].fecha ? items[0].fecha.slice(0, 7) : (req.body && req.body.fecha ? req.body.fecha.slice(0, 7) : null));
            const libro = await controlMensualService.getControlMensual(req.userSession.db, mes);
            res.json({ ok: true, saved, libro });
        } catch (e) {
            res.status(400).json({ error: e.message || 'Error guardando conciliación diaria' });
        }
    });

    app.post('/api/analytics/control-mensual/ajuste-queen', requireSession, requireAdmin, async (req, res) => {
        try {
            const updatedBy = (req.session && req.session.user) || 'admin';
            const { fecha, queenName, ajuste, motivo } = req.body || {};
            const saved = await controlMensualService.guardarAjusteQueen(
                req.userSession.db,
                { fecha, queenName, ajuste, motivo },
                updatedBy
            );
            const mes = fecha ? String(fecha).slice(0, 7) : null;
            const libro = await controlMensualService.getControlMensual(req.userSession.db, mes);
            res.json({ ok: true, saved, libro });
        } catch (e) {
            res.status(400).json({ error: e.message || 'Error guardando ajuste manual' });
        }
    });

    app.post('/api/analytics/control-mensual/config', requireSession, requireAdmin, async (req, res) => {
        try {
            const updatedBy = (req.session && req.session.user) || 'admin';
            const { mes, config } = req.body || {};
            await controlMensualService.guardarConfigMensual(req.userSession.db, mes, config, updatedBy);
            const libro = await controlMensualService.getControlMensual(req.userSession.db, mes);
            res.json({ ok: true, libro });
        } catch (e) {
            res.status(400).json({ error: e.message || 'Error guardando configuración mensual' });
        }
    });

    app.get('/api/analytics/control-mensual/detalle-dia', requireSession, requireAdmin, async (req, res) => {
        try {
            const fecha = req.query.fecha;
            const data = await controlMensualService.getDetalleDia(req.userSession.db, fecha);
            res.json(data);
        } catch (e) {
            res.status(400).json({ error: e.message || 'Error obteniendo detalle del día' });
        }
    });

    app.get('/api/analytics/control-mensual/export-csv', requireSession, requireAdmin, async (req, res) => {
        try {
            const mes = req.query.mes || null;
            const libro = await controlMensualService.getControlMensual(req.userSession.db, mes);
            const csv = controlMensualService.generarCsvMensual(libro, req.username || '');
            const safeStreamer = String(req.username || 'cuenta').replace(/[^a-zA-Z0-9_-]/g, '_');
            const filename = `control_mensual_${safeStreamer}_${libro.mesKey}.csv`;
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
            res.send(csv);
        } catch (e) {
            res.status(400).send(e.message || 'Error generando archivo CSV');
        }
    });
}

setupAnalyticsRoutes.isSessionAdmin = isSessionAdmin;
setupAnalyticsRoutes.requireAdmin = requireAdmin;
setupAnalyticsRoutes.ensureOwnAccountOrAdmin = ensureOwnAccountOrAdmin;

module.exports = setupAnalyticsRoutes;
