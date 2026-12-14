const { uploadBase64Image } = require('../services/storageService');

const REGALOS_DEFAULT = [
    { slot: 0, nombre: 'Rose',   giftId: '5655', img: '/regalos/Rosa.png',   diamantes: 1 },
    { slot: 1, nombre: 'Corgi',  giftId: '8701', img: '/regalos/Corgi.png',  diamantes: 299 },
    { slot: 2, nombre: 'Galaxy', giftId: '8913', img: '/regalos/Galaxy.png', diamantes: 1000 }
];

const OPCIONES_PAIS_DEFAULT = [
    { slot: 0, pais: 'Guatemala', img: '' },
    { slot: 1, pais: 'Colombia',  img: '' },
    { slot: 2, pais: 'Portugal',  img: '' }
];

const MAPA_IMAGEN_REGALO_FALLBACK = {
    'rose': '/regalos/Rosa.png',
    'rosa': '/regalos/Rosa.png',
    'rosa 10': '/regalos/Rosa 10.png',
    'corgi': '/regalos/Corgi.png',
    'galaxy': '/regalos/Galaxy.png',
    'galaxia': '/regalos/Galaxy.png',
    'tiktok': '/regalos/tiktok.png',
    'gg': '/regalos/GG.png',
    'heart': '/regalos/corazon.png',
    'corazon': '/regalos/corazon.png',
    'corazón': '/regalos/corazon.png',
    'finger heart': '/regalos/Hand Hearts.png',
    'hand heart': '/regalos/Hand Hearts.png',
    'sunglasses': '/regalos/gafas verdes.png',
    'gafas': '/regalos/gafas verdes.png',
    'gafas verdes': '/regalos/gafas verdes.png',
    'cap': '/regalos/gorra.png',
    'gorra': '/regalos/gorra.png',
    'crown': '/regalos/corona.png',
    'corona': '/regalos/corona.png',
    'doughnut': '/regalos/dona.png',
    'dona': '/regalos/dona.png',
    'diamond gun': '/regalos/Diamond Gun.png',
    'tiktok universe': '/regalos/TikTok Universe.png'
};

const ALIAS_REGALOS = {
    'rosa': 'rose',
    'rose': 'rosa',
    'white rose': 'rosa blanca',
    'rosa blanca': 'white rose',
    'galaxia': 'galaxy',
    'galaxy': 'galaxia',
    'corazón': 'heart',
    'corazon': 'heart',
    'heart': 'corazon',
    'gafas': 'sunglasses',
    'gafas verdes': 'sunglasses',
    'sunglasses': 'gafas verdes',
    'gorra': 'cap',
    'cap': 'gorra',
    'corona': 'crown',
    'crown': 'corona',
    'helado': 'ice cream cone',
    'ice cream cone': 'helado',
    'dona': 'doughnut',
    'doughnut': 'dona',
    'pastel': 'cake',
    'cake': 'pastel',
    'león': 'lion',
    'leon': 'lion',
    'lion': 'leon',
    'avión': 'airplane',
    'avion': 'airplane',
    'airplane': 'avion'
};

function normalizarImagenUrl(raw) {
    const val = String(raw || '').trim();
    if (!val) return '';
    if (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('/') || val.startsWith('data:image')) {
        return val;
    }
    return '/regalos/' + val;
}

function normalizarRegaloSlot(raw, idx) {
    const def = REGALOS_DEFAULT[idx] || REGALOS_DEFAULT[0];
    const obj = (raw && typeof raw === 'object') ? raw : {};
    const nombre = String(obj.nombre !== undefined ? obj.nombre : def.nombre).trim().slice(0, 60);
    const giftId = String(obj.giftId !== undefined ? obj.giftId : (nombre.toLowerCase() === def.nombre.toLowerCase() ? def.giftId : '')).trim().slice(0, 32);
    let img = normalizarImagenUrl(obj.img !== undefined ? obj.img : '');
    if (!img && nombre) {
        const fallback = MAPA_IMAGEN_REGALO_FALLBACK[nombre.toLowerCase()];
        if (fallback) img = fallback;
    }
    if (!img && nombre.toLowerCase() === def.nombre.toLowerCase()) {
        img = def.img;
    }
    const diamantesRaw = parseInt(obj.diamantes);
    const diamantes = (!isNaN(diamantesRaw) && diamantesRaw > 0)
        ? diamantesRaw
        : (nombre.toLowerCase() === def.nombre.toLowerCase() ? def.diamantes : 1);

    return {
        slot: idx,
        nombre: nombre || def.nombre,
        giftId,
        img,
        diamantes
    };
}

