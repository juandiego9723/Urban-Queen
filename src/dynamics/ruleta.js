const OPCIONES_DEFAULT = [
    { id: 'opt-1', texto: 'Baile Sorpresa', emoji: '💃', color: '#FF2A5F', peso: 1 },
    { id: 'opt-2', texto: 'Reto del Chat',  emoji: '🔥', color: '#7C3AED', peso: 1 },
    { id: 'opt-3', texto: 'Cantar 30 seg',  emoji: '🎤', color: '#00E5FF', peso: 1 },
    { id: 'opt-4', texto: 'Castigo Random', emoji: '😈', color: '#F59E0B', peso: 1 },
    { id: 'opt-5', texto: 'Saludo VIP',     emoji: '👑', color: '#10B981', peso: 1 },
    { id: 'opt-6', texto: '¡Se Salva!',     emoji: '🍀', color: '#3B82F6', peso: 1 }
];

const COLORES_PALETA = [
    '#FF2A5F', '#7C3AED', '#00E5FF', '#F59E0B',
    '#10B981', '#3B82F6', '#EC4899', '#8B5CF6',
    '#14B8A6', '#F97316', '#EF4444', '#6366F1'
];

const CONFIG_DEFAULT = {
    activo: true,
    titulo: '¡RULETA DE RETOS!',
    regalo: '',
    regaloPts: 0,
    maxRepeticiones: 5,
    duracionGiroSeg: 5,
    tiempoResultadoSeg: 4,
    sonidoActivo: true,
    modoActual: 'retos',
    opciones: OPCIONES_DEFAULT
};

function normalizarOpciones(rawOpciones) {
    if (!Array.isArray(rawOpciones) || rawOpciones.length === 0) {
        return OPCIONES_DEFAULT.map(o => ({ ...o }));
    }
    const limpias = rawOpciones
        .map((o, idx) => {
            if (!o || typeof o !== 'object') return null;
            const texto = String(o.texto || '').trim();
            if (!texto) return null;
            return {
                id: String(o.id || `opt-${idx + 1}`),
                texto: texto.slice(0, 48),
                emoji: String(o.emoji || '').trim().slice(0, 8),
                color: /^#[0-9A-Fa-f]{3,8}$/.test(String(o.color || '').trim())
                    ? String(o.color).trim()
                    : COLORES_PALETA[idx % COLORES_PALETA.length],
                peso: Math.min(100, Math.max(1, parseInt(o.peso) || 1))
            };
        })
        .filter(Boolean);

    if (limpias.length < 2) {
        return OPCIONES_DEFAULT.map(o => ({ ...o }));
    }
    return limpias.slice(0, 24);
}

function normalizarRuleta(raw, fallbackId = 'ruleta-1', fallbackNombre = 'Ruleta Principal') {
    const parsed = (raw && typeof raw === 'object') ? raw : {};
    const id = String(parsed.id || fallbackId).trim() || fallbackId;
    const nombre = String(parsed.nombre || fallbackNombre).trim().slice(0, 60) || fallbackNombre;
    const opcionesActuales = normalizarOpciones(parsed.opciones);
    const modoActual = parsed.modoActual === 'queens' ? 'queens' : 'retos';
    const presetsRetos = parsed.presetsRetos
        ? normalizarOpciones(parsed.presetsRetos)
        : (modoActual !== 'queens' ? opcionesActuales.map(o => ({ ...o })) : OPCIONES_DEFAULT.map(o => ({ ...o })));

    return {
        ...CONFIG_DEFAULT,
        id,
        nombre,
        activo: parsed.activo !== false,
        titulo: String(parsed.titulo || CONFIG_DEFAULT.titulo).trim().slice(0, 80) || CONFIG_DEFAULT.titulo,
        regalo: String(parsed.regalo || '').trim(),
        regaloPts: Math.max(0, parseInt(parsed.regaloPts) || 0),
        maxRepeticiones: Math.min(20, Math.max(1, parseInt(parsed.maxRepeticiones) || CONFIG_DEFAULT.maxRepeticiones)),
        duracionGiroSeg: Math.min(15, Math.max(2, parseFloat(parsed.duracionGiroSeg) || CONFIG_DEFAULT.duracionGiroSeg)),
        tiempoResultadoSeg: Math.min(15, Math.max(2, parseFloat(parsed.tiempoResultadoSeg) || CONFIG_DEFAULT.tiempoResultadoSeg)),
        sonidoActivo: parsed.sonidoActivo !== false,
        modoActual,
        opciones: opcionesActuales,
        presetsRetos
    };
}

