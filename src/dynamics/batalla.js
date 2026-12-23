const { checkIsCosmic } = require('../utils/agencyUtils');
const { reconstruirQueens } = require('../config/sessionStore');

const URBAN_HIELO_VIDEO = '/regalos/hielo_cristal_transparente.webm';
const COSMIC_HIELO_VIDEO = '/regalos/hielo_congelando_suave.webm';

const DEFAULT_HIELO_CONFIG = {
    activo: true,
    modo: 'split',
    escala: 100,
    opacidad: 95,
    offsetX: 0,
    offsetY: 0,
    mostrarBadge: false,
    bucle: true,
    videoUrl: URBAN_HIELO_VIDEO
};

function normalizeHieloConfig(input, current = DEFAULT_HIELO_CONFIG, isCosmic = false) {
    const agencyVideo = isCosmic ? COSMIC_HIELO_VIDEO : URBAN_HIELO_VIDEO;
    const base = { ...DEFAULT_HIELO_CONFIG, ...(current || {}), videoUrl: agencyVideo };
    const src = (input && typeof input === 'object') ? input : {};
    const clamp = (val, min, max, fallback) => {
        const n = Number(val);
        if (!Number.isFinite(n)) return fallback;
        return Math.max(min, Math.min(max, n));
    };
    let videoUrl = (typeof src.videoUrl === 'string' && src.videoUrl.trim()) ? src.videoUrl.trim() : base.videoUrl;
    if (
        videoUrl === '/regalos/hielo_congelando_suave.webm' ||
        videoUrl === '/regalos/hielo_congelando_suave.mov' ||
        videoUrl === '/regalos/hielo_animado_suave_transparente.webm' ||
        videoUrl === '/regalos/hielo_animado_suave_transparente.mov' ||
        videoUrl === URBAN_HIELO_VIDEO
    ) {
        videoUrl = agencyVideo;
    }
    return {
        activo: src.activo !== undefined ? Boolean(src.activo) : Boolean(base.activo),
        modo: (src.modo === 'avatar' || src.modo === 'split') ? src.modo : (base.modo === 'avatar' ? 'avatar' : 'split'),
        escala: clamp(src.escala, 20, 200, base.escala),
        opacidad: clamp(src.opacidad, 10, 100, base.opacidad),
        offsetX: clamp(src.offsetX, -500, 500, base.offsetX),
        offsetY: clamp(src.offsetY, -500, 500, base.offsetY),
        mostrarBadge: src.mostrarBadge !== undefined ? Boolean(src.mostrarBadge) : Boolean(base.mostrarBadge),
        bucle: src.bucle !== undefined ? Boolean(src.bucle) : Boolean(base.bucle),
        videoUrl
    };
}

function getSessionHieloConfig(s, req = null) {
    const isCosmic = checkIsCosmic(req, s);
    const agencyVideo = isCosmic ? COSMIC_HIELO_VIDEO : URBAN_HIELO_VIDEO;
    if (!s) return { ...DEFAULT_HIELO_CONFIG, videoUrl: agencyVideo };
    if (!s.hieloConfig) {
        let saved = null;
        try {
            const raw = s.db && s.db.getConfigVal ? s.db.getConfigVal('hielo_config') : null;
            if (raw) saved = JSON.parse(raw);
        } catch (e) {}
        s.hieloConfig = normalizeHieloConfig(saved, DEFAULT_HIELO_CONFIG, isCosmic);
    } else if (s.hieloConfig.videoUrl !== agencyVideo) {
        s.hieloConfig = normalizeHieloConfig(s.hieloConfig, DEFAULT_HIELO_CONFIG, isCosmic);
    }
    return s.hieloConfig;
}

