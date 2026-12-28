// ═══════════════════════════════════════════════════════════════════
//  🏆 TikDance – server.js (Orchestrator)
//  Servidor principal: Express + Socket.IO + Módulos por Dinámica
// ═══════════════════════════════════════════════════════════════════
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { initSQL, DBInstance } = require('./db');
const MasterDB = require('./masterDb');

// ── Módulos propios ──────────────────────────────────────────────







const {
    INSTANCE_ID, sessions, activeSessions,
    normalizeUsername, signSessionToken, verifySessionToken, revokeSessionToken,
    getUserId, getSocketUser, getUserSession,
    setProcesarPuntosFn, requireSession, resolverNombre, cleanupUserSession,
    DEFAULT_GOAL_CONFIG, normalizeGoalConfig, persistGoalConfig
} = require('./src/config/sessionStore');

const createPointsProcessor   = require('./src/services/pointsProcessor');
const createTikTokService      = require('./src/services/tiktokService');

const setupTimerDynamics       = require('./src/dynamics/timer');
const setupConociendoDynamics  = require('./src/dynamics/conociendo');
const setupPodioDynamics       = require('./src/dynamics/podio');
const setupRevivirDynamics     = require('./src/dynamics/revivir');
const setupBatallaDynamics     = require('./src/dynamics/batalla');
const setupFutbolDynamics      = require('./src/dynamics/futbol');
const setupCustomDynamics      = require('./src/dynamics/customDynamics');
const setupPenaltiDynamics     = require('./src/dynamics/penalti');
const setupRuletaDynamics      = require('./src/dynamics/ruleta');
const setupActivadoresDynamics = require('./src/dynamics/activadores');
const setupElegirEquipoDynamics = require('./src/dynamics/elegirEquipo');

const setupQueensRoutes        = require('./src/routes/queensRoutes');
const setupAgencyRoutes        = require('./src/routes/agencyRoutes');
const setupAnalyticsRoutes     = require('./src/routes/analyticsRoutes');
const { setupSystemRoutes, cleanupAllSessions } = require('./src/routes/systemRoutes');
const { agencyMiddleware } = require('./src/middlewares/agencyMiddleware');
const rankingResetService      = require('./src/services/rankingResetService');
const { checkIsCosmic }        = require('./src/utils/agencyUtils');
const { emitirEstadoGoleadores } = require('./src/services/clasicoGoleadoresService');

// ── Express + HTTP + Socket.IO ───────────────────────────────────
const app = express();

app.use((req, res, next) => {
    res.header("Access-Control-Allow-Origin", "*");
    res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept");
    // Solo forzar no-cache en APIs y navegación dinámica, permitiendo que estáticos (imágenes, fuentes, audios) se guarden en caché
    const isStaticAsset = req.path.match(/\.(png|jpg|jpeg|gif|webp|svg|ico|woff2?|ttf|mp3|ogg|css|js)$/i);
    if (!isStaticAsset) {
        res.header("Cache-Control", "no-cache, no-store, must-revalidate");
        res.header("Pragma", "no-cache");
        res.header("Expires", "0");
    }
    if (req.method === 'OPTIONS') return res.status(200).end();
    next();
});

// Middleware de Agencias (Multi-Tenancy)
app.use(agencyMiddleware);

// Middleware de sesiones con tokens HMAC-SHA256 stateless (resiliente ante reinicios/reemplazos de instancia)
app.use((req, res, next) => {
    const list = {};
    const cookieHeader = req.headers.cookie;
    if (cookieHeader) {
        cookieHeader.split(';').forEach(cookie => {
            const parts = cookie.split('=');
            if (parts[0]) {
                try {
                    list[parts[0].trim()] = decodeURIComponent(parts.slice(1).join('=') || '').trim();
                } catch (e) {
                    list[parts[0].trim()] = (parts.slice(1).join('=') || '').trim();
                }
            }
        });
    }
    req.cookies = list;
    
    const sessionToken = req.cookies['session_token'];
    const verifiedSession = verifySessionToken(sessionToken);
    if (verifiedSession) {
        req.session = verifiedSession;
    } else {
        req.session = {};
    }
    
    res.setSession = (username, data = {}) => {
        const cleanUser = normalizeUsername(username);
        if (!cleanUser) return;
        const sessionData = { user: cleanUser, ...data };
        const token = signSessionToken(sessionData) || crypto.randomBytes(32).toString('hex');
        sessions[token] = sessionData;
        res.cookie('session_token', token, {
            httpOnly: true,
            path: '/',
            sameSite: 'lax',
            maxAge: 30 * 24 * 60 * 60 * 1000
        });
    };
    
    res.clearSession = () => {
        if (sessionToken) revokeSessionToken(sessionToken);
        res.clearCookie('session_token', { path: '/' });
    };
    
    next();
});

