const path = require('path');
const crypto = require('crypto');
const { DBInstance } = require('../../db');

const sessions = {}; // token -> { user, name } (respaldo en memoria para compatibilidad)
const revokedTokens = new Set(); // tokens cerrados explícitamente vía /logout en esta instancia
const activeSessions = {}; // username (normalizado lowercase) -> session
const sessionInitPromises = {}; // username (normalizado lowercase) -> Promise
let _procesarPuntosFn = null;

// Identificador único de esta instancia/contenedor (para coordinación distribuida en Cloud Run)
const DEFAULT_GOAL_CONFIG = { title: '¡NUEVA QUEEN!', target: 10000, current: 0 };

function normalizeGoalConfig(raw, fallback = DEFAULT_GOAL_CONFIG) {
    const base = fallback || DEFAULT_GOAL_CONFIG;
    const src = (raw && typeof raw === 'object') ? raw : {};

    const title = (typeof src.title === 'string' && src.title.trim())
        ? src.title.trim()
        : ((typeof base.title === 'string' && base.title.trim()) ? base.title.trim() : DEFAULT_GOAL_CONFIG.title);

    const parsedTarget = parseInt(src.target, 10);
    const fallbackTarget = Math.max(1, parseInt(base.target, 10) || DEFAULT_GOAL_CONFIG.target);
    const target = Number.isFinite(parsedTarget) && parsedTarget >= 1 ? parsedTarget : fallbackTarget;

    const hasExplicitCurrent = src.current !== undefined && src.current !== null && src.current !== '';
    const parsedCurrent = hasExplicitCurrent ? parseInt(src.current, 10) : NaN;
    const fallbackCurrent = Math.max(0, parseInt(base.current, 10) || 0);
    const current = Number.isFinite(parsedCurrent) && parsedCurrent >= 0 ? parsedCurrent : fallbackCurrent;

    return { title, target, current };
}

function persistGoalConfig(session, { immediate = true, debounceMs = 400 } = {}) {
    if (!session) return Promise.resolve();
    session.goalConfig = normalizeGoalConfig(session.goalConfig);
    session._goalConfigDirty = true;

    const db = session.db;
    if (!db || typeof db.setConfigVal !== 'function') return Promise.resolve();

    const snapshotNow = JSON.stringify(session.goalConfig);
    if (db.cacheConfig && typeof db.cacheConfig === 'object') {
        db.cacheConfig['goal_config'] = snapshotNow;
    }

    const enqueueWrite = () => {
        const prev = session._goalWriteChain || Promise.resolve();
        const next = prev.catch(() => {}).then(async () => {
            if (!session.db || typeof session.db.setConfigVal !== 'function') return;
            const latest = JSON.stringify(normalizeGoalConfig(session.goalConfig));
            await session.db.setConfigVal('goal_config', latest);
        });
        session._goalWriteChain = next;
        return next;
    };

    if (immediate) {
        if (session._goalSaveTimer) {
            clearTimeout(session._goalSaveTimer);
            session._goalSaveTimer = null;
        }
        return enqueueWrite();
    }

    if (session._goalSaveTimer) {
        clearTimeout(session._goalSaveTimer);
    }
    session._goalSaveTimer = setTimeout(() => {
        session._goalSaveTimer = null;
        enqueueWrite().catch(() => {});
    }, debounceMs);
    return Promise.resolve();
}