function limpiarDinamicasEnConflictoConBatalla(s, io, user) {
    if (!s) return;
    if (s.podio && (s.podio.activo || s.podio.estado === 'activo')) {
        s.podio.activo = false;
        s.podio.estado = 'inactivo';
        if (s.intervaloPodio) {
            clearInterval(s.intervaloPodio);
            s.intervaloPodio = null;
        }
        if (io && user) io.to(user).emit('podioCancelado');
    }
    if (s.conociendo && (s.conociendo.activo || s.conociendo.estado === 'activo')) {
        s.conociendo.activo = false;
        s.conociendo.estado = 'inactivo';
        if (s.intervaloConociendo) {
            clearInterval(s.intervaloConociendo);
            s.intervaloConociendo = null;
        }
        if (io && user) io.to(user).emit('conociendoCancelado');
    }
    if (s.revivir && (s.revivir.activo || s.revivir.estado === 'activo')) {
        s.revivir.activo = false;
        s.revivir.estado = 'inactivo';
        if (s.introTimeoutRevivir) {
            clearTimeout(s.introTimeoutRevivir);
            s.introTimeoutRevivir = null;
        }
        if (s.intervaloRevivir) {
            clearInterval(s.intervaloRevivir);
            s.intervaloRevivir = null;
        }
        if (io && user) io.to(user).emit('revivirCancelado');
    }
    if (s.timerBaile && s.timerBaile.activo) {
        s.timerBaile.activo = false;
        s.timerBaile.estado = 'inactivo';
        if (s.intervaloTimerBaile) {
            clearInterval(s.intervaloTimerBaile);
            s.intervaloTimerBaile = null;
        }
        if (io && user) io.to(user).emit('timerCancelado');
    }
    if (s.dinamicaActiva) {
        if (s.timerDinamica) {
            clearInterval(s.timerDinamica);
            s.timerDinamica = null;
        }
        s.dinamicaActiva = null;
        if (io && user) io.to(user).emit('dinamicaCancelada');
    }
}