const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e8 });

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// ── Inicializar módulos de dinámicas (obtener handlers) ─────────
const timerHandlers      = setupTimerDynamics(app, io, requireSession, activeSessions);
const conociendoHandlers = setupConociendoDynamics(app, io, requireSession, activeSessions);
const podioHandlers      = setupPodioDynamics(app, io, requireSession, activeSessions);
const revivirHandlers    = setupRevivirDynamics(app, io, requireSession, activeSessions);
const penaltiHandlers     = setupPenaltiDynamics(app, io, requireSession, activeSessions);
const ruletaHandlers      = setupRuletaDynamics(app, io, requireSession, activeSessions);
const elegirEquipoHandlers = setupElegirEquipoDynamics(app, io, requireSession, activeSessions);

const { procesarRegaloTikTok, procesarPuntosEnLote } = createPointsProcessor(
    io, activeSessions, resolverNombre, timerHandlers, conociendoHandlers, revivirHandlers, penaltiHandlers, ruletaHandlers, elegirEquipoHandlers
);
setProcesarPuntosFn(procesarPuntosEnLote);

const _getUserSessionOriginal = getUserSession;
function getUserSessionWithBatch(username) {
    const cleanUser = normalizeUsername(username);
    if (!cleanUser) return null;
    let session = activeSessions[cleanUser];
    if (!session) {
        session = _getUserSessionOriginal(cleanUser, io, (u) => procesarPuntosEnLote(u));
    } else if (!session.batchInterval && typeof procesarPuntosEnLote === 'function') {
        session.batchInterval = setInterval(() => {
            procesarPuntosEnLote(cleanUser);
        }, 300);
    }
    return session;
}

// ── Servicio TikTok ─────────────────────────────────────────────
createTikTokService(app, io, requireSession, activeSessions, procesarRegaloTikTok, elegirEquipoHandlers.onChat);

// ── Resto de dinámicas ──────────────────────────────────────────
setupBatallaDynamics(app, io, requireSession);
setupFutbolDynamics(app, io, requireSession);
setupCustomDynamics(app, io, requireSession, activeSessions);
setupActivadoresDynamics(app, io, requireSession, activeSessions);

// ── Rutas API ───────────────────────────────────────────────────
setupQueensRoutes(app, io, requireSession);
setupAgencyRoutes(app, requireSession);
setupAnalyticsRoutes(app, requireSession);
setupSystemRoutes(app, io, requireSession, activeSessions);

// ── Rutas de autenticación ──────────────────────────────────────
const pub = (f) => path.join(__dirname, 'public', f);

app.get('/login', (req, res) => res.sendFile(pub('login.html')));
app.post('/login', async (req, res) => {
    const { username, password, agency } = req.body;
    if (!username || !password) return res.status(400).send('Faltan datos');
    const user = await MasterDB.verificarCredenciales(username, password);
    if (!user) return res.status(401).send('Usuario o contraseña incorrectos');
    
    let userAgencySlug = 'urbanqueens';
    let userAgencyName = 'Urban Queens';
    if (user.agency_id) {
        const agencyObj = await MasterDB.getAgencyById(user.agency_id);
        if (agencyObj) {
            userAgencySlug = agencyObj.slug;
            userAgencyName = agencyObj.name;
        }
    }

    const targetAgencySlug = agency || req.agencySlug || (req.agency ? req.agency.slug : null);
    const isSuperUser = (user.username.toLowerCase() === 'admin' || user.username.toLowerCase() === 'master');

    if (targetAgencySlug && !isSuperUser) {
        if (userAgencySlug.toLowerCase() !== targetAgencySlug.toLowerCase()) {
            return res.status(403).send(`Este usuario pertenece a la agencia '${userAgencyName}' y no tiene acceso a esta plataforma`);
        }
    }
    
    const cleanLoginUser = normalizeUsername(user.username) || user.username;
    res.setSession(cleanLoginUser, { name: user.name, agencySlug: userAgencySlug, role: user.role });
    if (activeSessions[cleanLoginUser]) {
        activeSessions[cleanLoginUser].agencySlug = userAgencySlug;
    }
    res.json({ status: 'OK', agencySlug: userAgencySlug, username: cleanLoginUser });
});