const INSTANCE_ID = `${process.env.K_REVISION || 'local'}-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;

const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 días

function getSessionSigningKey() {
    const rawSecret =
        process.env.SESSION_SECRET ||
        process.env.DATABASE_URL ||
        process.env.SIGN_API_KEY ||
        'tikdance-local-dev-secret-v1';
    return crypto.createHash('sha256').update(`tikdance-session-v1:${rawSecret}`).digest();
}

function normalizeUsername(raw) {
    if (typeof raw !== 'string') return null;
    const clean = raw.trim().toLowerCase();
    return clean.length > 0 ? clean : null;
}

function signSessionToken(payload) {
    const cleanUser = normalizeUsername(payload && payload.user);
    if (!cleanUser) return null;
    const bodyObj = {
        user: cleanUser,
        name: (payload && payload.name) || cleanUser,
        agencySlug: (payload && payload.agencySlug) || 'urbanqueens',
        role: (payload && payload.role) || undefined,
        iat: Date.now()
    };
    const bodyB64 = Buffer.from(JSON.stringify(bodyObj), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', getSessionSigningKey()).update(bodyB64).digest('base64url');
    return `v1.${bodyB64}.${sig}`;
}

function verifySessionToken(token) {
    if (!token || typeof token !== 'string') return null;
    if (revokedTokens.has(token)) return null;

    // 1. Compatibilidad con sesiones en RAM de la misma instancia
    if (sessions[token]) {
        const s = sessions[token];
        const cleanUser = normalizeUsername(s.user);
        return cleanUser ? { ...s, user: cleanUser } : null;
    }

    // 2. Token stateless firmado con HMAC-SHA256 (sobrevive reinicios / reemplazos de instancia)
    if (!token.startsWith('v1.')) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const [, bodyB64, sigB64] = parts;
    if (!bodyB64 || !sigB64) return null;

    try {
        const expectedSig = crypto.createHmac('sha256', getSessionSigningKey()).update(bodyB64).digest();
        const providedSig = Buffer.from(sigB64, 'base64url');
        if (providedSig.length !== expectedSig.length || !crypto.timingSafeEqual(providedSig, expectedSig)) {
            return null;
        }
        const parsed = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8'));
        const cleanUser = normalizeUsername(parsed && parsed.user);
        if (!cleanUser) return null;
        if (parsed.iat && (Date.now() - Number(parsed.iat)) > SESSION_MAX_AGE_MS) {
            return null;
        }
        return {
            user: cleanUser,
            name: parsed.name || cleanUser,
            agencySlug: parsed.agencySlug || 'urbanqueens',
            role: parsed.role
        };
    } catch (e) {
        return null;
    }
}

function revokeSessionToken(token) {
    if (!token || typeof token !== 'string') return;
    delete sessions[token];
    revokedTokens.add(token);
    // Evitar crecimiento indefinido del set en instancias de larga vida
    if (revokedTokens.size > 5000) {
        const first = revokedTokens.values().next().value;
        if (first) revokedTokens.delete(first);
    }
}

function setProcesarPuntosFn(fn) {
    _procesarPuntosFn = fn;
    if (typeof fn === 'function') {
        Object.keys(activeSessions).forEach(username => {
            const s = activeSessions[username];
            if (s && !s.batchInterval) {
                s.batchInterval = setInterval(() => fn(username), 300);
            }
        });
    }
}

function getUserId(req) {
    if (req.query && req.query.user) {
        const u = normalizeUsername(req.query.user);
        if (u) return u;
    }
    if (req.body && req.body.user) {
        const u = normalizeUsername(req.body.user);
        if (u) return u;
    }
    if (req.session && req.session.user) {
        const u = normalizeUsername(req.session.user);
        if (u) return u;
    }

    // Fallback por Referer (si la petición proviene de un iframe o una pestaña con ?user=)
    const referer = req.headers && (req.headers.referer || req.headers.origin);
    if (referer) {
        try {
            const urlObj = new URL(referer);
            const userFromRef = normalizeUsername(urlObj.searchParams.get('user'));
            if (userFromRef) return userFromRef;
            const pathParts = urlObj.pathname.split('/').filter(Boolean);
            const firstPart = pathParts.length > 0 ? normalizeUsername(pathParts[0]) : null;
            if (firstPart && activeSessions[firstPart]) {
                return firstPart;
            }
        } catch(e) {}
    }

    // Fallback: Si solo hay una única sesión activa en todo el sistema, asociar automáticamente
    const activeKeys = Object.keys(activeSessions);
    if (activeKeys.length === 1) {
        return activeKeys[0];
    }

    return null;
}

function getSocketUser(socket) {
    if (socket.handshake.query && socket.handshake.query.user) {
        const u = normalizeUsername(socket.handshake.query.user);
        if (u) return u;
    }
    
    const cookieHeader = socket.handshake.headers.cookie;
    if (cookieHeader) {
        const list = {};
        cookieHeader.split(';').forEach(cookie => {
            const parts = cookie.split('=');
            if (parts[0]) {
                list[parts[0].trim()] = decodeURIComponent(parts.slice(1).join('=') || '').trim();
            }
        });
        const sessionToken = list['session_token'];
        const verified = verifySessionToken(sessionToken);
        if (verified && verified.user) {
            return verified.user;
        }
    }
    return null;
}

async function getUserSessionAsync(username, io, procesarPuntosFn) {
    username = normalizeUsername(username);
    if (!username) return null;
    const fnBatch = procesarPuntosFn || _procesarPuntosFn;

    if (activeSessions[username]) {
        const existing = activeSessions[username];
        if (existing.db) {
            await existing.db.init();
            if (!existing.QUEENS || existing.QUEENS.length === 0) {
                reconstruirQueens(existing);
            }
        }
        if (!existing.batchInterval && typeof fnBatch === 'function') {
            existing.batchInterval = setInterval(() => {
                fnBatch(username);
            }, 300);
        }
        return existing;
    }

    if (sessionInitPromises[username]) {
        const s = await sessionInitPromises[username];
        if (s && !s.batchInterval && typeof fnBatch === 'function') {
            s.batchInterval = setInterval(() => fnBatch(username), 300);
        }
        return s;
    }

    sessionInitPromises[username] = (async () => {
        const dbInstance = new DBInstance(username);
        await dbInstance.init();
        
        const initialQueens = dbInstance.getActiveQueenNames();

        const session = {
            username,
            db: dbInstance,
            agencySlug: dbInstance.agencySlug || ((username && username.toLowerCase().includes('cosmic')) ? 'cosmic' : 'urbanqueens'),
            QUEENS: initialQueens,
            equipos: {},
            rachasPerdidas: {},
            amarillasAcumuladas: {},
            configFutbol: { limiteAmarilla: parseInt(dbInstance.getConfigVal('limiteAmarilla')) || 3 },
            estadoBatalla: 'inactiva',
            tiempoBatalla: 0,
            puntosBatalla: {},
            participantesActuales: [...initialQueens],
            batalla2X: false,
            batalla2XTiempo: 0,
            timerBatalla: null,
            timerBaile: { 
                activo: false, 
                tiempo: 0, 
                chicaActual: '', 
                orden: [...initialQueens], 
                estado: 'inactivo', 
                tiempoTransicion: 0, 
                segundosPorMoneda: 3,
                modoTorneo: false,
                rondasTotales: 0,
                rondaActual: 0,
                participantesOriginales: [],
                puntosTorneo: {},
                puntosTurnoActual: 0,
                chicaAEliminar: '',
                metaTurno: 1000,
                eliminadas: [],
                participantesActivas: []
            },
            intervaloTimerBaile: null,
            tiempoAcumulado: {},
            conociendo: { activo: false, tiempo: 0, chicaActual: '', orden: [...initialQueens], estado: 'inactivo', tiempoTransicion: 0, meta: 2000, puntos: 0, puntosRanking: {}, eliminadas: [] },
            intervaloConociendo: null,
            podio: { activo: false, tiempo: 0, chicaActual: '', orden: [...initialQueens], estado: 'inactivo', tiempoTransicion: 0, meta: 2000, puntos: 0, puntosRanking: {}, eliminadas: [] },
            intervaloPodio: null,
            revivir: { activo: false, tiempo: 0, chicaActual: '', estado: 'inactivo', meta: 5000, puntos: 0, donantes: {}, donantesAvatars: {}, regalosEnviados: {}, regalosImgs: {}, clasificadas: 2 },
            intervaloRevivir: null,
            lealtadUsuarios: {},
            tiktokConnection: null,
            tiktokEstado: 'desconectado',
            tiktokUsuario: '',
            tiktokMensajeError: '',
            regalosDetectados: {},
            catalogoRegalos: [],
            dinamicaActiva: null,
            timerDinamica: null,
            tiempoDinamica: 0,
            puntosDinamica: {},
            rachasDinamica: {},
            amarillasDinamica: {},
            eliminadosDinamica: [],
            queueUpdate: [],
            giftStreaks: {},
            vistaActiva: '/batalla',
            vistaAcumuladosActiva: '/',
            goalConfig: (() => {
                try {
                    const raw = dbInstance.getConfigVal('goal_config');
                    if (raw) return normalizeGoalConfig(JSON.parse(raw));
                } catch (e) {}
                return { ...DEFAULT_GOAL_CONFIG };
            })(),
            _goalConfigDirty: false,
            _goalConfigLoadedFromDb: true,
            hieloConfig: (() => {
                const isCosmicAgency = (dbInstance.agencySlug || (username && username.toLowerCase().includes('cosmic') ? 'cosmic' : 'urbanqueens')) === 'cosmic';
                const agencyVideoUrl = isCosmicAgency
                    ? '/regalos/hielo_congelando_suave.webm'
                    : '/regalos/hielo_cristal_transparente.webm';
                const defaults = {
                    activo: true,
                    modo: 'split',
                    escala: 100,
                    opacidad: 95,
                    offsetX: 0,
                    offsetY: 0,
                    mostrarBadge: false,
                    bucle: true,
                    videoUrl: agencyVideoUrl
                };
                try {
                    const raw = dbInstance.getConfigVal('hielo_config');
                    if (raw) {
                        const parsed = JSON.parse(raw);
                        parsed.videoUrl = agencyVideoUrl;
                        return { ...defaults, ...parsed };
                    }
                } catch (e) {}
                return defaults;
            })()
        };

        try {
            const rawPodioRank = dbInstance.getConfigVal('podio_ranking');
            if (rawPodioRank && session.podio) session.podio.puntosRanking = JSON.parse(rawPodioRank);
        } catch (e) {}
        try {
            const rawPodioElim = dbInstance.getConfigVal('podio_eliminadas');
            if (rawPodioElim && session.podio) session.podio.eliminadas = JSON.parse(rawPodioElim);
        } catch (e) {}

        reconstruirEquipos(session);
        
        initialQueens.forEach(q => {
            session.rachasPerdidas[q] = 0;
            session.amarillasAcumuladas[q] = 0;
            session.tiempoAcumulado[q] = 0;
        });
        
        if (typeof fnBatch === 'function') {
            session.batchInterval = setInterval(() => {
                fnBatch(username);
            }, 300);
        }

        activeSessions[username] = session;
        return session;
    })().finally(() => {
        delete sessionInitPromises[username];
    });

    return sessionInitPromises[username];
}

function getUserSession(username, io, procesarPuntosFn) {
    username = normalizeUsername(username);
    if (!username) return null;
    const fnBatch = procesarPuntosFn || _procesarPuntosFn;
    if (!activeSessions[username]) {
        // Enrutador síncrono que inicializa el objeto sesión de forma inmediata
        const dbInstance = new DBInstance(username);

        const session = {
            username,
            db: dbInstance,
            agencySlug: (username && username.toLowerCase().includes('cosmic')) ? 'cosmic' : 'urbanqueens',
            QUEENS: [],
            equipos: {},
            rachasPerdidas: {},
            amarillasAcumuladas: {},
            configFutbol: { limiteAmarilla: 3 },
            estadoBatalla: 'inactiva',
            tiempoBatalla: 0,
            puntosBatalla: {},
            participantesActuales: [],
            batalla2X: false,
            batalla2XTiempo: 0,
            timerBatalla: null,
            timerBaile: { 
                activo: false, tiempo: 0, chicaActual: '', orden: [], 
                estado: 'inactivo', tiempoTransicion: 0, segundosPorMoneda: 3, modoTorneo: false,
                rondasTotales: 0, rondaActual: 0, participantesOriginales: [], puntosTorneo: {},
                puntosTurnoActual: 0, chicaAEliminar: '', metaTurno: 1000, eliminadas: [], participantesActivas: []
            },
            intervaloTimerBaile: null,
            tiempoAcumulado: {},
            conociendo: { activo: false, tiempo: 0, chicaActual: '', orden: [], estado: 'inactivo', tiempoTransicion: 0, meta: 2000, puntos: 0, puntosRanking: {}, eliminadas: [] },
            intervaloConociendo: null,
            podio: { activo: false, tiempo: 0, chicaActual: '', orden: [], estado: 'inactivo', tiempoTransicion: 0, meta: 2000, puntos: 0, puntosRanking: {}, eliminadas: [] },
            intervaloPodio: null,
            revivir: { activo: false, tiempo: 0, chicaActual: '', estado: 'inactivo', meta: 5000, puntos: 0, donantes: {}, donantesAvatars: {}, regalosEnviados: {}, regalosImgs: {}, clasificadas: 2 },
            intervaloRevivir: null,
            lealtadUsuarios: {},
            tiktokConnection: null,
            tiktokEstado: 'desconectado',
            tiktokUsuario: '',
            tiktokMensajeError: '',
            regalosDetectados: {},
            catalogoRegalos: [],
            dinamicaActiva: null,
            timerDinamica: null,
            tiempoDinamica: 0,
            puntosDinamica: {},
            rachasDinamica: {},
            amarillasDinamica: {},
            eliminadosDinamica: [],
            queueUpdate: [],
            giftStreaks: {},
            vistaActiva: '/batalla',
            vistaAcumuladosActiva: '/',
            goalConfig: { ...DEFAULT_GOAL_CONFIG },
            _goalConfigDirty: false,
            _goalConfigLoadedFromDb: false,
            hieloConfig: {
                activo: true,
                modo: 'split',
                escala: 100,
                opacidad: 95,
                offsetX: 0,
                offsetY: 0,
                mostrarBadge: false,
                bucle: true,
                videoUrl: (username && username.toLowerCase().includes('cosmic'))
                    ? '/regalos/hielo_congelando_suave.webm'
                    : '/regalos/hielo_cristal_transparente.webm'
            }
        };

        dbInstance.init().then(() => {
            try {
                if (dbInstance.agencySlug) session.agencySlug = dbInstance.agencySlug;
                const isCosmicAgency = session.agencySlug === 'cosmic';
                const agencyVideoUrl = isCosmicAgency
                    ? '/regalos/hielo_congelando_suave.webm'
                    : '/regalos/hielo_cristal_transparente.webm';
                session.hieloConfig.videoUrl = agencyVideoUrl;

                if (session._goalConfigDirty) {
                    persistGoalConfig(session, { immediate: true }).catch(() => {});
                } else {
                    const rawGoal = session.db.getConfigVal('goal_config');
                    if (rawGoal) session.goalConfig = normalizeGoalConfig(JSON.parse(rawGoal));
                }
                session._goalConfigLoadedFromDb = true;
                const rawHielo = session.db.getConfigVal('hielo_config');
                if (rawHielo) {
                    const parsedHielo = JSON.parse(rawHielo);
                    parsedHielo.videoUrl = agencyVideoUrl;
                    session.hieloConfig = { ...session.hieloConfig, ...parsedHielo };
                }
                const rawPodioRank = session.db.getConfigVal('podio_ranking');
                if (rawPodioRank && session.podio) {
                    try { session.podio.puntosRanking = JSON.parse(rawPodioRank); } catch(e){}
                }
                const rawPodioElim = session.db.getConfigVal('podio_eliminadas');
                if (rawPodioElim && session.podio) {
                    try { session.podio.eliminadas = JSON.parse(rawPodioElim); } catch(e){}
                }
                if (dbInstance.agencySlug) session.agencySlug = dbInstance.agencySlug;
            } catch (e) {}
            reconstruirQueens(session);
            session.participantesActuales = [...session.QUEENS];
            session.timerBaile.orden = [...session.QUEENS];
            session.conociendo.orden = [...session.QUEENS];
            if (session.podio) session.podio.orden = [...session.QUEENS];
            if (io) {
                io.to(username).emit('queensActualizadas', { queens: session.QUEENS, equipos: session.equipos, apodos: session.db.getApodosMap() });
                io.to(username).emit('rankingActualizado', session.db.getRankingsPayload());
                io.to(username).emit('configHieloActualizada', session.hieloConfig);
                io.to(username).emit('metaConfigActualizada', session.goalConfig);
            }
        }).catch(err => console.error('Error cargando BD Supabase para usuario:', username, err));

        if (typeof fnBatch === 'function') {
            session.batchInterval = setInterval(() => {
                fnBatch(username);
            }, 300);
        }

        activeSessions[username] = session;
    }
    return activeSessions[username];
}

function reconstruirEquipos(session) {
    session.equipos = {};
    session.db.getAllQueensFull().forEach(q => {
        if (q.activo) {
            const display = (q.apodo && q.apodo.trim()) ? q.apodo.trim() : q.name;
            session.equipos[q.name] = { nombre: display.toUpperCase(), color: q.color, regalo_img: q.regalo_img || '', avatar_img: q.avatar_img || '', nombre_img: q.nombre_img || '', regalo_pts: q.regalo_pts || 0 };
        }
    });
}

function reconstruirQueens(session) {
    session.QUEENS = session.db.getActiveQueenNames();
    reconstruirEquipos(session);
    if (session.dinamicaActivadores) {
        if (!session.dinamicaActivadores.participantes || session.dinamicaActivadores.participantes.length === 0) {
            session.dinamicaActivadores.participantes = [...session.QUEENS];
        }
    }
}

async function requireSession(req, res, next) {
    const username = getUserId(req);
    if (!username) {
        return res.status(401).send('No autorizado: Falta especificar usuario');
    }
    const session = await getUserSessionAsync(username);
    if (!session) {
        return res.status(404).send('Usuario no encontrado');
    }
    req.userSession = session;
    req.username = username;
    next();
}

function resolverNombre(session, nombre) {
    if (!nombre) return null;
    if (session.QUEENS.includes(nombre)) return nombre;
    const queenDeAlias = session.db.resolverAlias(nombre);
    return queenDeAlias || null;
}

function cleanupUserSession(session, io = null, username = null) {
    if (!session) return;

    // 0. Vaciar cola de puntos pendiente antes de detener los intervalos
    const targetUser = username || (session.db ? session.db.username : null);
    if (targetUser && session.queueUpdate && session.queueUpdate.length > 0 && typeof _procesarPuntosFn === 'function') {
        try {
            _procesarPuntosFn(targetUser);
        } catch (e) {}
    }

    // 1. Cancelar todos los temporizadores e intervalos de la sesión
    if (session.timerBatalla) {
        clearInterval(session.timerBatalla);
        session.timerBatalla = null;
    }
    if (session.intervaloTimerBaile) {
        clearInterval(session.intervaloTimerBaile);
        session.intervaloTimerBaile = null;
    }
    if (session.intervaloConociendo) {
        clearInterval(session.intervaloConociendo);
        session.intervaloConociendo = null;
    }
    if (session.intervaloPodio) {
        clearInterval(session.intervaloPodio);
        session.intervaloPodio = null;
    }
    if (session.intervaloRevivir) {
        clearInterval(session.intervaloRevivir);
        session.intervaloRevivir = null;
    }
    if (session.timerDinamica) {
        clearInterval(session.timerDinamica);
        session.timerDinamica = null;
    }
    if (session.intervaloElegirEquipo) {
        clearInterval(session.intervaloElegirEquipo);
        session.intervaloElegirEquipo = null;
    }
    if (session.batchInterval) {
        clearInterval(session.batchInterval);
        session.batchInterval = null;
    }
    if (session.tiktokOwnerInterval) {
        clearInterval(session.tiktokOwnerInterval);
        session.tiktokOwnerInterval = null;
    }
    if (session._goalSaveTimer) {
        clearTimeout(session._goalSaveTimer);
        session._goalSaveTimer = null;
        persistGoalConfig(session, { immediate: true }).catch(() => {});
    }

    // 2. Resetear estados de la sesión
    session.estadoBatalla = 'inactiva';
    session.tiempoBatalla = 0;
    if (session.timerBaile) session.timerBaile.activo = false;
    if (session.conociendo) session.conociendo.activo = false;
    if (session.podio) session.podio.activo = false;
    if (session.revivir) session.revivir.activo = false;
    session.dinamicaActiva = null;

    // 3. Notificar via sockets si la batalla estaba activa para limpiar overlays
    const targetRoom = username || (session.db ? session.db.dbName : null);
    if (io && targetRoom) {
        try {
            io.to(targetRoom).emit('batallaCancelada');
        } catch (e) {}
    }

    // 4. Desconexión segura de TikTok Live
    if (session.tiktokConnection) {
        try {
            if (typeof session.tiktokConnection.removeAllListeners === 'function') {
                session.tiktokConnection.removeAllListeners();
            }
            session.tiktokConnection.disconnect();
        } catch (e) {}
        session.tiktokConnection = null;
    }
    session.tiktokEstado = 'desconectado';
    session.tiktokUsuario = '';

    // 5. Cierre seguro de la base de datos si aplica
    if (session.db && typeof session.db.close === 'function') {
        try {
            session.db.close();
        } catch (e) {}
    }
}

module.exports = {
    INSTANCE_ID,
    sessions,
    activeSessions,
    normalizeUsername,
    signSessionToken,
    verifySessionToken,
    revokeSessionToken,
    setProcesarPuntosFn,
    getUserId,
    getSocketUser,
    getUserSession,
    getUserSessionAsync,
    reconstruirEquipos,
    reconstruirQueens,
    requireSession,
    resolverNombre,
    cleanupUserSession,
    DEFAULT_GOAL_CONFIG,
    normalizeGoalConfig,
    persistGoalConfig
};