function setupBatallaDynamics(app, io, requireSession) {
    app.all('/batalla/start', requireSession, async (req, res) => {
        const s = req.userSession;
        const user = req.username;
        limpiarDinamicasEnConflictoConBatalla(s, io, user);
        const isCosmic = checkIsCosmic(req, s);
        s.tiempoBatalla = (parseInt(req.query.m) || 3) * 60;
        const tipoSolicitado = req.query.tipo || req.query.modo;
        s.esBatallaVS = tipoSolicitado
            ? (tipoSolicitado === 'vs')
            : (s.vistaActiva === '/batalla-vs');
        s.esBatallaFutbol = tipoSolicitado
            ? (tipoSolicitado === 'futbol')
            : (typeof s.vistaActiva === 'string' && s.vistaActiva.includes('batalla-futbol'));

        const rawP = req.query.p || (req.body && req.body.p) || '';
        const allQueens = (s.db && typeof s.db.getAllQueensFull === 'function') ? s.db.getAllQueensFull() : [];
        let participantesSolicitados = [];
        if (rawP) {
            const rawList = (Array.isArray(rawP) ? rawP : String(rawP).split(','))
                .map(x => String(x || '').trim())
                .filter(Boolean);
            const seen = new Set();
            rawList.forEach(item => {
                const match = allQueens.find(q => String(q.name || '').trim().toLowerCase() === item.toLowerCase());
                const canonical = match ? match.name : item;
                const key = canonical.toLowerCase();
                if (!seen.has(key)) {
                    seen.add(key);
                    participantesSolicitados.push(canonical);
                }
            });
        }

        // Solo para Cosmic: en Modo Batalla (Normal / Activadores), sincronizar las bailarinas elegidas como activas en BD y Ranking
        const debeSincronizarActivas = isCosmic && !s.esBatallaVS && !s.esBatallaFutbol && participantesSolicitados.length > 0 && (
            tipoSolicitado === 'normal' ||
            req.query.syncRanking === '1' ||
            req.query.syncRanking === 'true'
        );

        if (debeSincronizarActivas && s.db && typeof s.db.setQueensActivas === 'function') {
            await s.db.setQueensActivas(participantesSolicitados);
            reconstruirQueens(s);
            io.to(user).emit('queensActualizadas', {
                queens: s.QUEENS,
                equipos: s.equipos,
                apodos: s.db.getApodosMap()
            });
            if (typeof s.db.getRankingsPayload === 'function') {
                io.to(user).emit('rankingActualizado', s.db.getRankingsPayload());
            }
        }

        s.participantesActuales = participantesSolicitados.length > 0 ? participantesSolicitados : [...s.QUEENS];
        s.puntosBatalla = {};
        s.participantesActuales.forEach(p => {
            s.puntosBatalla[p] = 0;
            if (s.rachasPerdidas[p] === undefined) s.rachasPerdidas[p] = 0;
            if (s.amarillasAcumuladas[p] === undefined) s.amarillasAcumuladas[p] = 0;
        });
        s.estadoBatalla = 'activa';
        
        if (s.esBatallaVS) {
            if (isCosmic) {
                // Cosmic: 2X exclusivamente en los últimos 30 segundos
                s.batalla2X = (s.tiempoBatalla <= 30);
                s.batalla2XTiempo = s.batalla2X ? s.tiempoBatalla : 0;
            } else {
                // Urban (original): 2X los primeros 45 segundos
                s.batalla2X = true;
                s.batalla2XTiempo = Math.min(45, s.tiempoBatalla);
            }
        } else {
            s.batalla2X = false;
            s.batalla2XTiempo = 0;
        }

        clearInterval(s.timerBatalla);
        let subTickBatalla = 0;
        let tiempoExtraSnipe = 5;
        const victorias = s.db.getVictorias();
        
        io.to(user).emit('batallaInicio', { 
            tiempo: s.tiempoBatalla, 
            puntos: s.puntosBatalla, 
            victorias, 
            equipos: s.equipos, 
            participantes: s.participantesActuales,
            batalla2X: s.batalla2X,
            batalla2XTiempo: s.batalla2XTiempo,
            hieloConfig: getSessionHieloConfig(s)
        });
        
        s.timerBatalla = setInterval(() => {
            if (s.tiempoBatalla > 3) {
                s.tiempoBatalla--;
                io.to(user).emit('batallaTick', s.tiempoBatalla);
            } else if (s.tiempoBatalla > 0) {
                subTickBatalla++;
                if (subTickBatalla >= 2) {
                    s.tiempoBatalla--;
                    subTickBatalla = 0;
                }
                io.to(user).emit('batallaTick', s.tiempoBatalla);
            } else {
                io.to(user).emit('batallaTick', 0);
                tiempoExtraSnipe--;
                if (tiempoExtraSnipe <= 0) {
                    clearInterval(s.timerBatalla);
                    s.estadoBatalla = 'finalizada';
                    s.esBatallaVS = false;
                    s.esBatallaFutbol = false;
                    s.batalla2X = false;
                    s.batalla2XTiempo = 0;
                    let maxPts = 0;
                    s.participantesActuales.forEach(p => { if (s.puntosBatalla[p] > maxPts) maxPts = s.puntosBatalla[p]; });
                    let ganadoras = s.participantesActuales.filter(c => s.puntosBatalla[c] === maxPts);
                    let ganadora = (ganadoras.length === 1 && maxPts > 0) ? ganadoras[0] : (maxPts === 0 ? 'SIN PUNTOS' : 'EMPATE');
                    
                    if (ganadora !== 'EMPATE' && ganadora !== 'SIN PUNTOS') {
                        s.db.sumarVictoria(ganadora);
                        s.participantesActuales.forEach(p => {
                            if (p !== ganadora) {
                                s.db.sumarDerrota(p);
                            }
                        });
                    } else {
                        s.participantesActuales.forEach(p => {
                            s.db.sumarEmpate(p);
                        });
                    }
                    
                    const victoriasActuales = s.db.getVictorias();
                    let reporteTarjetas = [];
                    s.participantesActuales.forEach(chica => {
                        if (ganadoras.includes(chica) && maxPts > 0) {
                            s.rachasPerdidas[chica] = 0;
                        } else {
                            s.rachasPerdidas[chica]++;
                            if (s.rachasPerdidas[chica] >= s.configFutbol.limiteAmarilla) {
                                s.amarillasAcumuladas[chica]++;
                                if (s.amarillasAcumuladas[chica] >= 2) {
                                    reporteTarjetas.push({ chica, equipo: s.equipos[chica]?.nombre || 'BAILARINA', tipo: 'ROJA' });
                                    s.amarillasAcumuladas[chica] = 0;
                                } else {
                                    reporteTarjetas.push({ chica, equipo: s.equipos[chica]?.nombre || 'BAILARINA', tipo: 'AMARILLA' });
                                }
                                s.rachasPerdidas[chica] = 0;
                            }
                        }
                    });
                    
                    const payloadFin = { ganadora, victorias: victoriasActuales, reporteTarjetas, participantes: s.participantesActuales };
                    io.to(user).emit('batallaFin', payloadFin);
                    setTimeout(() => io.to(user).emit('batallaFin', payloadFin), 300);
                    setTimeout(() => io.to(user).emit('batallaFin', payloadFin), 600);
                }
            }

            // ── Lógica 2X según Agencia (exclusiva para Batalla VS) ──
            if (s.esBatallaVS) {
                if (isCosmic) {
                    // Cosmic: 2X activo exclusivamente en los últimos 30 segundos
                    if (s.tiempoBatalla <= 30 && s.tiempoBatalla > 0) {
                        s.batalla2X = true;
                        s.batalla2XTiempo = s.tiempoBatalla;
                        io.to(user).emit('batalla2XTick', { tiempo2X: s.batalla2XTiempo, activo: true });
                    } else if (s.batalla2X) {
                        s.batalla2X = false;
                        s.batalla2XTiempo = 0;
                        io.to(user).emit('batalla2XFin');
                        io.to(user).emit('batalla2XTick', { tiempo2X: 0, activo: false });
                    }
                } else {
                    // Urban (original): 2X los primeros 45 segundos
                    if (s.batalla2XTiempo > 0) {
                        s.batalla2XTiempo--;
                        if (s.batalla2XTiempo === 0) {
                            s.batalla2X = false;
                            io.to(user).emit('batalla2XFin');
                        }
                        io.to(user).emit('batalla2XTick', { tiempo2X: s.batalla2XTiempo, activo: s.batalla2X });
                    }
                }
            } else {
                s.batalla2X = false;
                s.batalla2XTiempo = 0;
            }
        }, 1000);
        res.send("OK");
    });

    app.all('/batalla/stop', requireSession, (req, res) => {
        const s = req.userSession;
        clearInterval(s.timerBatalla);
        s.estadoBatalla = 'inactiva';
        s.esBatallaVS = false;
        s.esBatallaFutbol = false;
        s.batalla2X = false;
        s.batalla2XTiempo = 0;
        io.to(req.username).emit('batallaCancelada');
        setTimeout(() => io.to(req.username).emit('batallaCancelada'), 300);
        setTimeout(() => io.to(req.username).emit('batallaCancelada'), 600);
        res.send("OK");
    });

    app.all('/batalla/reset-wins', requireSession, async (req, res) => {
        await req.userSession.db.resetVictorias();
        io.to(req.username).emit('victoriasActualizadas', {});
        res.send("OK");
    });

    // ── Configuración y Prueba del Efecto Hielo (Confronto Gelado) ──
    app.get('/api/batalla/hielo-config', requireSession, (req, res) => {
        res.json(getSessionHieloConfig(req.userSession, req));
    });

    app.post('/api/batalla/hielo-config', requireSession, async (req, res) => {
        const s = req.userSession;
        const isCosmic = checkIsCosmic(req, s);
        const current = getSessionHieloConfig(s, req);
        const updated = normalizeHieloConfig(req.body || {}, current, isCosmic);
        s.hieloConfig = updated;
        if (s.db && typeof s.db.setConfigVal === 'function') {
            try {
                await s.db.setConfigVal('hielo_config', JSON.stringify(updated));
            } catch (e) {
                console.error('Error guardando hielo_config:', e.message);
            }
        }
        io.to(req.username).emit('configHieloActualizada', updated);
        res.json({ status: 'OK', config: updated });
    });

    app.post('/api/batalla/hielo-test', requireSession, (req, res) => {
        const s = req.userSession;
        const body = req.body || {};
        const lado = ['left', 'right', 'both', 'off'].includes(body.lado) ? body.lado : 'off';
        io.to(req.username).emit('testHieloOverlay', {
            lado,
            config: getSessionHieloConfig(s, req)
        });
        res.json({ status: 'OK', lado });
    });
}

setupBatallaDynamics.normalizeHieloConfig = normalizeHieloConfig;
setupBatallaDynamics.getSessionHieloConfig = getSessionHieloConfig;

module.exports = setupBatallaDynamics;