app.get('/register', (req, res) => res.sendFile(pub('register.html')));
app.post('/register', async (req, res) => {
    const { name, username, password, agency } = req.body;
    if (!name || !username || !password) return res.status(400).send('Todos los campos son obligatorios');
    const agencySlug = agency || req.agencySlug || (req.agency ? req.agency.slug : null);
    try {
        await MasterDB.registrarUsuario(username, password, name, agencySlug);
        res.setSession(username, { name, agencySlug });
        res.send('OK');
    } catch(e) {
        res.status(400).send(e.message || 'Error registrando usuario');
    }
});

function handleLogout(req, res) {
    let agencySlug = 'urbanqueens';
    const sessionToken = req.cookies['session_token'];
    const currentSession = verifySessionToken(sessionToken);
    if (currentSession) {
        if (currentSession.agencySlug) {
            agencySlug = currentSession.agencySlug;
        }
        const username = normalizeUsername(currentSession.user);
        if (username && activeSessions[username]) {
            cleanupUserSession(activeSessions[username], io, username);
            delete activeSessions[username];
        }
    }
    if (req.params && req.params.agencySlug) {
        agencySlug = req.params.agencySlug;
    } else if (req.agencySlug) {
        agencySlug = req.agencySlug;
    }
    res.clearSession();
    res.redirect(`/${agencySlug}/login`);
}

app.all('/logout', handleLogout);
app.all('/:agencySlug/logout', handleLogout);

// Rutas recuperación de contraseña
app.post('/api/forgot-password', (req, res) => {
    const username = (req.body.username || '').trim();
    if (!username) return res.status(400).send('Ingresa tu nombre de usuario');
    try {
        const token = MasterDB.crearTokenRecuperacion(username);
        const protocol = req.protocol || 'http';
        const host = req.get('host') || 'localhost:3000';
        const agencyPrefix = req.agencySlug ? `/${req.agencySlug}` : (req.agency ? `/${req.agency.slug}` : '');
        const resetUrl = `${protocol}://${host}${agencyPrefix}/reset-password?token=${token}`;
        res.json({ status: 'OK', token, resetUrl, username });
    } catch(e) {
        res.status(400).send(e.message || 'Error al solicitar token de recuperación');
    }
});

app.get('/api/validate-token', (req, res) => {
    const token = (req.query.token || '').trim();
    const record = MasterDB.validarTokenRecuperacion(token);
    if (!record) return res.status(400).json({ valid: false, error: 'El enlace o token de recuperación es inválido o ha expirado (30 mins)' });
    res.json({ valid: true, username: record.username });
});

app.post('/api/reset-password', (req, res) => {
    const { token, newPassword } = req.body || {};
    if (!token || !newPassword) return res.status(400).send('Datos incompletos');
    if (newPassword.length < 4) return res.status(400).send('La contraseña debe tener al menos 4 caracteres');
    try {
        const username = MasterDB.cambiarPasswordConToken(token, newPassword);
        res.json({ status: 'OK', message: `Contraseña actualizada correctamente para el usuario ${username}` });
    } catch(e) {
        res.status(400).send(e.message || 'Error restableciendo la contraseña');
    }
});

// Proteger panel de control
app.get('/control', (req, res, next) => {
    if (!req.session || !req.session.user) return res.redirect('/login');
    next();
});

app.get('/api/me', requireSession, (req, res) => {
    const isSuperUser = (
        req.username.toLowerCase() === 'admin' || 
        req.username.toLowerCase() === 'master' || 
        (req.session && (req.session.role === 'superadmin' || req.session.role === 'admin'))
    );
    res.json({ 
        username: req.username, 
        name: req.session ? req.session.name : req.username, 
        role: (req.session && req.session.role) ? req.session.role : (isSuperUser ? 'admin' : 'streamer'),
        isAdmin: isSuperUser 
    });
});

// Archivos estáticos con caché optimizada (7 días para imágenes/assets)
const staticCacheOpts = {
    maxAge: '7d',
    immutable: true,
    setHeaders: (res) => {
        res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    }
};

