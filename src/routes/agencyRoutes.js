const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const MasterDB = require('../../masterDb');
const { getUserSession, activeSessions } = require('../config/sessionStore');

function isSuperAdmin(session) {
    if (!session) return false;
    const u = String(session.user || '').trim().toLowerCase();
    const role = String(session.role || '').trim().toLowerCase();
    return u === 'admin' || u === 'master' || role === 'superadmin';
}

function isAnyAdmin(session) {
    if (!session) return false;
    const role = String(session.role || '').trim().toLowerCase();
    return isSuperAdmin(session) || role === 'admin';
}

function setupAgencyRoutes(app, requireSession) {
    app.get('/api/agency/config', async (req, res) => {
        const agencySlug = req.query.agency || (req.agency ? req.agency.slug : null) || 'urbanqueens';
        const agency = await MasterDB.getAgencyBySlug(agencySlug);
        if (!agency) {
            return res.status(404).json({ error: 'Agencia no encontrada' });
        }
        res.json(agency);
    });

    app.get('/api/agency/list', async (req, res) => {
        const agencies = await MasterDB.getAllAgencies();
        res.json(agencies);
    });

    app.get('/api/agency/streamers', async (req, res) => {
        try {
            const agencySlug = req.query.agency || (req.agency ? req.agency.slug : null) || 'urbanqueens';
            const agency = await MasterDB.getAgencyBySlug(agencySlug);
            if (!agency) {
                return res.status(404).json({ error: 'Agencia no encontrada' });
            }
            const users = await MasterDB.getUsersByAgency(agency.id);
            const streamers = (users || []).filter(u =>
                u.username !== 'admin' &&
                u.username !== 'master' &&
                u.role !== 'superadmin' &&
                u.role !== 'admin'
            );
            res.json(streamers);
        } catch (e) {
            console.error('Error en /api/agency/streamers:', e.message);
            res.status(500).json({ error: 'Error obteniendo streamers' });
        }
    });

    app.get('/api/agency/overview', requireSession, async (req, res) => {
        if (!isAnyAdmin(req.session)) {
            return res.status(403).json({ error: 'No autorizado' });
        }
        try {
            const superAdm = isSuperAdmin(req.session);
            const agencySlug = superAdm
                ? (req.query.agency || (req.agency ? req.agency.slug : null))
                : (req.session.agencySlug || (req.agency ? req.agency.slug : null));
            let allUsers = [];
            if (agencySlug) {
                const agencyObj = await MasterDB.getAgencyBySlug(agencySlug);
                allUsers = agencyObj ? await MasterDB.getUsersByAgency(agencyObj.id) : [];
            } else if (superAdm) {
                allUsers = await MasterDB.getAllUsers();
            }
            allUsers = (allUsers || []).filter(u => u.role !== 'admin' && u.role !== 'superadmin' && u.username !== 'admin' && u.username !== 'master');
            let totalHoyAgencia = 0;
            let totalMesAgencia = 0;
            let totalHistoricoAgencia = 0;
            
            const dancers = [];
            for (const u of (allUsers || [])) {
                const session = getUserSession(u.username);
                let diamantesHoy = 0, diamantesMes = 0, diamantesHistorico = 0;
                try {
                    const resumen = await session.db.getResumenAnalytics();
                    diamantesHoy = resumen.totalHoy || 0;
                    diamantesMes = resumen.totalMes || 0;
                    diamantesHistorico = resumen.totalHistorico || 0;
                } catch (e) {}
                
                totalHoyAgencia += diamantesHoy;
                totalMesAgencia += diamantesMes;
                totalHistoricoAgencia += diamantesHistorico;
                
                dancers.push({
                    username: u.username,
                    name: u.name || u.username,
                    tiktokEstado: session ? (session.tiktokEstado || 'desconectado') : 'desconectado',
                    tiktokUsuario: session ? (session.tiktokUsuario || '') : '',
                    vistaActiva: session ? (session.vistaActiva || '/batalla') : '/batalla',
                    diamantesHoy,
                    diamantesMes,
                    diamantesHistorico
                });
            }
            
            res.json({
                kpis: {
                    totalHoy: totalHoyAgencia,
                    totalMes: totalMesAgencia,
                    totalHistorico: totalHistoricoAgencia
                },
                dancers
            });
        } catch (e) {
            console.error('Error en agency/overview:', e);
            res.status(500).json({ error: 'Error interno' });
        }
    });

    app.get('/api/agency/login-as', async (req, res) => {
        if (!req.session || !req.session.user) return res.redirect('/login');
        if (!isAnyAdmin(req.session)) {
            return res.status(403).send('No autorizado');
        }
        const targetUser = req.query.user;
        if (!targetUser) return res.status(400).send('Falta parámetro user');
        const userExists = await MasterDB.obtenerUsuario(targetUser);
        if (!userExists) return res.status(404).send('Usuario no encontrado');

        let targetAgencySlug = 'urbanqueens';
        if (userExists.agency_id) {
            const ag = await MasterDB.getAgencyById(userExists.agency_id);
            if (ag && ag.slug) targetAgencySlug = ag.slug;
        }
        if (!isSuperAdmin(req.session) && targetAgencySlug.toLowerCase() !== String(req.session.agencySlug || '').toLowerCase()) {
            return res.status(403).send('Solo puedes acceder a usuarios de tu propia agencia');
        }

        res.setSession(targetUser, { name: userExists.name || targetUser, agencySlug: targetAgencySlug, role: userExists.role });
        res.redirect(targetAgencySlug === 'cosmic' ? '/cosmic/control' : '/control');
    });

    app.get('/login-as', requireSession, async (req, res) => {
        if (!isAnyAdmin(req.session)) {
            return res.status(403).send('No autorizado');
        }
        
        const targetUser = req.query.user;
        if (!targetUser) return res.status(400).send('Falta usuario');
        
        const user = await MasterDB.obtenerUsuario(targetUser);
        if (!user) return res.status(404).send('Usuario no encontrado');

        let targetAgencySlug = 'urbanqueens';
        if (user.agency_id) {
            const ag = await MasterDB.getAgencyById(user.agency_id);
            if (ag && ag.slug) targetAgencySlug = ag.slug;
        }
        if (!isSuperAdmin(req.session) && targetAgencySlug.toLowerCase() !== String(req.session.agencySlug || '').toLowerCase()) {
            return res.status(403).send('Solo puedes acceder a usuarios de tu propia agencia');
        }
        
        res.setSession(targetUser, { name: user.name || targetUser, agencySlug: targetAgencySlug, role: user.role });
        res.redirect(targetAgencySlug === 'cosmic' ? '/cosmic/control' : '/control');
    });

    app.all('/api/agency/eliminar-usuario', async (req, res) => {
        if (!req.session || !req.session.user) return res.status(401).send('No autenticado');
        if (!isAnyAdmin(req.session)) {
            return res.status(403).send('No autorizado');
        }
        const targetUser = (req.query.user || (req.body && req.body.user) || '').trim();
        if (!targetUser) return res.status(400).send('Falta parámetro user');
        if (targetUser.toLowerCase() === 'admin' || targetUser.toLowerCase() === 'master' || targetUser.toLowerCase() === String(req.session.user).toLowerCase()) {
            return res.status(400).send('No se puede eliminar la cuenta principal de administrador ni tu usuario activo');
        }
        try {
            const userObj = await MasterDB.obtenerUsuario(targetUser);
            if (!userObj) return res.status(404).send('Usuario no encontrado');
            if (!isSuperAdmin(req.session)) {
                const ag = userObj.agency_id ? await MasterDB.getAgencyById(userObj.agency_id) : null;
                if (!ag || ag.slug.toLowerCase() !== String(req.session.agencySlug || '').toLowerCase() || userObj.role === 'admin' || userObj.role === 'superadmin') {
                    return res.status(403).send('Solo puedes eliminar streamers de tu propia agencia');
                }
            }

            const session = activeSessions[targetUser];
            if (session) {
                clearInterval(session.batchInterval);
                if (session.tiktokConnection) {
                    try { session.tiktokConnection.disconnect(); } catch (e) {}
                }
                if (session.db) {
                    session.db.close();
                }
                delete activeSessions[targetUser];
            }
            await MasterDB.eliminarUsuario(targetUser);

            const rootDir = path.join(__dirname, '..', '..');
            const userDbPath = path.join(rootDir, `database_${targetUser}.db`);
            if (fs.existsSync(userDbPath)) {
                try { fs.unlinkSync(userDbPath); } catch (e) { console.error('Error eliminando db:', e.message); }
            }

            res.json({ status: 'OK', message: `Usuario ${targetUser} eliminado correctamente` });
        } catch (e) {
            res.status(500).send(e.message || 'Error eliminando usuario');
        }
    });
}

module.exports = setupAgencyRoutes;
