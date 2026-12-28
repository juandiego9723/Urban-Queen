const { DEFAULT_GOAL_CONFIG, persistGoalConfig } = require('../config/sessionStore');
const clasicoGoleadoresService = require('./clasicoGoleadoresService');
const controlMensualService = require('./controlMensualService');

function createPointsProcessor(io, activeSessions, resolverNombreFn, timerHandlers, conociendoHandlers, revivirHandlers, penaltiHandlers, ruletaHandlers, elegirEquipoHandlers) {

    function buscarEnMapa(mapaObj, nombreRegalo, diamondUnit = 1, giftId = null) {
        if (!mapaObj || !nombreRegalo) return null;
        
        const target = nombreRegalo.trim().toLowerCase();
        const diamonds = parseInt(diamondUnit) || 1;
        const gid = giftId ? String(giftId).trim() : null;

        // 1. Coincidencia directa por ID si se mapeó por ID (ej. "5655" o "id:5655")
        if (gid) {
            if (mapaObj[gid]) return mapaObj[gid];
            if (mapaObj[`id:${gid}`]) return mapaObj[`id:${gid}`];
        }

        // 2. Coincidencia con indicación explícita de diamantes/puntos en la clave
        // Ejemplos: "Rosa 10", "Rosa (10)", "Rosa (10 💎)", "Rosa 10💎", "Rose 1"
        const diamondPatterns = [
            `${target} ${diamonds}`,
            `${target} (${diamonds})`,
            `${target} (${diamonds} 💎)`,
            `${target} (${diamonds}💎)`,
            `${target} ${diamonds}💎`,
            `${target} ${diamonds} 💎`
        ];

        for (const key of Object.keys(mapaObj)) {
            const cleanKey = key.trim().toLowerCase();
            if (diamondPatterns.includes(cleanKey)) {
                return mapaObj[key];
            }
        }

        // 3. Coincidencia exacta por nombre (case-insensitive)
        for (const key of Object.keys(mapaObj)) {
            const cleanKey = key.trim().toLowerCase();
            if (cleanKey === target) {
                return mapaObj[key];
            }
        }
        
        // 4. Mapeo de traducciones y equivalencias comunes (Español <-> Inglés)
        const ALIAS_TRADUCCION = {
            'rosa': 'rose',
            'rose': 'rosa',
            'white rose': 'rosa blanca',
            'rosa blanca': 'white rose',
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
            'ice cream cone': 'helado'
        };
        
        const aliasTarget = ALIAS_TRADUCCION[target];
        if (aliasTarget) {
            // REGLA FUNDAMENTAL: 'rosa' <-> 'rose' SOLO se traduce cuando es de 1 diamante (diamondUnit <= 1).
            // La Rosa de 10 diamantes es un regalo totalmente diferente a la Rose clásica de 1 diamante.
            const esRosaOpcion = (target === 'rosa' || target === 'rose');
            if (esRosaOpcion && diamonds > 1) {
                // No permitir la equivalencia 'rosa' <-> 'rose' si el regalo tiene más de 1 diamante
            } else {
                for (const key of Object.keys(mapaObj)) {
                    if (key.trim().toLowerCase() === aliasTarget) {
                        return mapaObj[key];
                    }
                }
            }
        }
        
        return null;
    }

    function procesarRegaloTikTok(username, data) {
        const session = activeSessions[username];
        if (!session) return;
        
        if (!session.batchInterval) {
            session.batchInterval = setInterval(() => {
                procesarPuntosEnLote(username);
            }, 300);
        }
        
        const viewer = (
            data.uniqueId ||
            data.user?.uniqueId ||
            data.user?.displayId ||
            data.senderDetails?.uniqueId ||
            data.userDetails?.uniqueId ||
            (data.user && data.user.unique_id) ||
            ''
        ).trim();

        function resolverStringUrl(val) {
            if (typeof val === 'string' && val.length > 5) {
                let str = val.trim();
                if (str.startsWith('//')) str = 'https:' + str;
                if (str.startsWith('http://') || str.startsWith('https://')) {
                    return str;
                }
            }
            if (Array.isArray(val) && val.length > 0) {
                return resolverStringUrl(val.find(x => typeof x === 'string' && (x.includes('100x100') || x.includes('.webp'))) || val[0]);
            }
            if (val && typeof val === 'object') {
                const list = val.urlList || val.url_list || val.urls || val.url;
                if (list) return resolverStringUrl(list);
            }
            return '';
        }

        const avatar = (
            resolverStringUrl(data.profilePictureUrl) ||
            resolverStringUrl(data.user?.profilePictureUrl) ||
            resolverStringUrl(data.userDetails?.profilePictureUrl || data.userDetails?.profilePictureUrls) ||
            resolverStringUrl(data.senderDetails?.profilePictureUrl) ||
            resolverStringUrl(data.avatar) ||
            resolverStringUrl(data.user?.avatarLarge) ||
            resolverStringUrl(data.user?.avatarMedium) ||
            resolverStringUrl(data.user?.avatarThumb) ||
            ''
        );
        const giftName = (
            data.giftName || 
            data.name || 
            (data.gift && (data.gift.gift_name || data.gift.name)) || 
            (data.extendedGiftInfo && data.extendedGiftInfo.name) || 
            (data.giftDetails && data.giftDetails.giftName) || 
            ''
        ).trim();
        const repeatCountRaw = parseInt(data.repeatCount) || 0;
        const groupCountRaw = parseInt(data.groupCount) || 0;
        const comboCountRaw = parseInt(data.comboCount) || 0;
        const giftImgSrc = data.giftPictureUrl || '';
        const now = Date.now();

        // Resolución robusta de diamantes unitarios del regalo
        let diamondUnit = parseInt(
            data.diamondCount || 
            data.diamond_count || 
            data.coins || 
            (data.extendedGiftInfo && (data.extendedGiftInfo.diamond_count || data.extendedGiftInfo.diamondCount || data.extendedGiftInfo.cost)) || 
            (data.giftDetails && (data.giftDetails.diamondCount || data.giftDetails.diamond_count)) || 
            0
        );

        let matchInCat = null;
        if (session.catalogoRegalos && session.catalogoRegalos.length > 0) {
            matchInCat = session.catalogoRegalos.find(g => 
                (data.giftId && parseInt(g.id) === parseInt(data.giftId)) ||
                (g.name && giftName && g.name.toLowerCase() === giftName.toLowerCase())
            );
        }

        if ((!diamondUnit || diamondUnit <= 0) && matchInCat && matchInCat.diamondCount > 0) {
            diamondUnit = matchInCat.diamondCount;
        }
        if (!diamondUnit || diamondUnit <= 0) {
            diamondUnit = 1;
        }

        // Resolución de giftType (en TikTok: giftType === 1 es streakable/combo con repeatEnd;
        // cualquier otro giftType como 2, 4, etc. NO es streakable y cada paquete es un regalo independiente,
        // incluso si TikTok comparte el mismo groupId entre varios envíos rápidos como Confetti, Hand Heart o Star Fall).
        const rawGiftType =
            (data.giftType !== undefined && data.giftType !== null && data.giftType !== '') ? data.giftType :
            (data.gift && data.gift.gift_type !== undefined && data.gift.gift_type !== null && data.gift.gift_type !== '') ? data.gift.gift_type :
            (data.giftDetails && data.giftDetails.giftType !== undefined && data.giftDetails.giftType !== null && data.giftDetails.giftType !== '') ? data.giftDetails.giftType :
            (data.extendedGiftInfo && data.extendedGiftInfo.type !== undefined && data.extendedGiftInfo.type !== null && data.extendedGiftInfo.type !== '') ? data.extendedGiftInfo.type :
            (matchInCat && matchInCat.giftType !== undefined && matchInCat.giftType !== null && matchInCat.giftType !== '') ? matchInCat.giftType :
            null;
        const giftTypeNum = rawGiftType !== null ? Number(rawGiftType) : null;
        const isNonStreakable = !data.repeatEnd && giftTypeNum !== null && Number.isFinite(giftTypeNum) && giftTypeNum !== 1;

        // 1. Desduplicación por identificador único de mensaje (evita retransmisiones duplicadas de red)
        // Nota: NO usar data.id porque tiktok-live-connector aplana giftDetails.id (ID del regalo, no del mensaje).
        if (!session.processedGiftIds) session.processedGiftIds = new Map();
        for (const [id, ts] of session.processedGiftIds.entries()) {
            if (now - ts > 30000) session.processedGiftIds.delete(id);
        }

        const currentRepeat = Math.max(0, repeatCountRaw, comboCountRaw);
        const currentGroup = groupCountRaw > 1 ? groupCountRaw : 0;

        const msgId = [data.msgId, data.common && data.common.msgId, data.orderId]
            .map(v => (v !== undefined && v !== null) ? (typeof v === 'object' && v.toString ? v.toString() : String(v)).trim() : '')
            .find(v => v && v !== '0') || null;

        if (msgId) {
            const uniqueEventKey = `${msgId}_${currentRepeat || 1}_${data.repeatEnd ? 'end' : 'mid'}`;
            if (session.processedGiftIds.has(uniqueEventKey)) {
                return; // Evento duplicado ignorado (retransmisión de red)
            }
            session.processedGiftIds.set(uniqueEventKey, now);
        }

        // Manejo universal de ráfagas/combos para regalos de TikTok:
        // - Regalos NO streakable (giftType !== 1, p. ej. Confetti, Hand Heart, Forever Rosa, Star Fall):
        //   TikTok envía 1 paquete independiente por cada regalo (repeatCount: 1, repeatEnd: false) y puede
        //   reutilizar el mismo groupId si el usuario toca varias veces seguidas. Cada paquete suma por separado
        //   (y la desduplicación de retransmisiones queda cubierta por msgId arriba).
        // - Regalos streakable (giftType === 1, p. ej. Rose, GG, Doughnut):
        //   Cada evento emite el conteo acumulado actual (1, 2, 3...) y cierra con repeatEnd: true.
        //   Calculamos siempre el delta usando groupId para soportar paquetes desordenados sin duplicar.
        if (!session.giftStreaks) session.giftStreaks = {};
        const streakEntries = Object.keys(session.giftStreaks);
        if (streakEntries.length > 500) {
            for (const k of streakEntries) {
                if (now - session.giftStreaks[k].lastTime > 60000) {
                    delete session.giftStreaks[k];
                }
            }
        }

        const rawGroupId = data.groupId || data.group_id;
        const groupIdStr = rawGroupId !== undefined && rawGroupId !== null ? String(rawGroupId).trim() : '';
        const hasValidGroupId = !!(groupIdStr && groupIdStr !== '0');

        let deltaRepeat = 1;

        if (isNonStreakable) {
            deltaRepeat = currentRepeat > 1 ? currentRepeat : (currentGroup > 1 ? currentGroup : 1);
        } else if (hasValidGroupId) {
            const gidKey = `gid:${viewer}_${data.giftId || giftName}_${groupIdStr}`;
            const prevGid = session.giftStreaks[gidKey];
            const effectiveCount = currentRepeat > 1 ? currentRepeat : (currentGroup > 1 ? currentGroup : 1);

            if (prevGid) {
                if (effectiveCount > prevGid.count) {
                    deltaRepeat = effectiveCount - prevGid.count;
                    prevGid.count = effectiveCount;
                    prevGid.lastTime = now;
                    if (data.repeatEnd) prevGid.ended = true;
                } else {
                    // Cierre normal (repeatEnd: true), retransmisión o paquete fuera de orden (p. ej. end:false después de end:true)
                    if (data.repeatEnd) prevGid.ended = true;
                    return;
                }
            } else {
                deltaRepeat = effectiveCount;
                session.giftStreaks[gidKey] = {
                    count: effectiveCount,
                    lastTime: now,
                    ended: !!data.repeatEnd,
                    startedWithEnd: !!data.repeatEnd
                };
            }
        } else {
            const streakKey = `${viewer}_${giftName}_${data.giftId || 'g'}`;
            const previousStreak = session.giftStreaks[streakKey];

            if (currentRepeat > 1) {
                // Ráfaga o combo acumulado (repeatCount >= 2)
                if (previousStreak && (now - previousStreak.lastTime < 8000)) {
                    if (!previousStreak.ended) {
                        if (currentRepeat > previousStreak.count) {
                            deltaRepeat = currentRepeat - previousStreak.count;
                            session.giftStreaks[streakKey] = {
                                count: currentRepeat,
                                lastTime: now,
                                ended: !!data.repeatEnd,
                                startedWithEnd: false
                            };
                        } else {
                            // Cierre de combo (repeatEnd: true) o paquete intermedio fuera de orden
                            session.giftStreaks[streakKey] = {
                                count: previousStreak.count,
                                lastTime: now,
                                ended: previousStreak.ended || !!data.repeatEnd,
                                startedWithEnd: previousStreak.startedWithEnd
                            };
                            return;
                        }
                    } else if (data.repeatEnd && currentRepeat === previousStreak.count) {
                        return; // Retransmisión duplicada del cierre de combo
                    } else if (!data.repeatEnd && currentRepeat <= previousStreak.count && (now - previousStreak.lastTime < 2000)) {
                        // Paquete intermedio (repeatEnd: false) que llegó desordenado después del cierre (repeatEnd: true):
                        // ignorar sin reabrir el estado ended para no afectar un combo nuevo posterior.
                        return;
                    } else {
                        deltaRepeat = currentRepeat;
                        session.giftStreaks[streakKey] = {
                            count: currentRepeat,
                            lastTime: now,
                            ended: !!data.repeatEnd,
                            startedWithEnd: !!data.repeatEnd
                        };
                    }
                } else {
                    deltaRepeat = currentRepeat;
                    session.giftStreaks[streakKey] = {
                        count: currentRepeat,
                        lastTime: now,
                        ended: !!data.repeatEnd,
                        startedWithEnd: !!data.repeatEnd
                    };
                }

                if (deltaRepeat <= 0) return;
            } else if (currentGroup > 1) {
                // Envío en lote explícito (ej. paquete de 5 o 10 regalos enviados de una sola vez)
                deltaRepeat = currentGroup;
                session.giftStreaks[streakKey] = { count: currentGroup, lastTime: now, ended: true, startedWithEnd: true };
            } else {
                // Regalo unitario o primer toque de combo (currentRepeat <= 1 y currentGroup <= 1)
                if (data.repeatEnd && previousStreak && !previousStreak.ended && (now - previousStreak.lastTime < 8000)) {
                    // Evento de cierre (repeatEnd: true) de un combo de 1 solo toque que ya fue sumado al iniciar
                    session.giftStreaks[streakKey] = { count: previousStreak.count, lastTime: now, ended: true, startedWithEnd: false };
                    return;
                }
                if (!data.repeatEnd && previousStreak && previousStreak.ended && previousStreak.startedWithEnd && previousStreak.count === 1 && (now - previousStreak.lastTime < 1500)) {
                    // Paquete repeat:1 end:false que llegó desordenado después de su propio repeat:1 end:true
                    previousStreak.startedWithEnd = false;
                    return;
                }
                deltaRepeat = 1;
                session.giftStreaks[streakKey] = { count: 1, lastTime: now, ended: !!data.repeatEnd, startedWithEnd: !!data.repeatEnd };
            }
        }

        const MAPA_REGALOS_RESPALDO = {
            'rose': '/regalos/Rosa.png',
            'tiktok': '/regalos/tiktok.png',
            'gg': '/regalos/GG.png',
            'heart': '/regalos/corazon.png',
            'finger heart': '/regalos/Hand Hearts.png',
            'sunglasses': '/regalos/gafas verdes.png',
            'hand heart': '/regalos/Hand Hearts.png',
            'cap': '/regalos/gorra.png',
            'crown': '/regalos/corona.png',
            'galaxy': '/regalos/Galaxy.png',
            'tiktok universe': '/regalos/TikTok Universe.png',
            'diamond gun': '/regalos/Diamond Gun.png',
            'corgi': '/regalos/Corgi.png',
            'doughnut': '/regalos/dona.png',
            'rosa 10': '/regalos/Rosa 10.png'
        };

        function resolverImagenRegalo(rawSrc, gName, eqImg) {
            let img = (rawSrc || '').trim();
            if (!img && gName) {
                const lowerName = gName.trim().toLowerCase();
                if ((lowerName === 'rosa' || lowerName === 'rose') && diamondUnit === 10) {
                    img = '/regalos/Rosa 10.png';
                } else if (session.catalogoRegalos && session.catalogoRegalos.length > 0) {
                    const match = session.catalogoRegalos.find(r => r.name && r.name.toLowerCase() === lowerName);
                    if (match && match.imageUrl) img = match.imageUrl;
                }
                if (!img && MAPA_REGALOS_RESPALDO[lowerName]) {
                    img = MAPA_REGALOS_RESPALDO[lowerName];
                }
            }
            if (!img && eqImg) {
                img = eqImg;
            }
            if (img && !img.startsWith('/') && !img.startsWith('http')) {
                img = '/regalos/' + img;
            }
            return img;
        }

        // Dinámica Penalti: si el regalo coincide con el configurado, lanza el balón en el overlay
        if (penaltiHandlers && typeof penaltiHandlers.onGift === 'function') {
            try {
                penaltiHandlers.onGift(username, { giftName, giftId: data.giftId, viewer, avatar, repeat: deltaRepeat, giftImg: giftImgSrc, diamondUnit });
            } catch (e) {
                console.error('Error en dinámica Penalti:', e);
            }
        }

        // Dinámica Ruleta: si el regalo coincide con el configurado, gira la ruleta en el overlay
        if (ruletaHandlers && typeof ruletaHandlers.onGift === 'function') {
            try {
                ruletaHandlers.onGift(username, { giftName, giftId: data.giftId, viewer, avatar, repeat: deltaRepeat, giftImg: giftImgSrc, diamondUnit });
            } catch (e) {
                console.error('Error en dinámica Ruleta:', e);
            }
        }

        const coins = diamondUnit * deltaRepeat;

        // Dinámica Elegir Equipo / Camiseta: suma diamantes al país del regalo para la bailarina que el viewer comentó (#)
        if (elegirEquipoHandlers && typeof elegirEquipoHandlers.onGift === 'function') {
            try {
                const giftImgForEquipo = resolverImagenRegalo(giftImgSrc, giftName, '');
                elegirEquipoHandlers.onGift(username, {
                    giftName,
                    giftId: data.giftId,
                    viewer,
                    avatar,
                    repeat: deltaRepeat,
                    giftImg: giftImgForEquipo,
                    diamondUnit,
                    coins
                });
            } catch (e) {
                console.error('Error en dinámica Elegir Equipo:', e);
            }
        }
        
        if (!session.goalConfig) {
            session.goalConfig = { ...DEFAULT_GOAL_CONFIG };
        }
        session.goalConfig.current = Math.max(0, (parseInt(session.goalConfig.current, 10) || 0) + coins);
        persistGoalConfig(session, { immediate: false });
        io.to(username).emit('metaConfigActualizada', session.goalConfig);
        
        let rawMapa = session.db.getConfigVal('tiktok_regalo_mapa');
        let mapa = rawMapa ? JSON.parse(rawMapa) : {};
        
        let rawTimerMapa = session.db.getConfigVal('tiktok_timer_mapa');
        let timerMapa = rawTimerMapa ? JSON.parse(rawTimerMapa) : {};
        
        let queenActivadora = buscarEnMapa(mapa, giftName, diamondUnit, data.giftId);
        let queenSalto = buscarEnMapa(timerMapa, giftName, diamondUnit, data.giftId);
        
        // Prioridad 1: Destinatario directo por uniqueId
        if (data.toUser && data.toUser.uniqueId) {
            const dest = resolverNombreFn(session, data.toUser.uniqueId);
            if (dest) {
                queenActivadora = dest;
            }
        }
        
        // Redirecciones automáticas por dinámicas individuales:
        // SOLO aplican si NO hay una batalla ni una dinámica personalizada activa,
        // para garantizar que en Batallas siempre manden los regalos activadores.
        const hayBatallaActiva = session.estadoBatalla === 'activa';
        const hayDinamicaPersonalizadaActiva = !!session.dinamicaActiva;
        let redirigidoPorDinamicaIndividual = false;

        if (!hayBatallaActiva && !hayDinamicaPersonalizadaActiva) {
            if (session.podio && session.podio.activo && session.podio.estado === 'activo' && session.podio.chicaActual) {
                queenActivadora = session.podio.chicaActual;
                redirigidoPorDinamicaIndividual = true;
            } else if (session.conociendo && session.conociendo.activo && session.conociendo.estado === 'activo' && session.conociendo.chicaActual) {
                queenActivadora = session.conociendo.chicaActual;
                redirigidoPorDinamicaIndividual = true;
            } else if (session.revivir && session.revivir.activo && session.revivir.estado === 'activo' && session.revivir.chicaActual) {
                queenActivadora = session.revivir.chicaActual;
                redirigidoPorDinamicaIndividual = true;
            } else if (session.timerBaile && session.timerBaile.activo && session.timerBaile.chicaActual) {
                // SI EL TIMER DE BAILE ESTÁ ACTIVO: Forzar que CUALQUIER regalo recibido vaya a la bailarina activa
                // (a menos que sea un regalo exclusivo de salto configurado para otra bailarina)
                if (!queenSalto || queenSalto.trim().toLowerCase() === session.timerBaile.chicaActual.trim().toLowerCase()) {
                    queenActivadora = session.timerBaile.chicaActual;
                    redirigidoPorDinamicaIndividual = true;
                } else {
                    queenActivadora = queenSalto;
                }
            }
        }
        
        try {
            let destinatarioFinal = 'Global';
            let puntosParaGoleador = 0;
            const queenActivadoraClean = (queenActivadora || '').trim();
            const chicaActualClean = (session.timerBaile && session.timerBaile.chicaActual || '').trim();
            const chicaPodioClean = (session.podio && session.podio.chicaActual || '').trim();
            const chicaConociendoClean = (session.conociendo && session.conociendo.chicaActual || '').trim();
            
            const esChicaValida = queenActivadoraClean && (
                session.QUEENS.some(q => q.trim().toLowerCase() === queenActivadoraClean.toLowerCase()) ||
                (session.podio && session.podio.activo && queenActivadoraClean.toLowerCase() === chicaPodioClean.toLowerCase()) ||
                (session.conociendo && session.conociendo.activo && queenActivadoraClean.toLowerCase() === chicaConociendoClean.toLowerCase()) ||
                (session.timerBaile && session.timerBaile.activo && queenActivadoraClean.toLowerCase() === chicaActualClean.toLowerCase()) ||
                (session.db && session.db.getAllQueensFull().some(q => q.name.trim().toLowerCase() === queenActivadoraClean.toLowerCase()))
            );
            if (esChicaValida) {
                const eq = session.equipos[queenActivadora] || session.equipos[queenActivadoraClean] || {};
                const customPts = parseInt(eq.regalo_pts);
                const pts = (!isNaN(customPts) && customPts > 0) ? (customPts * deltaRepeat) : coins;
                destinatarioFinal = queenActivadora;
                puntosParaGoleador = pts;
                const giftImgFinal = resolverImagenRegalo(giftImgSrc, giftName, eq.regalo_img);
                
                session.queueUpdate.push({ nombre: queenActivadora, puntos: pts, saltaTurno: queenSalto, viewer, avatar, giftName, giftImg: giftImgFinal, repeat: deltaRepeat });
                session.db.registrarRegalo(queenActivadora, giftName, pts, viewer);
                // Solo actualizar la lealtad del espectador cuando el regalo fue activador/directo,
                // no cuando fue redirigido temporalmente por un turno de Podio/Conociendo/Revivir/Timer
                if (!redirigidoPorDinamicaIndividual) {
                    session.lealtadUsuarios[viewer] = queenActivadora;
                }
                
                // Actualizar conteo exclusivo en Dinámica de Activadores
                if (!session.dinamicaActivadores) {
                    session.dinamicaActivadores = {
                        activo: true,
                        conteos: {},
                        participantes: [...(session.QUEENS || [])],
                        lider: null,
                        maxConteo: 0
                    };
                }
                if (session.dinamicaActivadores.activo) {
                    if (!session.dinamicaActivadores.conteos) session.dinamicaActivadores.conteos = {};
                    if (!session.dinamicaActivadores.donadores) session.dinamicaActivadores.donadores = {};
                    session.dinamicaActivadores.conteos[queenActivadora] = (session.dinamicaActivadores.conteos[queenActivadora] || 0) + deltaRepeat;
                    
                    let topMvp = null;
                    if (viewer) {
                        if (!session.dinamicaActivadores.donadores[queenActivadora]) {
                            session.dinamicaActivadores.donadores[queenActivadora] = {};
                        }
                        const prevD = session.dinamicaActivadores.donadores[queenActivadora][viewer] || { viewer, avatar: '', total: 0 };
                        prevD.total += deltaRepeat;
                        if (avatar) prevD.avatar = avatar;
                        session.dinamicaActivadores.donadores[queenActivadora][viewer] = prevD;

                        Object.values(session.dinamicaActivadores.donadores[queenActivadora]).forEach(d => {
                            if (d && d.total > 0 && (!topMvp || d.total > topMvp.total)) {
                                topMvp = d;
                            }
                        });
                    }

                    let maxConteo = 0;
                    let lider = null;
                    const parts = (session.dinamicaActivadores.participantes && session.dinamicaActivadores.participantes.length > 0) 
                        ? session.dinamicaActivadores.participantes 
                        : (session.QUEENS || []);
                    parts.forEach(p => {
                        const c = session.dinamicaActivadores.conteos[p] || 0;
                        if (c > maxConteo) {
                            maxConteo = c;
                            lider = p;
                        }
                    });
                    session.dinamicaActivadores.lider = maxConteo > 0 ? lider : null;
                    session.dinamicaActivadores.maxConteo = maxConteo;

                    io.to(username).emit('activadoresUpdate', {
                        chica: queenActivadora,
                        delta: deltaRepeat,
                        conteo: session.dinamicaActivadores.conteos[queenActivadora],
                        conteos: session.dinamicaActivadores.conteos,
                        lider: session.dinamicaActivadores.lider,
                        maxConteo: session.dinamicaActivadores.maxConteo,
                        giftName,
                        giftImg: giftImgFinal,
                        viewer,
                        avatar,
                        mvp: topMvp
                    });
                }
                
                io.to(username).emit('nuevoRegalo', {
                    nombre: queenActivadora,
                    viewer,
                    avatar,
                    giftImg: giftImgFinal,
                    queenColor: eq.color || '#fff',
                    coins: pts,
                    giftName,
                    repeat: deltaRepeat
                });
            } else {
                const queenAsignada = session.lealtadUsuarios[viewer] || null;
                if (queenAsignada && session.QUEENS.includes(queenAsignada)) {
                    destinatarioFinal = queenAsignada;
                    puntosParaGoleador = coins;
                    const eq = session.equipos[queenAsignada] || {};
                    const giftImgFinal = resolverImagenRegalo(giftImgSrc, giftName, eq.regalo_img);
                    
                    session.queueUpdate.push({ nombre: queenAsignada, puntos: coins, saltaTurno: queenSalto, viewer, avatar, giftName, giftImg: giftImgFinal, repeat: deltaRepeat });
                    session.db.registrarRegalo(queenAsignada, giftName, coins, viewer);
                    
                    io.to(username).emit('nuevoRegalo', {
                        nombre: queenAsignada,
                        viewer,
                        avatar,
                        giftImg: giftImgFinal,
                        queenColor: eq.color || '#fff',
                        coins,
                        giftName,
                        repeat: deltaRepeat
                    });
                } else if (queenSalto && session.QUEENS.includes(queenSalto)) {
                    destinatarioFinal = queenSalto;
                    puntosParaGoleador = coins;
                    const eq = session.equipos[queenSalto] || {};
                    const giftImgFinal = resolverImagenRegalo(giftImgSrc, giftName, eq.regalo_img);
                    
                    session.queueUpdate.push({ nombre: queenSalto, puntos: coins, saltaTurno: queenSalto, viewer, avatar, giftName, giftImg: giftImgFinal, repeat: deltaRepeat });
                    session.db.registrarRegalo(queenSalto, giftName, coins, viewer);
                    
                    io.to(username).emit('nuevoRegalo', {
                        nombre: queenSalto,
                        viewer,
                        avatar,
                        giftImg: giftImgFinal,
                        queenColor: eq.color || '#fff',
                        coins,
                        giftName,
                        repeat: deltaRepeat
                    });
                } else {
                    const giftImgFinal = resolverImagenRegalo(giftImgSrc, giftName, '');
                    session.queueUpdate.push({ nombre: null, puntos: coins, saltaTurno: queenSalto, viewer, avatar, giftName, giftImg: giftImgFinal, repeat: deltaRepeat });
                    if (session.db && coins > 0) {
                        controlMensualService.registrarRegaloSinAsignar(session.db, coins).catch(() => {});
                    }
                    
                    const giftId = `gift-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
                    const giftInstance = {
                        id: giftId,
                        giftName,
                        viewer,
                        avatar,
                        coins,
                        giftImgSrc,
                        repeat: deltaRepeat,
                        timestamp: new Date().toISOString()
                    };
                    if (!session.regalosDetectados) session.regalosDetectados = {};
                    session.regalosDetectados[giftId] = giftInstance;
                    io.to(username).emit('regaloDetectado', giftInstance);
                }
            }

            if (puntosParaGoleador > 0 && destinatarioFinal && destinatarioFinal !== 'Global') {
                clasicoGoleadoresService.registrarAporteGoleador({
                    session,
                    io,
                    queenName: destinatarioFinal,
                    viewerName: viewer,
                    viewerAvatar: avatar,
                    puntos: puntosParaGoleador,
                    goles: deltaRepeat
                }).catch(() => {});
            }

            io.to(username).emit('tiktokLiveEvent', {
                tipo: 'gift',
                usuario: viewer,
                avatar,
                giftName,
                coins,
                destinatario: destinatarioFinal,
                giftImg: giftImgSrc,
                repeatCount: deltaRepeat,
                diamondCount: diamondUnit
            });
        } catch(e) {
            console.error('Error procesando regalo de TikTok:', e);
        }
    }

    function procesarPuntosEnLote(username) {
        const session = activeSessions[username];
        if (!session || session.queueUpdate.length === 0) return;
        
        const temp = [...session.queueUpdate];
        session.queueUpdate = [];
        
        const sumas = {};
        let pointsBatallaDelta = {};
        let pointsDinamicaDelta = {};
        let saltaTurnoPara = null;

        temp.forEach(item => {
            const nombreEfectivo = item.nombre;
            if (nombreEfectivo) {
                sumas[nombreEfectivo] = (sumas[nombreEfectivo] || 0) + item.puntos;
                if (session.estadoBatalla === 'activa' && session.participantesActuales.includes(nombreEfectivo)) {
                    const multBatalla = (session.esBatallaVS && session.batalla2X) ? 2 : 1;
                    pointsBatallaDelta[nombreEfectivo] = (pointsBatallaDelta[nombreEfectivo] || 0) + (item.puntos * multBatalla);
                }
                if (session.dinamicaActiva && session.dinamicaActiva.participantes.includes(nombreEfectivo) && !session.eliminadosDinamica.includes(nombreEfectivo)) {
                    pointsDinamicaDelta[nombreEfectivo] = (pointsDinamicaDelta[nombreEfectivo] || 0) + item.puntos;
                }
            }
            if (item.saltaTurno) {
                saltaTurnoPara = item.saltaTurno;
            }
        });
        
        for (const queen in sumas) {
            session.db.sumarPuntos(queen, sumas[queen]);
        }
        
        let rankingPayload = null;
        if (session.db) {
            try {
                rankingPayload = typeof session.db.getRankingsPayload === 'function'
                    ? session.db.getRankingsPayload()
                    : {
                        semanal: typeof session.db.getRanking === 'function' ? session.db.getRanking() : {},
                        mensual: typeof session.db.getRankingMensual === 'function' ? session.db.getRankingMensual() : {},
                        diario: typeof session.db.getRankingDiario === 'function' ? session.db.getRankingDiario() : {}
                    };
            } catch (e) {
                console.error('Error generando payload de ranking:', e);
            }
        }
        io.to(username).emit('rankingActualizado', rankingPayload);
        io.to(username).emit('actualizarCopa', session.db.getCopa());
        
        if (session.estadoBatalla === 'activa') {
            let actualizados = false;
            for (const queen in pointsBatallaDelta) {
                session.puntosBatalla[queen] = (session.puntosBatalla[queen] || 0) + pointsBatallaDelta[queen];
                actualizados = true;
            }
            if (actualizados) {
                io.to(username).emit('batallaPuntos', session.puntosBatalla);
            }
        }
        
        if (session.dinamicaActiva) {
            let actualizados = false;
            for (const queen in pointsDinamicaDelta) {
                session.puntosDinamica[queen] = (session.puntosDinamica[queen] || 0) + pointsDinamicaDelta[queen];
                actualizados = true;
            }
            if (actualizados) {
                io.to(username).emit('dinamicaPuntos', { puntos: session.puntosDinamica, eliminados: session.eliminadosDinamica });
            }
        }
        
        // Si el timer de baile está activo y en estado de baile o transición (o en intro dentro del modo torneo), y no hay reto de salvación superpuesto
        const revivirEnCurso = session.revivir && session.revivir.activo && session.revivir.estado === 'activo';
        if (session.timerBaile && session.timerBaile.activo && !revivirEnCurso && (session.timerBaile.estado === 'bailando' || session.timerBaile.estado === 'transicion' || (session.timerBaile.modoTorneo && session.timerBaile.estado === 'intro'))) {
            const chicaActual = session.timerBaile.chicaActual;
            
            // Si NO es modo torneo, acumular tiempo según los segundos por moneda/punto con CUALQUIER regalo
            if (!session.timerBaile.modoTorneo) {
                const segs = session.timerBaile.segundosPorMoneda || 3;
                const chicaNorm = (chicaActual || '').trim().toLowerCase();
                let segundosSumados = 0;
                temp.forEach(item => {
                    const saltaA = (item.saltaTurno || '').trim().toLowerCase();
                    // Suma tiempo con cualquier regalo recibido, a menos que sea un regalo de salto configurado para OTRA chica
                    const esSaltoParaOtra = saltaA && saltaA !== chicaNorm;
                    if (!esSaltoParaOtra && item.puntos > 0) {
                        segundosSumados += (item.puntos * segs);
                    }
                });
                if (segundosSumados > 0) {
                    session.timerBaile.tiempo += segundosSumados;
                    io.to(username).emit('timerTick', session.timerBaile.tiempo);
                }
            }
            
            // Si es modo torneo, procesar puntos de la ronda
            if (session.timerBaile.modoTorneo) {
                let nuevosPuntos = 0;
                
                if (!session.timerBaile.puntosTorneo) session.timerBaile.puntosTorneo = {};
                if (!session.timerBaile.donantesTorneo) session.timerBaile.donantesTorneo = {};
                if (!session.timerBaile.donantesAvatarsTorneo) session.timerBaile.donantesAvatarsTorneo = {};
                if (!session.timerBaile.regalosEnviadosTorneo) session.timerBaile.regalosEnviadosTorneo = {};
                if (!session.timerBaile.regalosImgsTorneo) session.timerBaile.regalosImgsTorneo = {};

                temp.forEach(item => {
                    if (item.puntos > 0) {
                        nuevosPuntos += item.puntos;
                        
                        if (item.viewer) {
                            session.timerBaile.donantesTorneo[item.viewer] = (session.timerBaile.donantesTorneo[item.viewer] || 0) + item.puntos;
                            if (item.avatar) {
                                session.timerBaile.donantesAvatarsTorneo[item.viewer] = item.avatar;
                            }
                        }
                        if (item.giftName) {
                            const rep = item.repeat || 1;
                            session.timerBaile.regalosEnviadosTorneo[item.giftName] = (session.timerBaile.regalosEnviadosTorneo[item.giftName] || 0) + rep;
                            if (item.giftImg) {
                                session.timerBaile.regalosImgsTorneo[item.giftName] = item.giftImg;
                            }
                        }
                    }
                });
                
                if (nuevosPuntos > 0) {
                    session.timerBaile.puntosTorneo[chicaActual] = (session.timerBaile.puntosTorneo[chicaActual] || 0) + nuevosPuntos;
                    session.timerBaile.puntosTurnoActual = (session.timerBaile.puntosTurnoActual || 0) + nuevosPuntos;
                    
                    const topDonantes = Object.entries(session.timerBaile.donantesTorneo)
                        .map(([name, pts]) => ({ 
                            name, 
                            pts, 
                            avatar: session.timerBaile.donantesAvatarsTorneo[name] || '' 
                        }))
                        .sort((a, b) => b.pts - a.pts);
                    
                    let mvpName = '';
                    let mvpAvatar = '';
                    if (topDonantes.length > 0) {
                        mvpName = topDonantes[0].name;
                        mvpAvatar = topDonantes[0].avatar;
                    }
                    
                    const metaActual = session.timerBaile.metaTurnoActual || (session.timerBaile.metasPorTurno && session.timerBaile.metasPorTurno[chicaActual]) || session.timerBaile.metaTurno || 1000;
                    // Emitir al overlay revivir.html (que visualiza el torneo)
                    io.to(username).emit('revivirPuntos', { 
                        puntos: session.timerBaile.puntosTurnoActual, 
                        meta: metaActual,
                        topDonantes: topDonantes.slice(0, 3),
                        mvpName,
                        mvpAvatar,
                        regalosEnviados: session.timerBaile.regalosEnviadosTorneo,
                        regalosImgs: session.timerBaile.regalosImgsTorneo
                    });

                    // Emitir al Panel de Control para el marcador en vivo
                    io.to(username).emit('torneoPuntosActualizados', {
                        puntosTorneo: session.timerBaile.puntosTorneo,
                        puntosTurnoActual: session.timerBaile.puntosTurnoActual,
                        chicaActual
                    });
                }
            }
        }

        // Si la dinámica podio/conociendo está activa y en estado activo (y no hay batalla/dinámica grupal), sumar todos los puntos recibidos a la bailarina activa
        if (session.estadoBatalla !== 'activa' && !session.dinamicaActiva && session.podio && session.podio.activo && session.podio.estado === 'activo') {
            const chicaActualPodio = session.podio.chicaActual;
            let nuevosPuntosPodio = 0;
            temp.forEach(item => { if (item.puntos > 0) nuevosPuntosPodio += item.puntos; });
            if (nuevosPuntosPodio > 0) {
                session.podio.puntos += nuevosPuntosPodio;
                if (!session.podio.puntosRanking) session.podio.puntosRanking = {};
                session.podio.puntosRanking[chicaActualPodio] = (session.podio.puntosRanking[chicaActualPodio] || 0) + nuevosPuntosPodio;
                if (session.db && typeof session.db.setConfigVal === 'function') {
                    try { session.db.setConfigVal('podio_ranking', JSON.stringify(session.podio.puntosRanking)); } catch(e){}
                }
                io.to(username).emit('podioPuntos', { puntos: session.podio.puntos, meta: session.podio.meta });
                io.to(username).emit('podioRankingActualizado', {
                    chicaActual: session.podio.chicaActual || '',
                    puntosRanking: session.podio.puntosRanking,
                    eliminadas: session.podio.eliminadas || []
                });
            }
        }
        if (session.estadoBatalla !== 'activa' && !session.dinamicaActiva && session.conociendo && session.conociendo.activo && session.conociendo.estado === 'activo') {
            const chicaActual = session.conociendo.chicaActual;
            let nuevosPuntos = 0;
            temp.forEach(item => {
                if (item.puntos > 0) {
                    nuevosPuntos += item.puntos;
                }
            });
            if (nuevosPuntos > 0) {
                session.conociendo.puntos += nuevosPuntos;
                if (!session.conociendo.puntosRanking) session.conociendo.puntosRanking = {};
                session.conociendo.puntosRanking[chicaActual] = (session.conociendo.puntosRanking[chicaActual] || 0) + nuevosPuntos;
                io.to(username).emit('conociendoPuntos', { puntos: session.conociendo.puntos, meta: session.conociendo.meta });
                io.to(username).emit('conociendoRankingActualizado', {
                    chicaActual: session.conociendo.chicaActual || '',
                    puntosRanking: session.conociendo.puntosRanking,
                    eliminadas: session.conociendo.eliminadas || []
                });
            }
        }

        // Si la dinámica revivir está activa y en estado activo, sumar los puntos recibidos, calcular el MVP y contar los regalos
        if (session.revivir && session.revivir.activo && session.revivir.estado === 'activo') {
            const chicaActual = session.revivir.chicaActual;
            let nuevosPuntos = 0;
            temp.forEach(item => {
                if (item.nombre === chicaActual && item.puntos > 0) {
                    nuevosPuntos += item.puntos;
                    if (item.viewer) {
                        session.revivir.donantes[item.viewer] = (session.revivir.donantes[item.viewer] || 0) + item.puntos;
                        if (item.avatar) {
                            session.revivir.donantesAvatars[item.viewer] = item.avatar;
                        }
                    }
                    if (item.giftName) {
                        const rep = item.repeat || 1;
                        session.revivir.regalosEnviados[item.giftName] = (session.revivir.regalosEnviados[item.giftName] || 0) + rep;
                        if (item.giftImg) {
                            session.revivir.regalosImgs[item.giftName] = item.giftImg;
                        }
                    }
                }
            });
            if (nuevosPuntos > 0) {
                session.revivir.puntos += nuevosPuntos;

                // Si estamos en modo torneo, sumar los puntos de salvación directamente al marcador del torneo (si el timer de baile no los sumó ya)
                if (session.timerBaile.modoTorneo && (!session.timerBaile.activo || session.timerBaile.estado !== 'bailando')) {
                    session.timerBaile.puntosTorneo[chicaActual] = (session.timerBaile.puntosTorneo[chicaActual] || 0) + nuevosPuntos;
                    
                    // Emitir la actualización del marcador del torneo en vivo
                    io.to(username).emit('torneoPuntosActualizados', {
                        puntosTorneo: session.timerBaile.puntosTorneo,
                        chicaActual: session.timerBaile.chicaActual
                    });
                }
                
                const topDonantes = Object.entries(session.revivir.donantes)
                    .map(([name, pts]) => ({ 
                        name, 
                        pts, 
                        avatar: session.revivir.donantesAvatars[name] || '' 
                    }))
                    .sort((a, b) => b.pts - a.pts);
                
                let mvpName = '';
                let mvpAvatar = '';
                if (topDonantes.length > 0) {
                    mvpName = topDonantes[0].name;
                    mvpAvatar = topDonantes[0].avatar;
                }
                
                io.to(username).emit('revivirPuntos', { 
                    puntos: session.revivir.puntos, 
                    meta: session.revivir.meta,
                    topDonantes: topDonantes.slice(0, 3),
                    mvpName,
                    mvpAvatar,
                    regalosEnviados: session.revivir.regalosEnviados,
                    regalosImgs: session.revivir.regalosImgs
                });
            }
        }

        if (saltaTurnoPara) {
            if (session.timerBaile.activo && timerHandlers && timerHandlers.saltarSiguienteChica) {
                timerHandlers.saltarSiguienteChica(username, saltaTurnoPara);
            }
            // En Conociendo NO se salta de turno automáticamente por regalo: solo avanza cuando el operador presiona Siguiente (/conociendo/skip)
        }
    }

    return { procesarRegaloTikTok, procesarPuntosEnLote };
}

module.exports = createPointsProcessor;