app.use('/regalos', express.static(path.join(__dirname, 'public', 'regalos'), staticCacheOpts));
app.use('/assets', express.static(path.join(__dirname, 'public', 'assets'), staticCacheOpts));
app.get('/logo-tikdance-horizontal.png', (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.sendFile(path.join(__dirname, 'public', 'assets', 'logo-tikdance-horizontal.png'));
});
app.get('/logo-tikdance.jpg', (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.sendFile(path.join(__dirname, 'public', 'assets', 'logo-tikdance.jpg'));
});
app.get('/app-icon.ico', (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.sendFile(path.join(__dirname, 'public', 'assets', 'app-icon.ico'));
});
app.get('/custom_:file', (req, res) => {
    const file = `custom_${req.params.file}`;
    const regalosPath = path.join(__dirname, 'public', 'regalos', file);
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    if (fs.existsSync(regalosPath)) {
        res.sendFile(regalosPath);
    } else {
        res.sendFile(path.join(__dirname, 'public', file));
    }
});
app.use(express.static(path.join(__dirname, 'public'), {
    maxAge: '1h',
    setHeaders: (res, filePath) => {
        if (filePath.match(/\.(png|jpg|jpeg|gif|webp|svg|ico|woff2?|ttf|mp3|ogg)$/i)) {
            res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
        }
    }
}));

// Rutas de pantallas
app.get('/',              (req, res) => res.sendFile(pub('ranking.html')));
app.get('/ranking',       (req, res) => res.sendFile(pub('ranking.html')));
app.get('/ranking-clasico',(req, res) => res.sendFile(pub('ranking-clasico.html')));
app.get('/batalla',       (req, res) => res.sendFile(pub('batalla.html')));
app.get('/batalla-futbol',(req, res) => res.sendFile(pub('batalla-futbol.html')));
app.get('/batalla-futbol-hud',(req, res) => res.sendFile(pub('batalla-futbol-hud.html')));
app.get('/goleadores-clasico', (req, res, next) => {
    const userParam = req.query.user || '';
    const sessionForReq = userParam ? activeSessions[userParam] : null;
    if (checkIsCosmic(req, sessionForReq || req.session) || userParam.toLowerCase().includes('cosmic')) {
        return res.sendFile(agencyPub('cosmic', 'goleadores-clasico.html'));
    }
    return next();
});
app.get('/penalti',       (req, res) => res.sendFile(pub('penalti.html')));
app.get('/ruleta',        (req, res) => res.sendFile(pub('ruleta.html')));
app.get('/elegir-equipo', (req, res) => res.sendFile(pub('elegir-equipo.html')));
app.get('/batalla-pk',    (req, res) => res.sendFile(pub('batalla-pk.html')));
app.get('/batalla-vs',    (req, res) => res.sendFile(pub('batalla-vs.html')));
app.get('/batalla-activadores', (req, res) => res.sendFile(pub('batalla-activadores.html')));
app.get('/batalla-normal-v2', (req, res) => res.sendFile(pub('batalla-activadores.html')));
app.get('/dinamica-activadores', (req, res) => {
    const userParam = req.query.user || '';
    const activeKeys = Object.keys(activeSessions);
    const sessionForReq = userParam ? activeSessions[userParam] : (activeKeys.length === 1 ? activeSessions[activeKeys[0]] : null);
    if (checkIsCosmic(req, sessionForReq || req.session) || userParam.toLowerCase().includes('cosmic')) {
        return res.sendFile(agencyPub('cosmic', 'dinamica-activadores.html'));
    }
    const agencySlug = (req.session && req.session.agencySlug) || (sessionForReq && sessionForReq.agencySlug) || null;
    if (agencySlug && agencySlug !== 'urbanqueens') {
        return res.sendFile(agencyPub(agencySlug, 'dinamica-activadores.html'));
    }
    return res.sendFile(pub('dinamica-activadores.html'));
});
app.get('/activadores', (req, res) => {
    const q = req.url.includes('?') ? req.url.substring(req.url.indexOf('?')) : '';
    res.redirect(301, '/dinamica-activadores' + q);
});
app.get('/timer',         (req, res) => res.sendFile(pub('timer.html')));
app.get('/conociendo',    (req, res) => res.sendFile(pub('conociendo.html')));
app.get('/podio',         (req, res) => res.sendFile(pub('podio.html')));
app.get('/ranking-conociendo', (req, res) => {
    const userParam = req.query.user || '';
    const agencySlug = (req.session && req.session.agencySlug) || (userParam.toLowerCase().includes('cosmic') ? 'cosmic' : null);
    if (agencySlug && agencySlug !== 'urbanqueens') {
        return res.sendFile(agencyPub(agencySlug, 'ranking-conociendo.html'));
    }
    return res.sendFile(pub('ranking-conociendo.html'));
});
app.get('/ranking-podio', (req, res) => {
    const userParam = req.query.user || '';
    const agencySlug = (req.session && req.session.agencySlug) || (userParam.toLowerCase().includes('cosmic') ? 'cosmic' : null);
    if (agencySlug && agencySlug !== 'urbanqueens') {
        return res.sendFile(agencyPub(agencySlug, 'ranking-podio.html'));
    }
    return res.sendFile(pub('ranking-podio.html'));
});
app.get('/revivir',       (req, res) => res.sendFile(pub('revivir.html')));
app.get('/revivir-ranking', (req, res) => res.sendFile(pub('revivir-ranking.html')));
app.get('/copa',          (req, res) => res.sendFile(pub('copa.html')));
app.get('/lista-regalos', (req, res) => {
    const q = req.url.includes('?') ? req.url.substring(req.url.indexOf('?')) : '';
    res.redirect(301, '/timer' + q);
});
app.get('/control', (req, res) => {
    if (!req.session || !req.session.user) return res.redirect('/login');
    const slug = req.session.agencySlug || (req.agency ? req.agency.slug : null);
    if (slug) {
        return res.redirect(`/${slug}/control`);
    }
    return res.sendFile(pub('control.html'));
});
app.get('/dinamica',      (req, res) => res.sendFile(pub('dinamica.html')));
app.get('/gestor-regalos',(req, res) => res.sendFile(pub('gestor-regalos.html')));
app.get('/multicam',      (req, res) => res.sendFile(pub('multicam.html')));
app.get('/overlay-universal', (req, res) => res.sendFile(pub('overlay-universal.html')));
app.get('/overlay-acumulados', (req, res) => res.sendFile(pub('overlay-acumulados.html')));
app.get('/overlay-top-likes', (req, res) => res.sendFile(pub('overlay-top-likes.html')));
app.get('/top-likes',         (req, res) => res.sendFile(pub('overlay-top-likes.html')));
app.get('/overlay-goal',      (req, res) => res.sendFile(pub('overlay-goal.html')));
app.get('/goal',              (req, res) => res.sendFile(pub('overlay-goal.html')));