function elegirIndicePonderado(opciones) {
    if (!Array.isArray(opciones) || opciones.length === 0) return 0;
    const totalPeso = opciones.reduce((acc, o) => acc + Math.max(1, parseInt(o.peso) || 1), 0);
    let r = Math.random() * totalPeso;
    for (let i = 0; i < opciones.length; i++) {
        const p = Math.max(1, parseInt(opciones[i].peso) || 1);
        if (r < p) return i;
        r -= p;
    }
    return opciones.length - 1;
}

function setupRuletaDynamics(app, io, requireSession, activeSessions) {
    function leerStore(session) {
        try {
            const rawListas = session && session.db ? session.db.getConfigVal('ruleta_listas') : null;
            if (rawListas) {
                const parsed = JSON.parse(rawListas);
                if (parsed && Array.isArray(parsed.listas) && parsed.listas.length > 0) {
                    const vistos = new Set();
                    const listas = parsed.listas
                        .map((item, idx) => {
                            const r = normalizarRuleta(item, `ruleta-${idx + 1}`, idx === 0 ? 'Ruleta Principal' : `Ruleta ${idx + 1}`);
                            if (vistos.has(r.id)) r.id = `ruleta-${Date.now()}-${idx + 1}`;
                            vistos.add(r.id);
                            return r;
                        })
                        .slice(0, 50);
                    const activaId = listas.some(r => r.id === parsed.activaId) ? parsed.activaId : listas[0].id;
                    return { activaId, listas };
                }
            }
        } catch (e) {
            console.error('Error leyendo ruleta_listas, intentando recuperar ruleta_config:', e.message);
        }

        // Migración transparente desde ruleta_config (formato anterior de una sola ruleta)
        // Nunca borra la ruleta existente: la conserva intacta como "Ruleta Principal"
        try {
            const rawLegacy = session && session.db ? session.db.getConfigVal('ruleta_config') : null;
            const parsedLegacy = rawLegacy ? JSON.parse(rawLegacy) : {};
            const principal = normalizarRuleta(parsedLegacy, 'ruleta-1', 'Ruleta Principal');
            return { activaId: principal.id, listas: [principal] };
        } catch (e) {
            const principal = normalizarRuleta({}, 'ruleta-1', 'Ruleta Principal');
            return { activaId: principal.id, listas: [principal] };
        }
    }

    async function guardarStore(session, store) {
        if (!session || !session.db) return;
        const listas = (Array.isArray(store.listas) && store.listas.length > 0)
            ? store.listas.map((r, idx) => normalizarRuleta(r, `ruleta-${idx + 1}`, `Ruleta ${idx + 1}`))
            : [normalizarRuleta({}, 'ruleta-1', 'Ruleta Principal')];
        const activaId = listas.some(r => r.id === store.activaId) ? store.activaId : listas[0].id;
        const limpio = { activaId, listas };
        const activa = listas.find(r => r.id === activaId) || listas[0];
        await session.db.setConfigVal('ruleta_listas', JSON.stringify(limpio));
        // Mantener sincronizada la clave legacy con la ruleta activa
        await session.db.setConfigVal('ruleta_config', JSON.stringify(activa));
        return limpio;
    }

    function serializarStoreRespuesta(store) {
        return {
            activaId: store.activaId,
            listas: store.listas.map(r => ({
                ...r,
                activa: r.id === store.activaId
            }))
        };
    }

    function leerConfig(session, ruletaId = null) {
        const store = leerStore(session);
        if (ruletaId) {
            const encontrada = store.listas.find(r => String(r.id) === String(ruletaId));
            if (encontrada) return encontrada;
        }
        return store.listas.find(r => r.id === store.activaId) || store.listas[0];
    }

    function estadoSesion(session) {
        if (!session.ruleta) {
            session.ruleta = {
                cola: [],
                actual: null,
                timerFinGiro: null,
                timerSiguiente: null,
                seq: 0,
                ultimoResultado: null,
                historial: []
            };
        }
        return session.ruleta;
    }

    function emitirEstado(username) {
        const session = activeSessions[username];
        if (!session) return;
        const st = estadoSesion(session);
        io.to(username).emit('ruletaEstado', {
            actual: st.actual,
            pendientes: st.cola.length,
            ultimoResultado: st.ultimoResultado,
            historial: st.historial.slice(0, 8)
        });
    }

    function coincideRegalo(config, giftName, giftId) {
        const objetivo = String(config.regalo || '').trim().toLowerCase();
        if (!objetivo) return false;
        const nombre = String(giftName || '').trim().toLowerCase();
        const gid = giftId ? String(giftId).trim() : '';
        return (nombre && nombre === objetivo) ||
            (gid && (gid === objetivo || `id:${gid}` === objetivo));
    }

    function lanzarSiguiente(username) {
        const session = activeSessions[username];
        if (!session) return;
        const st = estadoSesion(session);
        if (st.actual || st.cola.length === 0) {
            emitirEstado(username);
            return;
        }

        const item = st.cola.shift();
        const config = leerConfig(session, item.ruletaId || null);
        const opciones = config.opciones;
        const ganadorIndex = (typeof item.forzarIndex === 'number' && item.forzarIndex >= 0 && item.forzarIndex < opciones.length)
            ? item.forzarIndex
            : elegirIndicePonderado(opciones);
        const ganador = opciones[ganadorIndex] || opciones[0];

        const duracionGiroMs = Math.round((parseFloat(config.duracionGiroSeg) || 5) * 1000);
        const tiempoResultadoMs = Math.round((parseFloat(config.tiempoResultadoSeg) || 4) * 1000);

        // Offset aleatorio dentro del segmento ganador (-32% a +32% del arco) para que se vea natural
        const offsetSegmento = (Math.random() * 0.64) - 0.32;
        const vueltasExtras = 6 + Math.floor(Math.random() * 3); // 6 a 8 vueltas completas

        st.actual = {
            id: item.id,
            ruletaId: config.id,
            ruletaNombre: config.nombre,
            viewer: item.viewer || '',
            avatar: item.avatar || '',
            giftName: item.giftName || config.regalo || '',
            giftImg: item.giftImg || '',
            puntos: item.puntos || config.regaloPts || 0,
            titulo: config.titulo,
            sonidoActivo: config.sonidoActivo,
            opciones,
            ganadorIndex,
            ganador,
            vueltasExtras,
            offsetSegmento,
            duracionGiroMs,
            tiempoResultadoMs,
            pendientes: st.cola.length,
            timestamp: Date.now()
        };

        io.to(username).emit('ruletaGirar', st.actual);
        emitirEstado(username);

        clearTimeout(st.timerFinGiro);
        clearTimeout(st.timerSiguiente);

        // Cuando la rueda termina de girar y revela el ganador
        st.timerFinGiro = setTimeout(() => {
            if (!st.actual || st.actual.id !== item.id) return;
            const resObj = {
                id: item.id,
                ruletaId: config.id,
                ruletaNombre: config.nombre,
                viewer: st.actual.viewer,
                avatar: st.actual.avatar,
                ganadorIndex,
                ganador,
                timestamp: Date.now()
            };
            st.ultimoResultado = resObj;
            st.historial.unshift(resObj);
            if (st.historial.length > 15) st.historial.length = 15;
            io.to(username).emit('ruletaResultado', resObj);
            emitirEstado(username);
        }, duracionGiroMs);

        // Cuando termina el tiempo de exposición del resultado + margen de salida
        const cicloTotalMs = duracionGiroMs + tiempoResultadoMs + 750;
        st.timerSiguiente = setTimeout(() => {
            if (st.actual && st.actual.id === item.id) {
                st.actual = null;
            }
            lanzarSiguiente(username);
        }, cicloTotalMs);
    }

    function encolar(username, datos, cantidad) {
        const session = activeSessions[username];
        if (!session) return 0;
        const config = leerConfig(session, datos.ruletaId || null);
        const st = estadoSesion(session);
        const tope = Math.max(1, parseInt(config.maxRepeticiones) || 1);
        const n = Math.min(Math.max(1, parseInt(cantidad) || 1), tope);

        for (let i = 0; i < n; i++) {
            st.seq++;
            st.cola.push({
                id: `ruleta-${Date.now()}-${st.seq}`,
                ruletaId: config.id,
                viewer: datos.viewer || '',
                avatar: datos.avatar || '',
                giftName: datos.giftName || '',
                giftImg: datos.giftImg || '',
                puntos: parseInt(datos.puntos) || 0,
                forzarIndex: typeof datos.forzarIndex === 'number' ? datos.forzarIndex : null
            });
        }
        lanzarSiguiente(username);
        return n;
    }

    function limpiarColaYEscena(username) {
        const session = activeSessions[username];
        if (!session) return;
        const st = estadoSesion(session);
        clearTimeout(st.timerFinGiro);
        clearTimeout(st.timerSiguiente);
        st.cola = [];
        st.actual = null;
        io.to(username).emit('ruletaLimpiar');
        emitirEstado(username);
    }

    // Llamado desde pointsProcessor por cada regalo recibido en TikTok Live
    function onGift(username, { giftName, giftId, viewer, avatar, repeat, giftImg, diamondUnit }) {
        const session = activeSessions[username];
        if (!session) return;
        const config = leerConfig(session);
        if (!config.activo || !coincideRegalo(config, giftName, giftId)) return;
        encolar(username, { ruletaId: config.id, viewer, avatar, giftName, giftImg, puntos: diamondUnit }, repeat);
    }

    // ── Rutas API de Listas de Ruletas (Multi-Ruleta) ──
    app.get('/api/ruleta/listas', requireSession, (req, res) => {
        const store = leerStore(req.userSession);
        res.json(serializarStoreRespuesta(store));
    });

    app.post('/api/ruleta/listas/crear', requireSession, async (req, res) => {
        const s = req.userSession;
        const body = req.body || {};
        const nombre = String(body.nombre || req.query.nombre || '').trim().slice(0, 60);
        if (!nombre) return res.status(400).send('Falta el nombre de la ruleta');
        const store = leerStore(s);
        if (store.listas.length >= 50) return res.status(400).send('Límite máximo de 50 ruletas alcanzado');

        const nuevoId = `ruleta-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        const nueva = normalizarRuleta({
            id: nuevoId,
            nombre,
            titulo: String(body.titulo || `¡${nombre.toUpperCase()}!`).trim(),
            opciones: OPCIONES_DEFAULT.map(o => ({ ...o })),
            presetsRetos: OPCIONES_DEFAULT.map(o => ({ ...o }))
        }, nuevoId, nombre);

        store.listas.push(nueva);
        const guardado = await guardarStore(s, store);
        res.json({
            status: 'OK',
            creada: { ...nueva, activa: nueva.id === guardado.activaId },
            ...serializarStoreRespuesta(guardado)
        });
    });

    app.post('/api/ruleta/listas/duplicar', requireSession, async (req, res) => {
        const s = req.userSession;
        const body = req.body || {};
        const origenId = String(body.id || req.query.id || '').trim();
        const store = leerStore(s);
        if (store.listas.length >= 50) return res.status(400).send('Límite máximo de 50 ruletas alcanzado');
        const origen = store.listas.find(r => r.id === origenId) || leerConfig(s);
        if (!origen) return res.status(404).send('Ruleta origen no encontrada');

        const nombre = String(body.nombre || `${origen.nombre} (copia)`).trim().slice(0, 60) || `${origen.nombre} (copia)`;
        const nuevoId = `ruleta-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        const copia = normalizarRuleta({
            ...origen,
            id: nuevoId,
            nombre,
            opciones: origen.opciones.map(o => ({ ...o })),
            presetsRetos: (origen.presetsRetos || origen.opciones).map(o => ({ ...o }))
        }, nuevoId, nombre);

        store.listas.push(copia);
        const guardado = await guardarStore(s, store);
        res.json({
            status: 'OK',
            creada: { ...copia, activa: copia.id === guardado.activaId },
            ...serializarStoreRespuesta(guardado)
        });
    });

    app.post('/api/ruleta/listas/renombrar', requireSession, async (req, res) => {
        const s = req.userSession;
        const body = req.body || {};
        const id = String(body.id || req.query.id || '').trim();
        const nombre = String(body.nombre || req.query.nombre || '').trim().slice(0, 60);
        if (!id || !nombre) return res.status(400).send('Faltan datos para renombrar');
        const store = leerStore(s);
        const target = store.listas.find(r => r.id === id);
        if (!target) return res.status(404).send('Ruleta no encontrada');

        target.nombre = nombre;
        const guardado = await guardarStore(s, store);
        res.json({ status: 'OK', ...serializarStoreRespuesta(guardado) });
    });

    app.post('/api/ruleta/listas/activar', requireSession, async (req, res) => {
        const s = req.userSession;
        const body = req.body || {};
        const id = String(body.id || req.query.id || '').trim();
        const store = leerStore(s);
        const target = store.listas.find(r => r.id === id);
        if (!target) return res.status(404).send('Ruleta no encontrada');

        store.activaId = target.id;
        const guardado = await guardarStore(s, store);
        const activa = guardado.listas.find(r => r.id === guardado.activaId) || guardado.listas[0];
        io.to(req.username).emit('ruletaConfigActualizada', activa);
        res.json({ status: 'OK', config: activa, ...serializarStoreRespuesta(guardado) });
    });

    app.post('/api/ruleta/listas/eliminar', requireSession, async (req, res) => {
        const s = req.userSession;
        const body = req.body || {};
        const id = String(body.id || req.query.id || '').trim();
        const store = leerStore(s);
        if (store.listas.length <= 1) {
            return res.status(400).send('No puedes eliminar la única ruleta existente');
        }
        const idx = store.listas.findIndex(r => r.id === id);
        if (idx === -1) return res.status(404).send('Ruleta no encontrada');

        const eraActiva = store.activaId === id;
        store.listas.splice(idx, 1);
        if (eraActiva) {
            store.activaId = store.listas[0].id;
        }
        const guardado = await guardarStore(s, store);
        if (eraActiva) {
            const nuevaActiva = guardado.listas.find(r => r.id === guardado.activaId) || guardado.listas[0];
            io.to(req.username).emit('ruletaConfigActualizada', nuevaActiva);
        }
        res.json({ status: 'OK', ...serializarStoreRespuesta(guardado) });
    });

    // ── Rutas API de Configuración y Control ──
    app.get('/api/ruleta/config', requireSession, (req, res) => {
        const id = req.query.id ? String(req.query.id).trim() : null;
        res.json(leerConfig(req.userSession, id));
    });

    app.post('/api/ruleta/config', requireSession, async (req, res) => {
        const s = req.userSession;
        const body = req.body || {};
        const store = leerStore(s);
        const targetId = String(body.id || req.query.id || store.activaId).trim();
        const idx = store.listas.findIndex(r => r.id === targetId);
        const prev = idx >= 0 ? store.listas[idx] : (store.listas.find(r => r.id === store.activaId) || store.listas[0]);

        const modoActual = body.modoActual === 'queens' ? 'queens' : (body.modoActual === 'retos' ? 'retos' : prev.modoActual);
        const opciones = normalizarOpciones(body.opciones !== undefined ? body.opciones : prev.opciones);
        const presetsRetos = body.presetsRetos !== undefined
            ? normalizarOpciones(body.presetsRetos)
            : (modoActual === 'retos' ? opciones.map(o => ({ ...o })) : prev.presetsRetos);

        const config = normalizarRuleta({
            ...prev,
            id: prev.id,
            nombre: body.nombre !== undefined ? String(body.nombre).trim() || prev.nombre : prev.nombre,
            activo: body.activo !== false,
            titulo: String(body.titulo !== undefined ? body.titulo : prev.titulo).trim() || CONFIG_DEFAULT.titulo,
            regalo: String(body.regalo !== undefined ? body.regalo : prev.regalo).trim(),
            regaloPts: Math.max(0, parseInt(body.regaloPts !== undefined ? body.regaloPts : prev.regaloPts) || 0),
            maxRepeticiones: Math.min(20, Math.max(1, parseInt(body.maxRepeticiones) || prev.maxRepeticiones || CONFIG_DEFAULT.maxRepeticiones)),
            duracionGiroSeg: Math.min(15, Math.max(2, parseFloat(body.duracionGiroSeg) || prev.duracionGiroSeg || CONFIG_DEFAULT.duracionGiroSeg)),
            tiempoResultadoSeg: Math.min(15, Math.max(2, parseFloat(body.tiempoResultadoSeg) || prev.tiempoResultadoSeg || CONFIG_DEFAULT.tiempoResultadoSeg)),
            sonidoActivo: body.sonidoActivo !== false,
            modoActual,
            opciones,
            presetsRetos
        }, prev.id, prev.nombre);

        if (idx >= 0) {
            store.listas[idx] = config;
        } else {
            store.listas[0] = config;
        }

        const guardado = await guardarStore(s, store);
        if (config.id === guardado.activaId) {
            io.to(req.username).emit('ruletaConfigActualizada', config);
        }
        res.json({ status: 'OK', config, ...serializarStoreRespuesta(guardado) });
    });

    app.get('/api/ruleta/estado', requireSession, (req, res) => {
        const st = estadoSesion(req.userSession);
        res.json({
            actual: st.actual,
            pendientes: st.cola.length,
            ultimoResultado: st.ultimoResultado,
            historial: st.historial.slice(0, 8)
        });
    });

    app.all('/ruleta/girar', requireSession, (req, res) => {
        const body = req.body || {};
        const viewer = String(req.query.viewer || body.viewer || '').trim();
        const ruletaId = String(req.query.id || body.id || '').trim() || null;
        const cantidad = parseInt(req.query.n || body.n) || 1;
        const rawIndex = req.query.index !== undefined ? req.query.index : body.index;
        const forzarIndex = (rawIndex !== undefined && rawIndex !== '' && !isNaN(parseInt(rawIndex)))
            ? parseInt(rawIndex)
            : null;

        const n = encolar(req.username, {
            ruletaId,
            viewer: viewer || '',
            avatar: '',
            forzarIndex
        }, cantidad);
        res.json({ status: 'OK', encolados: n });
    });

    app.all('/ruleta/limpiar', requireSession, (req, res) => {
        limpiarColaYEscena(req.username);
        res.json({ status: 'OK' });
    });

    return { onGift, leerConfig, leerStore };
}

module.exports = setupRuletaDynamics;