function normalizarOpcionesPais(rawOpciones) {
    const arr = Array.isArray(rawOpciones) ? rawOpciones : [];
    return [0, 1, 2].map(idx => {
        const def = OPCIONES_PAIS_DEFAULT[idx];
        const raw = arr[idx] && typeof arr[idx] === 'object' ? arr[idx] : {};
        return {
            slot: idx,
            pais: String(raw.pais !== undefined ? raw.pais : def.pais).trim().slice(0, 40) || def.pais,
            img: normalizarImagenUrl(raw.img || '')
        };
    });
}

function parseNumeroComentario(comment) {
    if (typeof comment !== 'string') return null;
    const clean = comment.trim();
    if (!clean) return null;
    // Acepta: "1", "#1", "No 1", "No. 1", "Num 1", "N° 1", "1 Alaska", "1!"
    // Evita falsos positivos como "1000" o "hola 2026"
    const match = clean.match(/^(?:#|no\.?|num\.?|n°\s*)?\s*(\d{1,2})(?=$|[\s.,!?:;\-\/]|[^\d])/i);
    if (!match) return null;
    const num = parseInt(match[1], 10);
    if (isNaN(num) || num < 1 || num > 99) return null;
    return num;
}

function coincideRegaloSlot(slotCfg, giftName, giftId, diamondUnit = 1) {
    if (!slotCfg) return false;
    const objetivoRaw = String(slotCfg.nombre || '').trim().toLowerCase();
    const objetivoId = String(slotCfg.giftId || '').trim();
    const nombre = String(giftName || '').trim().toLowerCase();
    const gid = giftId !== undefined && giftId !== null ? String(giftId).trim() : '';
    const diamonds = parseInt(diamondUnit) || 1;

    // 1. Coincidencia exacta por giftId
    if (gid && objetivoId && (gid === objetivoId || `id:${gid}` === objetivoId)) {
        return true;
    }

    if (!objetivoRaw || !nombre) return false;

    // 2. Coincidencia explícita con diamantes (ej. "rosa 10" vs "rose" de 1 diamante)
    const diamondPatterns = [
        `${nombre} ${diamonds}`,
        `${nombre} (${diamonds})`,
        `${nombre} (${diamonds} 💎)`,
        `${nombre} (${diamonds}💎)`,
        `${nombre} ${diamonds}💎`,
        `${nombre} ${diamonds} 💎`
    ];
    if (diamondPatterns.includes(objetivoRaw)) {
        return true;
    }

    // 3. Coincidencia exacta por nombre (case-insensitive)
    if (objetivoRaw === nombre) {
        // Evitar que "Rosa" (10 💎) haga match si el objetivo es explícitamente 1 diamante y existe otro slot
        return true;
    }

    // 4. Traducciones y alias comunes Español <-> Inglés
    const alias = ALIAS_REGALOS[nombre];
    if (alias) {
        const esRosa = (nombre === 'rosa' || nombre === 'rose');
        if (esRosa && diamonds > 1) {
            return false;
        }
        if (objetivoRaw === alias) {
            return true;
        }
    }

    return false;
}

function buscarSlotRegalo(regalos, giftName, giftId, diamondUnit = 1) {
    if (!Array.isArray(regalos)) return -1;
    // Priorizar coincidencia explícita con diamantes o ID antes que coincidencia general
    const gid = giftId !== undefined && giftId !== null ? String(giftId).trim() : '';
    if (gid) {
        for (let i = 0; i < regalos.length; i++) {
            const objId = String(regalos[i]?.giftId || '').trim();
            if (objId && (objId === gid || objId === `id:${gid}`)) return i;
        }
    }
    const nombre = String(giftName || '').trim().toLowerCase();
    const diamonds = parseInt(diamondUnit) || 1;
    if (nombre) {
        const pat = `${nombre} ${diamonds}`;
        for (let i = 0; i < regalos.length; i++) {
            const obj = String(regalos[i]?.nombre || '').trim().toLowerCase();
            if (obj === pat) return i;
        }
    }
    for (let i = 0; i < regalos.length; i++) {
        if (coincideRegaloSlot(regalos[i], giftName, giftId, diamondUnit)) {
            return i;
        }
    }
    return -1;
}

function setupElegirEquipoDynamics(app, io, requireSession, activeSessions) {

    function obtenerQueensActivas(session) {
        let queens = (session && Array.isArray(session.QUEENS) && session.QUEENS.length > 0) ? [...session.QUEENS] : [];
        if (queens.length === 0 && session && session.db && typeof session.db.getActiveQueenNames === 'function') {
            queens = session.db.getActiveQueenNames() || [];
            if (queens.length > 0) session.QUEENS = [...queens];
        }
        if (queens.length === 0 && session && session.db && typeof session.db.getAllQueensFull === 'function') {
            const all = session.db.getAllQueensFull() || [];
            queens = all.filter(q => q.activo).map(q => q.name);
            if (queens.length > 0) session.QUEENS = [...queens];
        }
        return queens;
    }

    function leerConfig(session) {
        let parsed = {};
        try {
            const raw = session && session.db ? session.db.getConfigVal('elegir_equipo_config') : null;
            if (raw) parsed = JSON.parse(raw) || {};
        } catch (e) {
            console.error('[ElegirEquipo] Error leyendo config:', e.message);
        }

        const regalos = [0, 1, 2].map(idx => normalizarRegaloSlot(parsed.regalos && parsed.regalos[idx], idx));
        const queensActivas = obtenerQueensActivas(session);

        const savedList = Array.isArray(parsed.participantes) ? parsed.participantes : [];
        const savedByLower = new Map();
        savedList.forEach(p => {
            if (p && p.nombre) {
                savedByLower.set(String(p.nombre).trim().toLowerCase(), p);
            }
        });

        const participantes = [];
        const usados = new Set();

        // 1. Mantener el orden guardado para bailarinas que siguen existiendo/activas
        const activasLower = new Set(queensActivas.map(q => q.trim().toLowerCase()));
        savedList.forEach(p => {
            if (!p || !p.nombre) return;
            const key = String(p.nombre).trim().toLowerCase();
            if (usados.has(key)) return;
            // Si hay queens cargadas en DB, omitir las que ya fueron eliminadas/desactivadas completamente si no están en activas
            if (activasLower.size > 0 && !activasLower.has(key)) return;
            const realName = queensActivas.find(q => q.trim().toLowerCase() === key) || String(p.nombre).trim();
            usados.add(key);
            participantes.push({
                nombre: realName,
                numero: parseInt(p.numero, 10) || 0,
                activa: p.activa !== false,
                opciones: normalizarOpcionesPais(p.opciones)
            });
        });

        // 2. Agregar bailarinas activas nuevas que aún no estaban en config
        queensActivas.forEach(q => {
            const key = q.trim().toLowerCase();
            if (usados.has(key)) return;
            usados.add(key);
            participantes.push({
                nombre: q,
                numero: 0,
                activa: true,
                opciones: normalizarOpcionesPais(null)
            });
        });

        // 3. Garantizar números válidos únicos (1..N)
        const numerosUsados = new Set();
        participantes.forEach(p => {
            if (p.numero >= 1 && p.numero <= 99 && !numerosUsados.has(p.numero)) {
                numerosUsados.add(p.numero);
            } else {
                p.numero = 0;
            }
        });
        let nextNum = 1;
        participantes.forEach(p => {
            if (!p.numero) {
                while (numerosUsados.has(nextNum)) nextNum++;
                p.numero = nextNum;
                numerosUsados.add(nextNum);
            }
        });

        // Ordenar por número ascendente
        participantes.sort((a, b) => a.numero - b.numero);

        return {
            activo: parsed.activo !== false,
            titulo: String(parsed.titulo || 'ELIGE SU CAMISETA').trim().slice(0, 80) || 'ELIGE SU CAMISETA',
            subtitulo: String(parsed.subtitulo !== undefined ? parsed.subtitulo : 'Comenta el # de tu bailarina + envía el regalo del país').trim().slice(0, 140),
            mostrarInstruccion: parsed.mostrarInstruccion !== false,
            duracionSeg: Math.max(0, Math.min(3600, parseInt(parsed.duracionSeg) || 0)),
            regalos,
            participantes
        };
    }

    function estadoSesion(session) {
        if (!session.elegirEquipo) {
            session.elegirEquipo = {
                estado: 'activo', // 'activo' | 'pausado' | 'finalizado'
                tiempoRestante: 0,
                usandoTimer: false,
                votos: {},          // { [nombre]: [pts0, pts1, pts2] }
                conteoRegalos: {},  // { [nombre]: [cnt0, cnt1, cnt2] }
                selecciones: {},    // { [viewerLower]: { numero, bailarina, viewer, avatar, ts } }
                sinSeleccion: [],   // últimos regalos de viewers sin #
                ultimoVoto: null
            };
        }
        return session.elegirEquipo;
    }

    function detenerIntervalo(session) {
        if (session && session.intervaloElegirEquipo) {
            clearInterval(session.intervaloElegirEquipo);
            session.intervaloElegirEquipo = null;
        }
    }

    function calcularLiderOpciones(votosArr) {
        const v = Array.isArray(votosArr) ? votosArr : [0, 0, 0];
        const max = Math.max(v[0] || 0, v[1] || 0, v[2] || 0);
        if (max <= 0) {
            return { liderSlot: -1, maxPuntos: 0, empate: false, totalPuntos: 0 };
        }
        const empatados = [];
        for (let i = 0; i < 3; i++) {
            if ((v[i] || 0) === max) empatados.push(i);
        }
        const total = (v[0] || 0) + (v[1] || 0) + (v[2] || 0);
        return {
            liderSlot: empatados.length === 1 ? empatados[0] : -1,
            empatados,
            maxPuntos: max,
            empate: empatados.length > 1,
            totalPuntos: total
        };
    }

    function contarVotantesPorBailarina(st) {
        const conteo = {};
        const sels = st.selecciones || {};
        Object.values(sels).forEach(s => {
            if (s && s.bailarina) {
                conteo[s.bailarina] = (conteo[s.bailarina] || 0) + 1;
            }
        });
        return conteo;
    }

    function construirEstadoCompleto(session) {
        const config = leerConfig(session);
        const st = estadoSesion(session);

        // Construir mapa de info visual de cada bailarina (avatar, color, apodo)
        const allQueensList = (session.db && typeof session.db.getAllQueensFull === 'function')
            ? (session.db.getAllQueensFull() || [])
            : [];
        const dbByLower = {};
        allQueensList.forEach(q => {
            if (q && q.name) dbByLower[q.name.trim().toLowerCase()] = q;
        });

        const votantesMap = contarVotantesPorBailarina(st);

        const participantesEnriquecidos = config.participantes.map(p => {
            const key = p.nombre.trim().toLowerCase();
            const eq = (session.equipos && session.equipos[p.nombre]) || {};
            const dbQ = dbByLower[key] || {};

            if (!Array.isArray(st.votos[p.nombre])) {
                st.votos[p.nombre] = [0, 0, 0];
            }
            if (!Array.isArray(st.conteoRegalos[p.nombre])) {
                st.conteoRegalos[p.nombre] = [0, 0, 0];
            }

            const votos = st.votos[p.nombre];
            const conteo = st.conteoRegalos[p.nombre];
            const res = calcularLiderOpciones(votos);
            const displayName = eq.nombre || ((dbQ.apodo && dbQ.apodo.trim()) ? dbQ.apodo.trim().toUpperCase() : p.nombre.toUpperCase());

            return {
                nombre: p.nombre,
                displayName,
                numero: p.numero,
                activa: p.activa,
                color: eq.color || dbQ.color || '#FF2A5F',
                avatar_img: eq.avatar_img || dbQ.avatar_img || '',
                votantes: votantesMap[p.nombre] || 0,
                votos: [...votos],
                conteoRegalos: [...conteo],
                totalPuntos: res.totalPuntos,
                liderSlot: res.liderSlot,
                empate: res.empate,
                empatados: res.empatados || [],
                opciones: p.opciones.map((op, idx) => ({
                    slot: idx,
                    pais: op.pais,
                    img: op.img,
                    puntos: votos[idx] || 0,
                    regalos: conteo[idx] || 0,
                    porcentaje: res.totalPuntos > 0 ? Math.round(((votos[idx] || 0) / res.totalPuntos) * 100) : 0
                }))
            };
        });

        const seleccionesRecientes = Object.values(st.selecciones || {})
            .sort((a, b) => (b.ts || 0) - (a.ts || 0))
            .slice(0, 15);

        return {
            activo: config.activo,
            titulo: config.titulo,
            subtitulo: config.subtitulo,
            mostrarInstruccion: config.mostrarInstruccion,
            duracionSeg: config.duracionSeg,
            estado: st.estado,
            tiempoRestante: st.tiempoRestante,
            usandoTimer: st.usandoTimer,
            regalos: config.regalos,
            participantes: participantesEnriquecidos,
            totalSelecciones: Object.keys(st.selecciones || {}).length,
            seleccionesRecientes,
            sinSeleccion: (st.sinSeleccion || []).slice(0, 8),
            ultimoVoto: st.ultimoVoto
        };
    }

    function emitirEstado(username) {
        const session = activeSessions[username];
        if (!session) return null;
        const payload = construirEstadoCompleto(session);
        io.to(username).emit('elegirEquipoEstado', payload);
        return payload;
    }

    function finalizarRonda(username) {
        const session = activeSessions[username];
        if (!session) return null;
        const st = estadoSesion(session);
        detenerIntervalo(session);
        st.estado = 'finalizado';
        const payload = construirEstadoCompleto(session);
        const ganadores = payload.participantes
            .filter(p => p.activa)
            .map(p => ({
                nombre: p.nombre,
                displayName: p.displayName,
                numero: p.numero,
                liderSlot: p.liderSlot,
                empate: p.empate,
                paisGanador: p.liderSlot >= 0 ? p.opciones[p.liderSlot].pais : null,
                imgGanador: p.liderSlot >= 0 ? p.opciones[p.liderSlot].img : '',
                puntos: p.liderSlot >= 0 ? p.votos[p.liderSlot] : 0
            }));
        io.to(username).emit('elegirEquipoFin', { ganadores, estado: payload });
        io.to(username).emit('elegirEquipoEstado', payload);
        return payload;
    }

    function arrancarTimer(username) {
        const session = activeSessions[username];
        if (!session) return;
        detenerIntervalo(session);
        const st = estadoSesion(session);
        if (!st.usandoTimer || st.tiempoRestante <= 0) return;

        session.intervaloElegirEquipo = setInterval(() => {
            const s = activeSessions[username];
            if (!s || !s.elegirEquipo || s.elegirEquipo.estado !== 'activo') {
                detenerIntervalo(s || session);
                return;
            }
            s.elegirEquipo.tiempoRestante = Math.max(0, s.elegirEquipo.tiempoRestante - 1);
            io.to(username).emit('elegirEquipoTick', {
                tiempoRestante: s.elegirEquipo.tiempoRestante,
                usandoTimer: true,
                estado: s.elegirEquipo.estado
            });
            if (s.elegirEquipo.tiempoRestante <= 0) {
                finalizarRonda(username);
            }
        }, 1000);
    }

    // ── Handler de Comentarios del Chat de TikTok ──────────────────
    function onChat(username, { viewer, comment, avatar }) {
        const session = activeSessions[username];
        if (!session) return false;
        const config = leerConfig(session);
        const st = estadoSesion(session);
        if (!config.activo || st.estado !== 'activo') return false;

        const cleanViewer = String(viewer || '').trim();
        if (!cleanViewer) return false;

        const num = parseNumeroComentario(comment);
        if (num === null) return false;

        const target = config.participantes.find(p => p.activa && p.numero === num);
        if (!target) return false;

        const viewerKey = cleanViewer.toLowerCase();
        st.selecciones[viewerKey] = {
            numero: target.numero,
            bailarina: target.nombre,
            viewer: cleanViewer,
            avatar: avatar || '',
            ts: Date.now()
        };

        const votantesMap = contarVotantesPorBailarina(st);
        io.to(username).emit('elegirEquipoSeleccion', {
            viewer: cleanViewer,
            avatar: avatar || '',
            numero: target.numero,
            bailarina: target.nombre,
            votantes: votantesMap[target.nombre] || 0,
            votantesPorBailarina: votantesMap,
            totalSelecciones: Object.keys(st.selecciones).length
        });

        return true;
    }

    // ── Handler de Regalos de TikTok ───────────────────────────────
    function onGift(username, { giftName, giftId, viewer, avatar, repeat, giftImg, diamondUnit, coins }) {
        const session = activeSessions[username];
        if (!session) return false;
        const config = leerConfig(session);
        const st = estadoSesion(session);
        if (!config.activo || st.estado !== 'activo') return false;

        const slotIdx = buscarSlotRegalo(config.regalos, giftName, giftId, diamondUnit);
        if (slotIdx < 0 || slotIdx > 2) return false;

        const cleanViewer = String(viewer || '').trim();
        const viewerKey = cleanViewer.toLowerCase();
        const seleccion = viewerKey ? st.selecciones[viewerKey] : null;

        // Validar que el viewer haya comentado un número y la bailarina siga activa
        const participante = seleccion
            ? config.participantes.find(p => p.activa && p.nombre === seleccion.bailarina)
            : null;

        const deltaRepeat = Math.max(1, parseInt(repeat) || 1);
        const unitDiamonds = Math.max(1, parseInt(diamondUnit) || parseInt(config.regalos[slotIdx]?.diamantes) || 1);
        const puntos = (typeof coins === 'number' && coins > 0) ? Math.round(coins) : (unitDiamonds * deltaRepeat);

        if (!participante) {
            // El espectador envió uno de los 3 regalos sin haber comentado primero el número
            const aviso = {
                viewer: cleanViewer || 'Anónimo',
                avatar: avatar || '',
                giftName: giftName || config.regalos[slotIdx].nombre,
                slot: slotIdx,
                puntos,
                ts: Date.now()
            };
            st.sinSeleccion.unshift(aviso);
            if (st.sinSeleccion.length > 10) st.sinSeleccion.length = 10;
            io.to(username).emit('elegirEquipoSinSeleccion', aviso);
            return false;
        }

        if (!Array.isArray(st.votos[participante.nombre])) {
            st.votos[participante.nombre] = [0, 0, 0];
        }
        if (!Array.isArray(st.conteoRegalos[participante.nombre])) {
            st.conteoRegalos[participante.nombre] = [0, 0, 0];
        }

        st.votos[participante.nombre][slotIdx] += puntos;
        st.conteoRegalos[participante.nombre][slotIdx] += deltaRepeat;

        const opcion = participante.opciones[slotIdx] || OPCIONES_PAIS_DEFAULT[slotIdx];
        const votoEvento = {
            bailarina: participante.nombre,
            numero: participante.numero,
            slot: slotIdx,
            pais: opcion.pais,
            paisImg: opcion.img,
            puntos,
            regalos: deltaRepeat,
            totalSlotPuntos: st.votos[participante.nombre][slotIdx],
            viewer: cleanViewer,
            avatar: avatar || '',
            giftName: giftName || config.regalos[slotIdx].nombre,
            giftImg: giftImg || config.regalos[slotIdx].img || '',
            ts: Date.now()
        };
        st.ultimoVoto = votoEvento;

        const payload = construirEstadoCompleto(session);
        io.to(username).emit('elegirEquipoVoto', votoEvento);
        io.to(username).emit('elegirEquipoEstado', payload);
        return true;
    }

    // ── Rutas REST API ─────────────────────────────────────────────

    app.get('/api/elegir-equipo/estado', requireSession, async (req, res) => {
        const s = req.userSession;
        if (s.db && (!s.QUEENS || s.QUEENS.length === 0)) {
            try { await s.db.cargarCache(); } catch (e) {}
        }
        res.json(construirEstadoCompleto(s));
    });

    app.post('/api/elegir-equipo/subir-imagen', requireSession, async (req, res) => {
        try {
            const { imagen, nombre } = req.body || {};
            if (!imagen || typeof imagen !== 'string') {
                return res.status(400).json({ error: 'Falta imagen' });
            }
            const url = await uploadBase64Image(imagen, {
                folder: 'elegir-equipo',
                prefix: `pais_${req.username}_${nombre || 'opt'}`
            });
            res.json({ status: 'OK', url });
        } catch (e) {
            console.error('[ElegirEquipo] Error subiendo imagen:', e);
            res.status(500).json({ error: e.message || 'Error subiendo imagen' });
        }
    });

    app.post('/api/elegir-equipo/config', requireSession, async (req, res) => {
        try {
            const s = req.userSession;
            const body = req.body || {};
            const actual = leerConfig(s);

            // Normalizar los 3 regalos globales
            const regalosRaw = Array.isArray(body.regalos) ? body.regalos : actual.regalos;
            const regalos = [0, 1, 2].map(idx => normalizarRegaloSlot(regalosRaw[idx], idx));

            // Normalizar participantes y subir imágenes base64 si vienen incrustadas
            const rawParts = Array.isArray(body.participantes) ? body.participantes : actual.participantes;
            const participantes = [];
            for (let i = 0; i < rawParts.length; i++) {
                const p = rawParts[i];
                if (!p || !p.nombre) continue;
                const opcionesRaw = Array.isArray(p.opciones) ? p.opciones : [];
                const opciones = [];
                for (let slot = 0; slot < 3; slot++) {
                    const op = opcionesRaw[slot] || {};
                    const def = OPCIONES_PAIS_DEFAULT[slot];
                    let imgFinal = String(op.img || '').trim();
                    if (imgFinal.startsWith('data:image')) {
                        imgFinal = await uploadBase64Image(imgFinal, {
                            folder: 'elegir-equipo',
                            prefix: `pais_${req.username}_${p.nombre}_${slot + 1}`
                        });
                    } else {
                        imgFinal = normalizarImagenUrl(imgFinal);
                    }
                    opciones.push({
                        slot,
                        pais: String(op.pais !== undefined ? op.pais : def.pais).trim().slice(0, 40) || def.pais,
                        img: imgFinal
                    });
                }
                participantes.push({
                    nombre: String(p.nombre).trim(),
                    numero: Math.max(1, Math.min(99, parseInt(p.numero, 10) || (i + 1))),
                    activa: p.activa !== false,
                    opciones
                });
            }

            const nuevaConfig = {
                activo: body.activo !== undefined ? !!body.activo : actual.activo,
                titulo: String(body.titulo !== undefined ? body.titulo : actual.titulo).trim().slice(0, 80) || 'ELIGE SU CAMISETA',
                subtitulo: String(body.subtitulo !== undefined ? body.subtitulo : actual.subtitulo).trim().slice(0, 140),
                mostrarInstruccion: body.mostrarInstruccion !== undefined ? !!body.mostrarInstruccion : actual.mostrarInstruccion,
                duracionSeg: Math.max(0, Math.min(3600, parseInt(body.duracionSeg !== undefined ? body.duracionSeg : actual.duracionSeg) || 0)),
                regalos,
                participantes
            };

            await s.db.setConfigVal('elegir_equipo_config', JSON.stringify(nuevaConfig));
            const payload = emitirEstado(req.username);
            res.json({ status: 'OK', estado: payload });
        } catch (e) {
            console.error('[ElegirEquipo] Error guardando config:', e);
            res.status(500).json({ error: e.message || 'Error guardando configuración' });
        }
    });

    app.post('/api/elegir-equipo/iniciar', requireSession, async (req, res) => {
        const s = req.userSession;
        const body = req.body || {};
        const config = leerConfig(s);
        const st = estadoSesion(s);

        const duracionReq = body.duracionSeg !== undefined ? parseInt(body.duracionSeg) : null;
        const reanudar = body.reanudar === true;

        detenerIntervalo(s);

        if (reanudar && st.estado === 'pausado') {
            st.estado = 'activo';
            if (st.usandoTimer && st.tiempoRestante > 0) {
                arrancarTimer(req.username);
            }
        } else {
            const seg = (duracionReq !== null && !isNaN(duracionReq)) ? Math.max(0, Math.min(3600, duracionReq)) : config.duracionSeg;
            st.estado = 'activo';
            if (seg > 0) {
                st.usandoTimer = true;
                st.tiempoRestante = seg;
                arrancarTimer(req.username);
            } else {
                st.usandoTimer = false;
                st.tiempoRestante = 0;
            }
        }

        const payload = emitirEstado(req.username);
        res.json({ status: 'OK', estado: payload });
    });

    app.post('/api/elegir-equipo/pausar', requireSession, (req, res) => {
        const s = req.userSession;
        const st = estadoSesion(s);
        detenerIntervalo(s);
        if (st.estado === 'activo') {
            st.estado = 'pausado';
        }
        const payload = emitirEstado(req.username);
        res.json({ status: 'OK', estado: payload });
    });

    app.post('/api/elegir-equipo/finalizar', requireSession, (req, res) => {
        const payload = finalizarRonda(req.username);
        res.json({ status: 'OK', estado: payload });
    });

    app.post('/api/elegir-equipo/reset', requireSession, (req, res) => {
        const s = req.userSession;
        const st = estadoSesion(s);
        detenerIntervalo(s);

        st.estado = 'activo';
        st.tiempoRestante = 0;
        st.usandoTimer = false;
        st.votos = {};
        st.conteoRegalos = {};
        st.selecciones = {};
        st.sinSeleccion = [];
        st.ultimoVoto = null;

        const payload = emitirEstado(req.username);
        res.json({ status: 'OK', estado: payload });
    });

    app.post('/api/elegir-equipo/ajustar', requireSession, (req, res) => {
        const s = req.userSession;
        const { bailarina, slot, delta } = req.body || {};
        const slotIdx = parseInt(slot, 10);
        const deltaNum = parseInt(delta, 10);
        if (!bailarina || isNaN(slotIdx) || slotIdx < 0 || slotIdx > 2 || isNaN(deltaNum)) {
            return res.status(400).json({ error: 'Datos inválidos' });
        }
        const st = estadoSesion(s);
        if (!Array.isArray(st.votos[bailarina])) st.votos[bailarina] = [0, 0, 0];
        st.votos[bailarina][slotIdx] = Math.max(0, (st.votos[bailarina][slotIdx] || 0) + deltaNum);
        const payload = emitirEstado(req.username);
        res.json({ status: 'OK', estado: payload });
    });

    app.post('/api/elegir-equipo/simular', requireSession, (req, res) => {
        const s = req.userSession;
        const config = leerConfig(s);
        const body = req.body || {};
        const viewer = String(body.viewer || 'Tester').trim();
        const numero = body.numero !== undefined && body.numero !== '' ? parseInt(body.numero, 10) : null;
        const slotIdx = body.slot !== undefined && body.slot !== '' ? parseInt(body.slot, 10) : null;
        const repeat = Math.max(1, parseInt(body.repeat, 10) || 1);

        let chatOk = false;
        let giftOk = false;

        if (numero !== null && !isNaN(numero)) {
            chatOk = onChat(req.username, { viewer, comment: String(numero), avatar: '' });
        }

        if (slotIdx !== null && !isNaN(slotIdx) && slotIdx >= 0 && slotIdx <= 2) {
            const reg = config.regalos[slotIdx] || REGALOS_DEFAULT[slotIdx];
            const diamantes = Math.max(1, parseInt(body.diamantes, 10) || parseInt(reg.diamantes, 10) || 1);
            giftOk = onGift(req.username, {
                giftName: reg.nombre,
                giftId: reg.giftId || null,
                viewer,
                avatar: '',
                repeat,
                giftImg: reg.img || '',
                diamondUnit: diamantes,
                coins: diamantes * repeat
            });
        }

        res.json({
            status: 'OK',
            chatOk,
            giftOk,
            estado: construirEstadoCompleto(s)
        });
    });

    return {
        onChat,
        onGift,
        getEstadoPayload: construirEstadoCompleto,
        parseNumeroComentario
    };
}

module.exports = setupElegirEquipoDynamics;