const agencyPub = (slug, file) => {
    const customAgencyFile = path.join(__dirname, 'public', 'agencies', slug, file);
    if (fs.existsSync(customAgencyFile)) {
        return customAgencyFile;
    }
    return pub(file);
};

// ── Rutas Dinámicas por Agencia (/:agencySlug/*) ────────────────
app.get('/:agencySlug', (req, res, next) => {
    if (req.agency && req.params.agencySlug.toLowerCase() === req.agency.slug.toLowerCase()) {
        return res.sendFile(agencyPub(req.agency.slug, 'ranking.html'));
    }
    next();
});

app.get('/:agencySlug/login', (req, res, next) => {
    if (req.agency && req.params.agencySlug.toLowerCase() === req.agency.slug.toLowerCase()) {
        return res.sendFile(agencyPub(req.agency.slug, 'login.html'));
    }
    next();
});

app.get('/:agencySlug/register', (req, res, next) => {
    if (req.agency && req.params.agencySlug.toLowerCase() === req.agency.slug.toLowerCase()) {
        return res.sendFile(agencyPub(req.agency.slug, 'register.html'));
    }
    next();
});

app.get('/:agencySlug/reset-password', (req, res, next) => {
    if (req.agency && req.params.agencySlug.toLowerCase() === req.agency.slug.toLowerCase()) {
        return res.sendFile(agencyPub(req.agency.slug, 'reset-password.html'));
    }
    next();
});

app.get('/:agencySlug/control', (req, res, next) => {
    if (req.agency && req.params.agencySlug.toLowerCase() === req.agency.slug.toLowerCase()) {
        if (!req.session || !req.session.user) return res.redirect(`/${req.agency.slug}/login`);
        return res.sendFile(agencyPub(req.agency.slug, 'control.html'));
    }
    next();
});

app.get('/:agencySlug/:page', (req, res, next) => {
    if (req.agency && req.params.agencySlug.toLowerCase() === req.agency.slug.toLowerCase()) {
        const pageName = req.params.page.endsWith('.html') ? req.params.page : `${req.params.page}.html`;
        const fileToServe = agencyPub(req.agency.slug, pageName);
        if (fs.existsSync(fileToServe)) {
            return res.sendFile(fileToServe);
        }
    }
    next();
});

// ── Socket.IO ───────────────────────────────────────────────────
function getSocketUserLocal(socket) {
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
                try {
                    list[parts[0].trim()] = decodeURIComponent(parts.slice(1).join('=') || '').trim();
                } catch (e) {
                    list[parts[0].trim()] = (parts.slice(1).join('=') || '').trim();
                }
            }
        });
        const sessionToken = list['session_token'];
        const verified = verifySessionToken(sessionToken);
        if (verified && verified.user) return verified.user;
    }

    // Fallback 1: Extraer usuario/agencia desde la cabecera referer
    const referer = socket.handshake.headers.referer || socket.handshake.headers.origin || '';
    if (referer) {
        try {
            const urlObj = new URL(referer);
            const userFromQuery = normalizeUsername(urlObj.searchParams.get('user'));
            if (userFromQuery) {
                return userFromQuery;
            }
            const pathParts = urlObj.pathname.split('/').filter(Boolean);
            if (pathParts.length > 0) {
                const firstPart = normalizeUsername(pathParts[0]);
                if (firstPart && activeSessions[firstPart]) {
                    return firstPart;
                }
                // Si firstPart es el slug de una agencia (ej. 'cosmic'), asociar a un usuario activo de esa agencia
                const matchingUser = Object.keys(activeSessions).find(u => {
                    const s = activeSessions[u];
                    return (s && s.agencySlug && s.agencySlug.toLowerCase() === firstPart) ||
                           (u.toLowerCase().includes(firstPart));
                });
                if (matchingUser) return matchingUser;
                if (firstPart === 'cosmic' && activeSessions['cosmic_admin']) {
                    return 'cosmic_admin';
                }
            }
        } catch (e) {}
    }

    // Fallback 2: Si solo hay una única sesión activa en todo el sistema, asociar a esa
    const activeKeys = Object.keys(activeSessions);
    if (activeKeys.length === 1) {
        return activeKeys[0];
    }

    return null;
}

io.on('connection', (socket) => {
    const username = getSocketUserLocal(socket);
    if (!username) { socket.disconnect(); return; }
    
    socket.join(username);
    const session = getUserSessionWithBatch(username);
    
    if (session) {
        if (session.estadoBatalla === 'activa') {
            const victorias = session.db.getVictorias();
            socket.emit('batallaInicio', {
                tiempo: session.tiempoBatalla,
                puntos: session.puntosBatalla,
                victorias,
                equipos: session.equipos,
                participantes: session.participantesActuales,
                batalla2X: session.batalla2X || false,
                batalla2XTiempo: session.batalla2XTiempo || 0,
                hieloConfig: setupBatallaDynamics.getSessionHieloConfig(session)
            });
        }
        socket.emit('tiktokEstado', { estado: session.tiktokEstado, usuario: session.tiktokUsuario });
        socket.emit('cambioVista', session.vistaActiva || '/batalla');
        socket.emit('cambioVistaAcumulados', session.vistaAcumuladosActiva || '/');
        
        const logoUrl = session.db.getConfigVal('marca_logo_url') || '';
        const fontFamily = session.db.getConfigVal('marca_font_family') || 'Inter';
        const neonIntensity = session.db.getConfigVal('marca_neon_intensity') || 'normal';
        socket.emit('marcaCambiado', { logoUrl, fontFamily, neonIntensity });
        
        if (session.modoRanking) {
            socket.emit('modoRankingCambiado', session.modoRanking);
        }

        if (session.dinamicaActiva) {
            socket.emit('dinamicaInicio', {
                config: session.dinamicaActiva,
                participantes: session.dinamicaActiva.participantes,
                puntos: session.puntosDinamica,
                tiempo: session.tiempoDinamica
            });
        }

        if (session.podio) {
            socket.emit('podioRankingActualizado', {
                chicaActual: session.podio.chicaActual || '',
                puntosRanking: session.podio.puntosRanking || {},
                eliminadas: session.podio.eliminadas || []
            });
            if (session.podio.activo) {
                socket.emit('podioInicio', {
                    chica: session.podio.chicaActual,
                    tiempo: session.podio.tiempo,
                    meta: session.podio.meta,
                    puntos: session.podio.puntos,
                    titulo: session.podio.titulo
                });
                socket.emit('podioPuntos', {
                    puntos: session.podio.puntos,
                    meta: session.podio.meta
                });
            }
        }
        if (session.conociendo) {
            socket.emit('conociendoRankingActualizado', {
                puntosRanking: session.conociendo.puntosRanking || {},
                eliminadas: session.conociendo.eliminadas || []
            });
            if (session.conociendo.activo) {
                socket.emit('conociendoInicio', {
                    chica: session.conociendo.chicaActual,
                    tiempo: session.conociendo.tiempo,
                    meta: session.conociendo.meta,
                    puntos: session.conociendo.puntos,
                    titulo: session.conociendo.titulo
                });
                socket.emit('conociendoPuntos', {
                    puntos: session.conociendo.puntos,
                    meta: session.conociendo.meta
                });
            }
        }

        if (session.revivir && session.revivir.activo) {
            socket.emit('revivirInicio', {
                chica: session.revivir.chicaActual,
                tiempo: session.revivir.tiempo,
                meta: session.revivir.meta,
                puntos: session.revivir.puntos,
                clasificadas: session.revivir.clasificadas,
                modoTorneo: session.timerBaile ? session.timerBaile.modoTorneo : false,
                rondaActual: session.timerBaile ? session.timerBaile.rondaActual : 1,
                participantesActivas: session.timerBaile ? session.timerBaile.participantesActivas : [],
                puntosTorneo: session.timerBaile ? session.timerBaile.puntosTorneo : {},
                eliminadas: session.timerBaile ? (session.timerBaile.eliminadas || []) : [],
                salvadas: session.timerBaile ? (session.timerBaile.salvadas || []) : [],
                enRiesgo: session.timerBaile ? (session.timerBaile.enRiesgo || []) : []
            });
        } else if (session.timerBaile && session.timerBaile.activo && session.timerBaile.modoTorneo) {
            socket.emit('revivirInicio', {
                chica: session.timerBaile.chicaActual,
                tiempo: session.timerBaile.tiempo,
                meta: session.timerBaile.metaTurnoActual,
                puntos: session.timerBaile.puntosTurnoActual || 0,
                clasificadas: session.timerBaile.clasificadas || 1,
                modoTorneo: true,
                rondaActual: session.timerBaile.rondaActual || 1,
                rondasTotales: session.timerBaile.rondasTotales || 0,
                participantesActivas: session.timerBaile.participantesActivas || [],
                puntosTorneo: session.timerBaile.puntosTorneo || {},
                eliminadas: session.timerBaile.eliminadas || [],
                salvadas: session.timerBaile.salvadas || [],
                enRiesgo: session.timerBaile.enRiesgo || []
            });
            socket.emit('torneoPuntosActualizados', {
                puntosTorneo: session.timerBaile.puntosTorneo || {},
                puntosTurnoActual: session.timerBaile.puntosTurnoActual || 0,
                chicaActual: session.timerBaile.chicaActual
            });
        }

        if (!session.goalConfig) {
            try {
                const rawGoal = session.db.getConfigVal('goal_config');
                if (rawGoal) session.goalConfig = normalizeGoalConfig(JSON.parse(rawGoal));
            } catch (e) {}
            if (!session.goalConfig) {
                session.goalConfig = { ...DEFAULT_GOAL_CONFIG };
            }
        }
        socket.emit('metaConfigActualizada', session.goalConfig);
        socket.emit('configHieloActualizada', setupBatallaDynamics.getSessionHieloConfig(session));

        if (elegirEquipoHandlers && typeof elegirEquipoHandlers.getEstadoPayload === 'function') {
            try {
                socket.emit('elegirEquipoEstado', elegirEquipoHandlers.getEstadoPayload(session));
            } catch (e) {}
        }

        if (session.db && typeof session.db.init === 'function') {
            session.db.init()
                .then(() => {
                    if (session.db.agencySlug) session.agencySlug = session.db.agencySlug;
                    if (!session._goalConfigDirty) {
                        try {
                            const rawGoal = session.db.getConfigVal('goal_config');
                            if (rawGoal) session.goalConfig = normalizeGoalConfig(JSON.parse(rawGoal));
                        } catch (e) {}
                        session._goalConfigLoadedFromDb = true;
                    }
                    return session.db.sincronizarRankingsSiNecesario(3000);
                })
                .then(async () => {
                    if (socket.connected) {
                        socket.emit('rankingActualizado', session.db.getRankingsPayload());
                        socket.emit('metaConfigActualizada', session.goalConfig);
                        if (checkIsCosmic(null, session)) {
                            await emitirEstadoGoleadores(session, io, socket);
                        }
                    }
                })
                .catch(() => {});
        }
    }

    socket.on('solicitarEstadoGoleadores', async () => {
        if (session && checkIsCosmic(null, session)) {
            await emitirEstadoGoleadores(session, io, socket);
        }
    });

    socket.on('cambiarModoRanking', (modo) => {
        if (session) {
            session.modoRanking = modo;
            io.to(username).emit('modoRankingCambiado', modo);
        }
    });

    socket.on('actualizarMeta', (data) => {
        if (session && data) {
            const currentBase = session.goalConfig || DEFAULT_GOAL_CONFIG;
            session.goalConfig = normalizeGoalConfig(data, currentBase);
            persistGoalConfig(session, { immediate: true }).catch(() => {});
            io.to(username).emit('metaConfigActualizada', session.goalConfig);
        }
    });

    socket.on('sumarPuntosGoal', (data) => {
        if (session && data && typeof data.puntos === 'number' && Number.isFinite(data.puntos)) {
            if (!session.goalConfig) {
                session.goalConfig = { ...DEFAULT_GOAL_CONFIG };
            }
            session.goalConfig.current = Math.max(0, (parseInt(session.goalConfig.current, 10) || 0) + Math.trunc(data.puntos));
            persistGoalConfig(session, { immediate: true }).catch(() => {});
            io.to(username).emit('metaConfigActualizada', session.goalConfig);
        }
    });

    socket.on('resetearMetaGoal', () => {
        if (session) {
            if (!session.goalConfig) {
                session.goalConfig = { ...DEFAULT_GOAL_CONFIG };
            } else {
                session.goalConfig.current = 0;
            }
            persistGoalConfig(session, { immediate: true }).catch(() => {});
            io.to(username).emit('metaConfigActualizada', session.goalConfig);
        }
    });

    socket.on('actualizarConfigHielo', (data) => {
        if (session && data) {
            const isCosmic = checkIsCosmic(null, session);
            const current = setupBatallaDynamics.getSessionHieloConfig(session);
            const updated = setupBatallaDynamics.normalizeHieloConfig(data, current, isCosmic);
            session.hieloConfig = updated;
            if (data.guardar !== false && session.db && typeof session.db.setConfigVal === 'function') {
                try { session.db.setConfigVal('hielo_config', JSON.stringify(updated)); } catch (e) {}
            }
            io.to(username).emit('configHieloActualizada', updated);
        }
    });

    socket.on('testHielo', (payload) => {
        if (session) {
            const rawLado = (typeof payload === 'string') ? payload : (payload && payload.lado);
            const lado = ['left', 'right', 'both', 'off'].includes(rawLado) ? rawLado : 'off';
            io.to(username).emit('testHieloOverlay', {
                lado,
                config: setupBatallaDynamics.getSessionHieloConfig(session)
            });
        }
    });
});

// ── Seguridad: escudo de excepciones ────────────────────────────
process.on('uncaughtException', (err) => {
    const msg = (err && err.message) ? err.message : String(err);
    if (msg.includes("reading 'map'") || msg.includes("getTopViewerAttributes")) {
        return; // Omitir aviso inofensivo del decodificador de tiktok-live-connector
    }
    console.error('🚨 ESCUDO ACTIVADO:', msg);
    if (err.code === 'EADDRINUSE' || msg.includes('EADDRINUSE')) {
        console.error('⚠️ Proceso duplicado detectado en puerto 3000. Cerrando esta instancia.');
        process.exit(0);
    }
});
process.on('unhandledRejection', (reason) => {
    const msg = (reason && reason.message) ? reason.message : String(reason);
    if (msg.includes("reading 'map'") || msg.includes("getTopViewerAttributes")) return;
    console.error('🚨 ESCUDO ACTIVADO:', reason);
});

server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
        console.error('⚠️ ATENCIÓN: TikDance ya está ejecutándose en segundo plano (Puerto 3000 ocupado).');
        process.exit(0);
    } else {
        console.error('❌ Error en el servidor HTTP:', err);
        process.exit(1);
    }
});

process.on('SIGINT',  () => { cleanupAllSessions(activeSessions); try { io.disconnectSockets(true); } catch (e) {} process.exit(0); });
process.on('SIGTERM', () => { cleanupAllSessions(activeSessions); try { io.disconnectSockets(true); } catch (e) {} process.exit(0); });

// ── Arranque ────────────────────────────────────────────────────
(async () => {
    try {
        await MasterDB.initMasterDB();
        rankingResetService.iniciarScheduler(io, activeSessions);
        const PORT = process.env.PORT || 3000;
        server.listen(PORT, '0.0.0.0', () => console.log(`🚀 TikDance Server activo en puerto ${PORT} (Instancia: ${INSTANCE_ID})`));
    } catch (err) {
        console.error('❌ Error iniciando el servidor:', err);
        process.exit(1);
    }
})();