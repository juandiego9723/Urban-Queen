// ═══════════════════════════════════════════════════════════════════
//  📊 TikDance – controlMensualService.js
//  Motor de Conciliación Diaria, Metas Mensuales y Bonificaciones
// ═══════════════════════════════════════════════════════════════════
const { query: defaultQuery } = require('../config/dbPool');
const { getTimezone, getLocalDateStrings } = require('../utils/dateUtils');

let _tablesEnsuredPromise = null;

function getDefaultConfig() {
    return {
        monedaLocal: 'COP',
        tasaCambioLocal: 3353,
        tasaDiamantesFallback: 250,
        metaGrupal: 1000000,
        bonoGrupalPct: 5,
        baseBonoEquipo: 'bailarinas', // 'bailarinas' | 'app'
        metodoBonoUsd: 'suma_diaria', // 'suma_diaria' | 'promedio_mensual'
        alertaTasaMin: 245,
        alertaTasaMax: 255,
        tramosBailarinas: [
            { desde: 0,      etiqueta: '0%',   bonoPct: 0 },
            { desde: 50000,  etiqueta: '50%',  bonoPct: 2 },
            { desde: 80000,  etiqueta: '75%',  bonoPct: 3 },
            { desde: 160000, etiqueta: '100%', bonoPct: 4 }
        ],
        tramosProductores: [
            { desde: 0,      etiqueta: '0%',   bonoPct: 0 },
            { desde: 500000, etiqueta: '75%',  bonoPct: 1 },
            { desde: 800000, etiqueta: '100%', bonoPct: 2 }
        ],
        productores: [
            { id: 'prod_1', nombre: 'WIL', activo: true },
            { id: 'prod_2', nombre: 'FER', activo: true }
        ]
    };
}

function normalizeTramos(rawTramos, fallback) {
    if (!Array.isArray(rawTramos) || rawTramos.length === 0) {
        return fallback.map(t => ({ ...t }));
    }
    const clean = rawTramos
        .map(t => ({
            desde: Math.max(0, Math.round(Number(t && t.desde) || 0)),
            etiqueta: String((t && t.etiqueta) || '0%').trim() || '0%',
            bonoPct: Math.max(0, Math.min(100, Number(t && t.bonoPct) || 0))
        }))
        .sort((a, b) => a.desde - b.desde);

    if (clean.length === 0 || clean[0].desde > 0) {
        clean.unshift({ desde: 0, etiqueta: '0%', bonoPct: 0 });
    }
    return clean;
}

function normalizeProductores(rawProds, fallback) {
    if (!Array.isArray(rawProds)) {
        return fallback.map(p => ({ ...p }));
    }
    const seen = new Set();
    const result = [];
    rawProds.forEach((p, idx) => {
        if (!p || typeof p !== 'object') return;
        const nombre = String(p.nombre || '').trim();
        if (!nombre) return;
        let id = String(p.id || `prod_${idx + 1}`).trim().replace(/[^a-zA-Z0-9_-]/g, '');
        if (!id || seen.has(id)) id = `prod_${idx + 1}_${result.length + 1}`;
        seen.add(id);
        result.push({
            id,
            nombre: nombre.slice(0, 40),
            activo: p.activo !== false
        });
    });
    return result;
}

function normalizeConfig(rawConfig) {
    const def = getDefaultConfig();
    const src = (rawConfig && typeof rawConfig === 'object') ? rawConfig : {};
    const tasaCambioLocal = Number(src.tasaCambioLocal);
    const tasaDiamantesFallback = Number(src.tasaDiamantesFallback);
    const metaGrupal = Number(src.metaGrupal);
    const bonoGrupalPct = Number(src.bonoGrupalPct);
    const alertaTasaMin = Number(src.alertaTasaMin);
    const alertaTasaMax = Number(src.alertaTasaMax);

    return {
        monedaLocal: String(src.monedaLocal || def.monedaLocal).trim().toUpperCase().slice(0, 10) || 'COP',
        tasaCambioLocal: Number.isFinite(tasaCambioLocal) && tasaCambioLocal > 0 ? tasaCambioLocal : def.tasaCambioLocal,
        tasaDiamantesFallback: Number.isFinite(tasaDiamantesFallback) && tasaDiamantesFallback > 0 ? tasaDiamantesFallback : def.tasaDiamantesFallback,
        metaGrupal: Number.isFinite(metaGrupal) && metaGrupal >= 0 ? Math.round(metaGrupal) : def.metaGrupal,
        bonoGrupalPct: Number.isFinite(bonoGrupalPct) && bonoGrupalPct >= 0 && bonoGrupalPct <= 100 ? bonoGrupalPct : def.bonoGrupalPct,
        baseBonoEquipo: src.baseBonoEquipo === 'app' ? 'app' : 'bailarinas',
        metodoBonoUsd: src.metodoBonoUsd === 'promedio_mensual' ? 'promedio_mensual' : 'suma_diaria',
        alertaTasaMin: Number.isFinite(alertaTasaMin) && alertaTasaMin > 0 ? alertaTasaMin : def.alertaTasaMin,
        alertaTasaMax: Number.isFinite(alertaTasaMax) && alertaTasaMax > 0 ? alertaTasaMax : def.alertaTasaMax,
        tramosBailarinas: normalizeTramos(src.tramosBailarinas, def.tramosBailarinas),
        tramosProductores: normalizeTramos(src.tramosProductores, def.tramosProductores),
        productores: normalizeProductores(src.productores, def.productores)
    };
}

/**
 * Evaluador seguro (sin eval) para números o sumas/restas simples estilo Excel:
 * Ej.: "19743+3144" -> 22887 | "78.97+12.26" -> 91.23 | "=10440+165+5851" -> 16456
 */
function parseSumExpression(raw, { allowNegative = false, decimals = 2 } = {}) {
    if (raw === null || raw === undefined) {
        return { empty: true, value: null, expr: '' };
    }
    if (typeof raw === 'number') {
        if (!Number.isFinite(raw)) throw new Error('Número inválido');
        if (!allowNegative && raw < 0) throw new Error('No se permiten valores negativos');
        const rounded = decimals === 0 ? Math.round(raw) : Math.round(raw * Math.pow(10, decimals)) / Math.pow(10, decimals);
        return { empty: false, value: rounded, expr: String(rounded) };
    }

    let str = String(raw).trim();
    if (!str) return { empty: true, value: null, expr: '' };

    // Quitar prefijo "=" estilo Excel, símbolos de moneda y espacios
    str = str.replace(/^=+/, '').replace(/\$/g, '').replace(/\s+/g, '');
    if (!str) return { empty: true, value: null, expr: '' };

    if (!/^[0-9.,+\-]+$/.test(str)) {
        throw new Error(`Expresión numérica inválida: "${raw}"`);
    }

    // Separar por + y - preservando el signo
    const matches = str.match(/[+\-]?[^+\-]+/g);
    if (!matches || matches.length === 0) {
        throw new Error(`Expresión vacía o inválida: "${raw}"`);
    }

    let total = 0;
    const normalizedTokens = [];

    for (const token of matches) {
        const sign = token.startsWith('-') ? -1 : 1;
        let numStr = token.replace(/^[+\-]/, '');
        if (!numStr) {
            throw new Error(`Operador incompleto en expresión: "${raw}"`);
        }

        if (decimals === 0) {
            // Para enteros (diamantes): comas siempre son separadores de miles; puntos de 3 dígitos también
            if (/^\d{1,3}(,\d{3})+$/.test(numStr)) {
                numStr = numStr.replace(/,/g, '');
            } else if (/^\d{1,3}(\.\d{3})+$/.test(numStr)) {
                numStr = numStr.replace(/\./g, '');
            } else {
                numStr = numStr.replace(/,/g, '');
            }
        } else {
            // Para decimales (USD): soportar "78,97" y "1,234.56"
            if (numStr.includes(',') && numStr.includes('.')) {
                // El último separador define el decimal
                if (numStr.lastIndexOf(',') > numStr.lastIndexOf('.')) {
                    numStr = numStr.replace(/\./g, '').replace(',', '.');
                } else {
                    numStr = numStr.replace(/,/g, '');
                }
            } else if (numStr.includes(',')) {
                const parts = numStr.split(',');
                if (parts.length === 2 && parts[1].length <= 2) {
                    numStr = `${parts[0]}.${parts[1]}`;
                } else {
                    numStr = numStr.replace(/,/g, '');
                }
            }
        }

        if (!/^\d+(\.\d+)?$/.test(numStr)) {
            throw new Error(`Número mal formado "${token}" en expresión "${raw}"`);
        }

        const val = parseFloat(numStr);
        if (!Number.isFinite(val)) {
            throw new Error(`Número fuera de rango "${token}"`);
        }
        total += sign * val;
        normalizedTokens.push((sign < 0 ? '-' : (normalizedTokens.length > 0 ? '+' : '')) + numStr);
    }

    const factor = Math.pow(10, decimals);
    const rounded = decimals === 0 ? Math.round(total) : Math.round(total * factor) / factor;

    if (!allowNegative && rounded < 0) {
        throw new Error('El resultado no puede ser negativo');
    }

    return {
        empty: false,
        value: rounded,
        expr: normalizedTokens.join('')
    };
}

function getDaysInMonth(mesKey) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(mesKey || '').trim());
    if (!m) return null;
    const year = parseInt(m[1], 10);
    const month = parseInt(m[2], 10);
    if (month < 1 || month > 12) return null;
    return {
        year,
        month,
        days: new Date(Date.UTC(year, month, 0)).getUTCDate()
    };
}

function evaluarTramo(acumulado, tramos) {
    const sorted = Array.isArray(tramos) && tramos.length > 0 ? tramos : [{ desde: 0, etiqueta: '0%', bonoPct: 0 }];
    let idx = 0;
    for (let i = 0; i < sorted.length; i++) {
        if (acumulado >= sorted[i].desde) {
            idx = i;
        }
    }
    const actual = sorted[idx];
    const maxMeta = sorted[sorted.length - 1].desde || 1;
    const siguiente = idx < sorted.length - 1 ? sorted[idx + 1] : null;
    const faltan = siguiente ? Math.max(0, siguiente.desde - acumulado) : null;
    const avanceMetaPct = maxMeta > 0 ? (acumulado / maxMeta) * 100 : 0;

    return {
        etiqueta: actual.etiqueta,
        bonoPct: actual.bonoPct,
        avanceMetaPct,
        maxMeta,
        faltanSiguiente: faltan,
        siguienteMetaObjetivo: siguiente ? siguiente.desde : null,
        esMetaMaxima: !siguiente
    };
}

function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Motor puro de cálculo del libro mensual (equivalente a todas las hojas del Excel).
 * Testeable sin conexión a BD.
 */
function calcularLibroMensual({
    mesKey,
    queens = [],
    historialPorDiaQueen = {},
    conciliacionDiariaMap = {},
    ajustesMap = {},
    sinAsignarMap = {},
    config: rawConfig = null
}) {
    const mesInfo = getDaysInMonth(mesKey);
    if (!mesInfo) {
        throw new Error(`Mes inválido: "${mesKey}". Use formato YYYY-MM.`);
    }

    const config = normalizeConfig(rawConfig);
    const { year, month, days } = mesInfo;
    const pad2 = (n) => String(n).padStart(2, '0');

    // Construir lista ordenada de bailarinas (activas + cualquiera que tenga movimientos o ajustes en este mes)
    const queensByKey = new Map();
    (queens || []).forEach(q => {
        if (!q || !q.name) return;
        const key = String(q.name).trim();
        queensByKey.set(key.toLowerCase(), {
            id: q.id || null,
            name: key,
            apodo: (q.apodo && String(q.apodo).trim()) ? String(q.apodo).trim() : key,
            color: q.color || '#ec4899',
            activo: q.activo === 1 || q.activo === true
        });
    });

    // Determinar qué queens tuvieron actividad en este mes
    const queensConActividad = new Set();
    Object.values(historialPorDiaQueen || {}).forEach(dayMap => {
        Object.entries(dayMap || {}).forEach(([qName, val]) => {
            if (Number(val) > 0) queensConActividad.add(qName.toLowerCase());
        });
    });
    Object.values(ajustesMap || {}).forEach(dayMap => {
        Object.entries(dayMap || {}).forEach(([qName, obj]) => {
            if (obj && Number(obj.ajuste) !== 0) queensConActividad.add(qName.toLowerCase());
        });
    });

    // Filtrar para mostrar activas + inactivas que tuvieron actividad/ajustes este mes
    const bailarinas = [...queensByKey.values()]
        .filter(q => q.activo || queensConActividad.has(q.name.toLowerCase()))
        .sort((a, b) => {
            if (a.activo !== b.activo) return a.activo ? -1 : 1;
            return a.name.localeCompare(b.name, 'es');
        });

    const productores = config.productores || [];
    const productoresActivos = productores.filter(p => p.activo);

    // 1. Primera pasada: construir filas diarias de Resumen Diario
    const resumenDiario = [];
    let totalTikdanceMes = 0;
    let totalAjustesMes = 0;
    let totalBailarinasMes = 0;
    let totalAppMes = 0;
    let totalUsdMes = 0;
    let totalSinAsignarMes = 0;
    let diasActivosApp = 0;
    let diasActivosBailarinas = 0;

    const porBailarinaUsdTotal = {};
    const porProductorUsdTotal = {};
    bailarinas.forEach(b => { porBailarinaUsdTotal[b.name] = 0; });
    productores.forEach(p => { porProductorUsdTotal[p.id] = 0; });

    const alertas = [];

    for (let d = 1; d <= days; d++) {
        const fecha = `${year}-${pad2(month)}-${pad2(d)}`;
        const histDia = historialPorDiaQueen[fecha] || {};
        const ajDia = ajustesMap[fecha] || {};
        const concDia = conciliacionDiariaMap[fecha] || null;
        const sinAsigDia = sinAsignarMap[fecha] || { diamantes: 0, cantidad_regalos: 0 };

        const diamantesApp = concDia && concDia.diamantes_app !== null && concDia.diamantes_app !== undefined
            ? parseInt(concDia.diamantes_app, 10)
            : null;
        const dineroUsd = concDia && concDia.dinero_usd !== null && concDia.dinero_usd !== undefined
            ? Number(concDia.dinero_usd)
            : null;
        const tasaDia = (diamantesApp !== null && dineroUsd !== null && dineroUsd > 0)
            ? diamantesApp / dineroUsd
            : null;

        let diaTikdance = 0;
        let diaAjustes = 0;
        let diaBailarinas = 0;
        const porBailarina = {};

        bailarinas.forEach(b => {
            const rawHist = parseInt(histDia[b.name] ?? histDia[b.name.toLowerCase()] ?? 0, 10) || 0;
            const ajObj = ajDia[b.name] || ajDia[b.name.toLowerCase()] || null;
            const ajuste = ajObj ? (parseInt(ajObj.ajuste, 10) || 0) : 0;
            const motivoAjuste = ajObj ? String(ajObj.motivo || '') : '';
            const diamFinal = Math.max(0, rawHist + ajuste);
            const usdVal = (diamFinal > 0 && tasaDia && tasaDia > 0) ? (diamFinal / tasaDia) : null;

            diaTikdance += rawHist;
            diaAjustes += ajuste;
            diaBailarinas += diamFinal;

            if (usdVal !== null) {
                porBailarinaUsdTotal[b.name] += usdVal;
            }

            porBailarina[b.name] = {
                diamantesTikdance: rawHist,
                ajuste,
                motivoAjuste,
                diamantes: diamFinal,
                usd: usdVal !== null ? round2(usdVal) : null,
                _usdExact: usdVal || 0
            };
        });

        const porProductor = {};
        productores.forEach(p => {
            if (!p.activo) {
                porProductor[p.id] = { diamantes: 0, usd: null, _usdExact: 0 };
            } else {
                const usdVal = (diaBailarinas > 0 && tasaDia && tasaDia > 0) ? (diaBailarinas / tasaDia) : null;
                if (usdVal !== null) porProductorUsdTotal[p.id] += usdVal;
                porProductor[p.id] = {
                    diamantes: diaBailarinas,
                    usd: usdVal !== null ? round2(usdVal) : null,
                    _usdExact: usdVal || 0
                };
            }
        });

        const diferencia = diamantesApp !== null ? (diamantesApp - diaBailarinas) : null;
        const tasaAnomala = tasaDia !== null && (tasaDia < config.alertaTasaMin || tasaDia > config.alertaTasaMax);
        const alertaSinBailarinas = diamantesApp !== null && diamantesApp > 0 && diaBailarinas === 0;
        const alertaExcesoBailarinas = diferencia !== null && diferencia < 0;

        if (diamantesApp !== null && diamantesApp > 0) diasActivosApp++;
        if (diaBailarinas > 0) diasActivosBailarinas++;

        totalTikdanceMes += diaTikdance;
        totalAjustesMes += diaAjustes;
        totalBailarinasMes += diaBailarinas;
        if (diamantesApp !== null) totalAppMes += diamantesApp;
        if (dineroUsd !== null) totalUsdMes += dineroUsd;
        totalSinAsignarMes += parseInt(sinAsigDia.diamantes, 10) || 0;

        if (alertaSinBailarinas) {
            alertas.push({
                tipo: 'warning',
                fecha,
                dia: d,
                codigo: 'SIN_BAILARINAS',
                mensaje: `Día ${d} (${fecha}): TikTok App reporta ${diamantesApp.toLocaleString('es-ES')} 💎 pero no hay diamantes registrados en bailarinas.`
            });
        }
        if (tasaAnomala) {
            alertas.push({
                tipo: 'danger',
                fecha,
                dia: d,
                codigo: 'TASA_ANOMALA',
                mensaje: `Día ${d} (${fecha}): Tasa inusual de ${round2(tasaDia)} 💎/USD (esperado ${config.alertaTasaMin}–${config.alertaTasaMax}). Revisa si faltó sumar algún bloque en USD o diamantes.`
            });
        }
        if (alertaExcesoBailarinas) {
            alertas.push({
                tipo: 'danger',
                fecha,
                dia: d,
                codigo: 'EXCESO_BAILARINAS',
                mensaje: `Día ${d} (${fecha}): Las bailarinas suman ${Math.abs(diferencia).toLocaleString('es-ES')} 💎 MÁS que TikTok App (${diaBailarinas.toLocaleString('es-ES')} vs ${diamantesApp.toLocaleString('es-ES')}).`
            });
        }

        resumenDiario.push({
            dia: d,
            fecha,
            diamantesTikdance: diaTikdance,
            ajustesTotal: diaAjustes,
            diamantesBailarinas: diaBailarinas,
            diamantesApp,
            diamantesAppExpr: concDia ? (concDia.diamantes_app_expr || (diamantesApp !== null ? String(diamantesApp) : '')) : '',
            dineroUsd: dineroUsd !== null ? round2(dineroUsd) : null,
            dineroUsdExpr: concDia ? (concDia.dinero_usd_expr || (dineroUsd !== null ? String(dineroUsd) : '')) : '',
            diferencia,
            diamantesSinAsignar: parseInt(sinAsigDia.diamantes, 10) || 0,
            regalosSinAsignar: parseInt(sinAsigDia.cantidad_regalos, 10) || 0,
            tasaDia: tasaDia !== null ? round2(tasaDia) : null,
            _tasaExact: tasaDia,
            tasaAnomala,
            alertaSinBailarinas,
            alertaExcesoBailarinas,
            nota: concDia ? String(concDia.nota || '') : '',
            porBailarina,
            porProductor
        });
    }

    const tasaPromedioMesExact = totalUsdMes > 0 ? (totalAppMes / totalUsdMes) : null;
    const tasaPromedioEfectiva = tasaPromedioMesExact || config.tasaDiamantesFallback;
    const diferenciaMes = totalAppMes - totalBailarinasMes;

    // 2. Construir hojas individuales (días 1..N + resumen) para Bailarinas
    const hojasBailarinas = {};
    const resumenMensualBailarinas = [];

    bailarinas.forEach(b => {
        let acumulado = 0;
        let totalTik = 0;
        let totalAj = 0;
        let diasActivos = 0;
        let totalUsdExact = 0;
        const diasHoja = [];

        resumenDiario.forEach(row => {
            const cell = row.porBailarina[b.name];
            const diamDia = cell.diamantes;
            totalTik += cell.diamantesTikdance;
            totalAj += cell.ajuste;

            if (diamDia > 0 || cell.ajuste !== 0) {
                if (diamDia > 0) diasActivos++;
                acumulado += diamDia;
                const tramo = evaluarTramo(acumulado, config.tramosBailarinas);
                const diamBonoAcum = Math.round(acumulado * (tramo.bonoPct / 100));
                const usdExact = cell._usdExact;
                totalUsdExact += usdExact;

                diasHoja.push({
                    dia: row.dia,
                    fecha: row.fecha,
                    tasaDia: row.tasaDia,
                    diamantesTikdance: cell.diamantesTikdance,
                    ajuste: cell.ajuste,
                    motivoAjuste: cell.motivoAjuste,
                    diamantesDia: diamDia,
                    acumulado,
                    avanceMetaPct: Math.round(tramo.avanceMetaPct),
                    metaAlcanzada: tramo.etiqueta,
                    bonoPct: tramo.bonoPct,
                    diamantesBonoAcum: diamBonoAcum,
                    faltanSiguiente: tramo.faltanSiguiente,
                    esMetaMaxima: tramo.esMetaMaxima,
                    usd: row._tasaExact ? round2(usdExact) : null
                });
            } else {
                diasHoja.push({
                    dia: row.dia,
                    fecha: row.fecha,
                    tasaDia: row.tasaDia,
                    diamantesTikdance: 0,
                    ajuste: 0,
                    motivoAjuste: '',
                    diamantesDia: null,
                    acumulado: null,
                    avanceMetaPct: null,
                    metaAlcanzada: null,
                    bonoPct: null,
                    diamantesBonoAcum: null,
                    faltanSiguiente: null,
                    esMetaMaxima: false,
                    usd: null
                });
            }
        });

        const tramoMes = evaluarTramo(acumulado, config.tramosBailarinas);
        const diamantesBono = Math.round(acumulado * (tramoMes.bonoPct / 100));

        // Valor en dinero del mes (USD): si hubo días con tasa real usamos suma diaria exacta; si nunca se cargó USD en el mes, estimamos con fallback
        const tieneTasaReal = totalUsdMes > 0;
        const valorMesUsdExact = tieneTasaReal ? totalUsdExact : (acumulado / tasaPromedioEfectiva);
        const valorBonoUsdExact = config.metodoBonoUsd === 'promedio_mensual'
            ? (diamantesBono / tasaPromedioEfectiva)
            : (valorMesUsdExact * (tramoMes.bonoPct / 100));
        const valorBonoLocal = Math.round(valorBonoUsdExact * config.tasaCambioLocal);

        const resumenInd = {
            id: b.id,
            name: b.name,
            apodo: b.apodo,
            color: b.color,
            activo: b.activo,
            tipo: 'Bailarina',
            diasActivos,
            diamantesTikdance: totalTik,
            ajustesTotal: totalAj,
            totalDiamantes: acumulado,
            participacionPct: totalBailarinasMes > 0 ? round2((acumulado / totalBailarinasMes) * 100) : 0,
            promedioDiario: diasActivos > 0 ? Math.round(acumulado / diasActivos) : 0,
            avanceMetaPct: Math.round(tramoMes.avanceMetaPct),
            metaAlcanzada: tramoMes.etiqueta,
            bonoPct: tramoMes.bonoPct,
            diamantesBono,
            valorMesUsd: round2(valorMesUsdExact),
            valorBonoUsd: round2(valorBonoUsdExact),
            valorBonoLocal,
            faltanSiguiente: tramoMes.faltanSiguiente,
            siguienteMetaObjetivo: tramoMes.siguienteMetaObjetivo,
            esMetaMaxima: tramoMes.esMetaMaxima,
            estimadoConFallback: !tieneTasaReal && acumulado > 0,
            _valorMesUsdExact: valorMesUsdExact,
            _valorBonoUsdExact: valorBonoUsdExact
        };

        hojasBailarinas[b.name] = {
            meta: b,
            dias: diasHoja,
            resumen: resumenInd
        };
        resumenMensualBailarinas.push(resumenInd);
    });

    // 3. Construir hojas individuales para Productores
    const hojasProductores = {};
    const resumenMensualProductores = [];

    productores.forEach(p => {
        let acumulado = 0;
        let diasActivos = 0;
        let totalUsdExact = 0;
        const diasHoja = [];

        resumenDiario.forEach(row => {
            const cell = row.porProductor[p.id];
            if (p.activo && cell && cell.diamantes > 0) {
                diasActivos++;
                acumulado += cell.diamantes;
                const tramo = evaluarTramo(acumulado, config.tramosProductores);
                const diamBonoAcum = Math.round(acumulado * (tramo.bonoPct / 100));
                totalUsdExact += cell._usdExact;

                diasHoja.push({
                    dia: row.dia,
                    fecha: row.fecha,
                    tasaDia: row.tasaDia,
                    diamantesDia: cell.diamantes,
                    acumulado,
                    avanceMetaPct: Math.round(tramo.avanceMetaPct),
                    metaAlcanzada: tramo.etiqueta,
                    bonoPct: tramo.bonoPct,
                    diamantesBonoAcum: diamBonoAcum,
                    faltanSiguiente: tramo.faltanSiguiente,
                    esMetaMaxima: tramo.esMetaMaxima,
                    usd: row._tasaExact ? round2(cell._usdExact) : null
                });
            } else {
                diasHoja.push({
                    dia: row.dia,
                    fecha: row.fecha,
                    tasaDia: row.tasaDia,
                    diamantesDia: null,
                    acumulado: null,
                    avanceMetaPct: null,
                    metaAlcanzada: null,
                    bonoPct: null,
                    diamantesBonoAcum: null,
                    faltanSiguiente: null,
                    esMetaMaxima: false,
                    usd: null
                });
            }
        });

        const tramoMes = p.activo
            ? evaluarTramo(acumulado, config.tramosProductores)
            : { etiqueta: 'Inactivo', bonoPct: 0, avanceMetaPct: 0, faltanSiguiente: null, siguienteMetaObjetivo: null, esMetaMaxima: false };
        const diamantesBono = p.activo ? Math.round(acumulado * (tramoMes.bonoPct / 100)) : 0;
        const tieneTasaReal = totalUsdMes > 0;
        const valorMesUsdExact = p.activo ? (tieneTasaReal ? totalUsdExact : (acumulado / tasaPromedioEfectiva)) : 0;
        const valorBonoUsdExact = p.activo
            ? (config.metodoBonoUsd === 'promedio_mensual'
                ? (diamantesBono / tasaPromedioEfectiva)
                : (valorMesUsdExact * (tramoMes.bonoPct / 100)))
            : 0;
        const valorBonoLocal = Math.round(valorBonoUsdExact * config.tasaCambioLocal);

        const resumenProd = {
            id: p.id,
            nombre: p.nombre,
            activo: p.activo,
            tipo: 'Productor',
            diasActivos,
            totalDiamantes: p.activo ? acumulado : 0,
            avanceMetaPct: p.activo ? Math.round(tramoMes.avanceMetaPct) : 0,
            metaAlcanzada: tramoMes.etiqueta,
            bonoPct: tramoMes.bonoPct,
            diamantesBono,
            valorMesUsd: round2(valorMesUsdExact),
            valorBonoUsd: round2(valorBonoUsdExact),
            valorBonoLocal,
            faltanSiguiente: tramoMes.faltanSiguiente,
            siguienteMetaObjetivo: tramoMes.siguienteMetaObjetivo,
            esMetaMaxima: tramoMes.esMetaMaxima,
            _valorMesUsdExact: valorMesUsdExact,
            _valorBonoUsdExact: valorBonoUsdExact
        };

        hojasProductores[p.id] = {
            meta: p,
            dias: diasHoja,
            resumen: resumenProd
        };
        resumenMensualProductores.push(resumenProd);
    });

    // 4. Totales Consolidados y Meta Mensual del Equipo
    const totBailDiamBono = resumenMensualBailarinas.reduce((s, r) => s + r.diamantesBono, 0);
    const totBailMesUsdExact = resumenMensualBailarinas.reduce((s, r) => s + r._valorMesUsdExact, 0);
    const totBailBonoUsdExact = resumenMensualBailarinas.reduce((s, r) => s + r._valorBonoUsdExact, 0);

    const totProdDiamBono = resumenMensualProductores.reduce((s, r) => s + r.diamantesBono, 0);
    const totProdBonoUsdExact = resumenMensualProductores.reduce((s, r) => s + r._valorBonoUsdExact, 0);

    const totalBonosDiam = totBailDiamBono + totProdDiamBono;
    const totalBonosUsdExact = totBailBonoUsdExact + totProdBonoUsdExact;
    const totalBonosLocal = Math.round(totalBonosUsdExact * config.tasaCambioLocal);

    const baseEquipo = config.baseBonoEquipo === 'app' ? totalAppMes : totalBailarinasMes;
    const avanceEquipoPct = config.metaGrupal > 0 ? Math.round((baseEquipo / config.metaGrupal) * 100) : 0;
    const metaEquipoCumplida = config.metaGrupal > 0 && baseEquipo >= config.metaGrupal;
    const faltanEquipo = Math.max(0, config.metaGrupal - baseEquipo);
    const diamBonoEquipoGanados = metaEquipoCumplida ? Math.round(baseEquipo * (config.bonoGrupalPct / 100)) : 0;
    const valorBonoEquipoUsdExact = diamBonoEquipoGanados > 0 ? (diamBonoEquipoGanados / tasaPromedioEfectiva) : 0;
    const bonoReferenciaMeta = Math.round(config.metaGrupal * (config.bonoGrupalPct / 100));

    // Limpiar campos internos privados _*
    const cleanResumenBailarinas = resumenMensualBailarinas.map(({ _valorMesUsdExact, _valorBonoUsdExact, ...rest }) => rest);
    const cleanResumenProductores = resumenMensualProductores.map(({ _valorMesUsdExact, _valorBonoUsdExact, ...rest }) => rest);
    const cleanResumenDiario = resumenDiario.map(({ _tasaExact, porBailarina, porProductor, ...rest }) => {
        const pb = {};
        Object.entries(porBailarina).forEach(([k, { _usdExact, ...v }]) => { pb[k] = v; });
        const pp = {};
        Object.entries(porProductor).forEach(([k, { _usdExact, ...v }]) => { pp[k] = v; });
        return { ...rest, porBailarina: pb, porProductor: pp };
    });

    const porBailarinaUsdRounded = {};
    Object.entries(porBailarinaUsdTotal).forEach(([k, v]) => { porBailarinaUsdRounded[k] = round2(v); });
    const porProductorUsdRounded = {};
    Object.entries(porProductorUsdTotal).forEach(([k, v]) => { porProductorUsdRounded[k] = round2(v); });

    return {
        mesKey,
        year,
        month,
        diasEnMes: days,
        config,
        bailarinas,
        productores,
        productoresActivos,
        alertas,
        resumenDiario: cleanResumenDiario,
        totalesDiario: {
            diamantesTikdance: totalTikdanceMes,
            ajustesTotal: totalAjustesMes,
            diamantesBailarinas: totalBailarinasMes,
            diamantesApp: totalAppMes,
            diferencia: diferenciaMes,
            dineroUsd: round2(totalUsdMes),
            tasaPromedioMes: tasaPromedioMesExact !== null ? round2(tasaPromedioMesExact) : null,
            diamantesSinAsignar: totalSinAsignarMes,
            diasActivosApp,
            diasActivosBailarinas,
            porBailarinaUsd: porBailarinaUsdRounded,
            porProductorUsd: porProductorUsdRounded
        },
        resumenMensual: {
            bailarinas: cleanResumenBailarinas,
            productores: cleanResumenProductores,
            totalesBailarinas: {
                totalDiamantes: totalBailarinasMes,
                diamantesBono: totBailDiamBono,
                valorMesUsd: round2(totBailMesUsdExact),
                valorBonoUsd: round2(totBailBonoUsdExact),
                valorBonoLocal: Math.round(totBailBonoUsdExact * config.tasaCambioLocal)
            },
            totalesProductores: {
                diamantesBono: totProdDiamBono,
                valorBonoUsd: round2(totProdBonoUsdExact),
                valorBonoLocal: Math.round(totProdBonoUsdExact * config.tasaCambioLocal)
            },
            totalBonosPagar: {
                diamantesBono: totalBonosDiam,
                valorBonoUsd: round2(totalBonosUsdExact),
                valorBonoLocal: totalBonosLocal,
                porcentajeSobreIngreso: totBailMesUsdExact > 0 ? round2((totalBonosUsdExact / totBailMesUsdExact) * 100) : 0
            },
            metaEquipo: {
                metaDiamantes: config.metaGrupal,
                baseTipo: config.baseBonoEquipo,
                totalConseguido: baseEquipo,
                diamantesAppRef: totalAppMes,
                avancePct: avanceEquipoPct,
                cumplida: metaEquipoCumplida,
                faltan: faltanEquipo,
                bonoPct: config.bonoGrupalPct,
                diamantesBonoGanados: diamBonoEquipoGanados,
                valorBonoUsd: round2(valorBonoEquipoUsdExact),
                valorBonoLocal: Math.round(valorBonoEquipoUsdExact * config.tasaCambioLocal),
                bonoReferenciaMeta
            }
        },
        hojasIndividuales: {
            bailarinas: hojasBailarinas,
            productores: hojasProductores
        }
    };
}

// ═══════════════════════════════════════════════════════════════════
//  Capa de Persistencia PostgreSQL
// ═══════════════════════════════════════════════════════════════════

async function ensureTables(queryFn = defaultQuery) {
    if (_tablesEnsuredPromise) return _tablesEnsuredPromise;
    _tablesEnsuredPromise = (async () => {
        try {
            await queryFn(`
                CREATE TABLE IF NOT EXISTS conciliacion_diaria (
                    id SERIAL PRIMARY KEY,
                    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    fecha DATE NOT NULL,
                    diamantes_app INT,
                    diamantes_app_expr VARCHAR(120) NOT NULL DEFAULT '',
                    dinero_usd NUMERIC(12, 2),
                    dinero_usd_expr VARCHAR(120) NOT NULL DEFAULT '',
                    nota TEXT NOT NULL DEFAULT '',
                    updated_by VARCHAR(50) NOT NULL DEFAULT '',
                    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                    CONSTRAINT uq_conciliacion_diaria UNIQUE (user_id, fecha)
                )
            `);
            await queryFn(`
                CREATE TABLE IF NOT EXISTS conciliacion_ajustes_queen (
                    id SERIAL PRIMARY KEY,
                    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    fecha DATE NOT NULL,
                    queen_id INT NOT NULL REFERENCES queens(id) ON DELETE CASCADE,
                    ajuste_diamantes INT NOT NULL DEFAULT 0,
                    motivo TEXT NOT NULL DEFAULT '',
                    updated_by VARCHAR(50) NOT NULL DEFAULT '',
                    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                    CONSTRAINT uq_conciliacion_ajuste_queen UNIQUE (user_id, fecha, queen_id)
                )
            `);
            await queryFn(`
                CREATE TABLE IF NOT EXISTS conciliacion_config_mensual (
                    id SERIAL PRIMARY KEY,
                    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    mes_key VARCHAR(7) NOT NULL,
                    config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                    updated_by VARCHAR(50) NOT NULL DEFAULT '',
                    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                    CONSTRAINT uq_conciliacion_config_mes UNIQUE (user_id, mes_key)
                )
            `);
            await queryFn(`
                CREATE TABLE IF NOT EXISTS conciliacion_sin_asignar_diario (
                    id SERIAL PRIMARY KEY,
                    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    fecha DATE NOT NULL,
                    diamantes INT NOT NULL DEFAULT 0,
                    cantidad_regalos INT NOT NULL DEFAULT 0,
                    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                    CONSTRAINT uq_conciliacion_sin_asignar UNIQUE (user_id, fecha)
                )
            `);
            await queryFn(`CREATE INDEX IF NOT EXISTS idx_conciliacion_diaria_lookup ON conciliacion_diaria(user_id, fecha)`);
            await queryFn(`CREATE INDEX IF NOT EXISTS idx_conciliacion_ajustes_lookup ON conciliacion_ajustes_queen(user_id, fecha)`);
            await queryFn(`CREATE INDEX IF NOT EXISTS idx_conciliacion_sin_asignar_lookup ON conciliacion_sin_asignar_diario(user_id, fecha)`);

            // Habilitar RLS siguiendo el estándar de Supabase en schema.sql
            for (const tbl of ['conciliacion_diaria', 'conciliacion_ajustes_queen', 'conciliacion_config_mensual', 'conciliacion_sin_asignar_diario']) {
                await queryFn(`ALTER TABLE public.${tbl} ENABLE ROW LEVEL SECURITY`).catch(() => {});
            }
        } catch (err) {
            _tablesEnsuredPromise = null;
            throw err;
        }
    })();
    return _tablesEnsuredPromise;
}

async function registrarRegaloSinAsignar(db, diamantes, queryFn = defaultQuery) {
    try {
        const pts = parseInt(diamantes, 10) || 0;
        if (!db || pts <= 0) return;
        const uId = typeof db.ensureUserId === 'function' ? await db.ensureUserId() : db.userId;
        if (!uId) return;
        await ensureTables(queryFn);
        const tz = typeof db.getTimezone === 'function' ? db.getTimezone() : getTimezone();
        const { diaStr } = getLocalDateStrings(tz);
        await queryFn(
            `INSERT INTO conciliacion_sin_asignar_diario (user_id, fecha, diamantes, cantidad_regalos, updated_at)
             VALUES ($1, $2::date, $3, 1, CURRENT_TIMESTAMP)
             ON CONFLICT (user_id, fecha)
             DO UPDATE SET
                 diamantes = conciliacion_sin_asignar_diario.diamantes + EXCLUDED.diamantes,
                 cantidad_regalos = conciliacion_sin_asignar_diario.cantidad_regalos + 1,
                 updated_at = CURRENT_TIMESTAMP`,
            [uId, diaStr, pts]
        );
    } catch (e) {
        console.error('⚠️ Error en registrarRegaloSinAsignar:', e.message);
    }
}

async function obtenerConfigMes(uId, mesKey, queryFn = defaultQuery) {
    // 1. Buscar config exacta del mes
    const exactRes = await queryFn(
        `SELECT config_json FROM conciliacion_config_mensual WHERE user_id = $1 AND mes_key = $2 LIMIT 1`,
        [uId, mesKey]
    );
    if (exactRes.rows && exactRes.rows.length > 0 && exactRes.rows[0].config_json) {
        return {
            config: normalizeConfig(exactRes.rows[0].config_json),
            heredadoDe: null
        };
    }

    // 2. Heredar del mes anterior más reciente configurado (sin alterar meses cerrados)
    const prevRes = await queryFn(
        `SELECT mes_key, config_json FROM conciliacion_config_mensual
         WHERE user_id = $1 AND mes_key <= $2
         ORDER BY mes_key DESC LIMIT 1`,
        [uId, mesKey]
    );
    if (prevRes.rows && prevRes.rows.length > 0 && prevRes.rows[0].config_json) {
        return {
            config: normalizeConfig(prevRes.rows[0].config_json),
            heredadoDe: prevRes.rows[0].mes_key
        };
    }

    // 3. Cualquier config más reciente de la cuenta como respaldo
    const anyRes = await queryFn(
        `SELECT mes_key, config_json FROM conciliacion_config_mensual
         WHERE user_id = $1 ORDER BY mes_key DESC LIMIT 1`,
        [uId]
    );
    if (anyRes.rows && anyRes.rows.length > 0 && anyRes.rows[0].config_json) {
        return {
            config: normalizeConfig(anyRes.rows[0].config_json),
            heredadoDe: anyRes.rows[0].mes_key
        };
    }

    return { config: getDefaultConfig(), heredadoDe: null };
}

async function getControlMensual(db, mesKeyInput = null, queryFn = defaultQuery) {
    const tz = typeof db.getTimezone === 'function' ? db.getTimezone() : getTimezone();
    const { mesStr: mesActual } = getLocalDateStrings(tz);
    const mesKey = (mesKeyInput && /^\d{4}-\d{2}$/.test(String(mesKeyInput).trim()))
        ? String(mesKeyInput).trim()
        : mesActual;

    const uId = await db.ensureUserId();
    if (!uId) {
        throw new Error('Usuario no encontrado en base de datos');
    }

    await ensureTables(queryFn);

    const mesInfo = getDaysInMonth(mesKey);
    const pad2 = (n) => String(n).padStart(2, '0');
    const fechaDesde = `${mesInfo.year}-${pad2(mesInfo.month)}-01`;
    const fechaHasta = `${mesInfo.year}-${pad2(mesInfo.month)}-${pad2(mesInfo.days)}`;

    const [queensRes, histRes, concRes, ajRes, sinAsigRes, configInfo] = await Promise.all([
        queryFn(`SELECT id, name, apodo, color, activo FROM queens WHERE user_id = $1 ORDER BY activo DESC, name ASC`, [uId]),
        queryFn(`
            SELECT TO_CHAR(h.timestamp AT TIME ZONE $2, 'YYYY-MM-DD') AS fecha,
                   q.name AS queen_name,
                   COALESCE(SUM(h.diamonds), 0)::bigint AS total_diamantes
            FROM historial_regalos h
            JOIN queens q ON h.queen_id = q.id
            WHERE h.user_id = $1
              AND TO_CHAR(h.timestamp AT TIME ZONE $2, 'YYYY-MM') = $3
            GROUP BY fecha, q.name
        `, [uId, tz, mesKey]),
        queryFn(`
            SELECT TO_CHAR(fecha, 'YYYY-MM-DD') AS fecha,
                   diamantes_app, diamantes_app_expr, dinero_usd, dinero_usd_expr, nota, updated_by, updated_at
            FROM conciliacion_diaria
            WHERE user_id = $1 AND fecha >= $2::date AND fecha <= $3::date
        `, [uId, fechaDesde, fechaHasta]),
        queryFn(`
            SELECT TO_CHAR(a.fecha, 'YYYY-MM-DD') AS fecha,
                   q.name AS queen_name,
                   a.ajuste_diamantes, a.motivo, a.updated_by, a.updated_at
            FROM conciliacion_ajustes_queen a
            JOIN queens q ON a.queen_id = q.id
            WHERE a.user_id = $1 AND a.fecha >= $2::date AND a.fecha <= $3::date
        `, [uId, fechaDesde, fechaHasta]),
        queryFn(`
            SELECT TO_CHAR(fecha, 'YYYY-MM-DD') AS fecha,
                   diamantes, cantidad_regalos
            FROM conciliacion_sin_asignar_diario
            WHERE user_id = $1 AND fecha >= $2::date AND fecha <= $3::date
        `, [uId, fechaDesde, fechaHasta]),
        obtenerConfigMes(uId, mesKey, queryFn)
    ]);

    const historialPorDiaQueen = {};
    (histRes.rows || []).forEach(r => {
        if (!historialPorDiaQueen[r.fecha]) historialPorDiaQueen[r.fecha] = {};
        historialPorDiaQueen[r.fecha][r.queen_name] = parseInt(r.total_diamantes, 10) || 0;
    });

    const conciliacionDiariaMap = {};
    (concRes.rows || []).forEach(r => {
        conciliacionDiariaMap[r.fecha] = r;
    });

    const ajustesMap = {};
    (ajRes.rows || []).forEach(r => {
        if (!ajustesMap[r.fecha]) ajustesMap[r.fecha] = {};
        ajustesMap[r.fecha][r.queen_name] = {
            ajuste: parseInt(r.ajuste_diamantes, 10) || 0,
            motivo: r.motivo || ''
        };
    });

    const sinAsignarMap = {};
    (sinAsigRes.rows || []).forEach(r => {
        sinAsignarMap[r.fecha] = {
            diamantes: parseInt(r.diamantes, 10) || 0,
            cantidad_regalos: parseInt(r.cantidad_regalos, 10) || 0
        };
    });

    const libro = calcularLibroMensual({
        mesKey,
        queens: queensRes.rows || [],
        historialPorDiaQueen,
        conciliacionDiariaMap,
        ajustesMap,
        sinAsignarMap,
        config: configInfo.config
    });

    return {
        ...libro,
        configHeredadoDe: configInfo.heredadoDe,
        timezone: tz
    };
}

async function guardarDiasConciliacion(db, items, updatedBy = 'admin', queryFn = defaultQuery) {
    const uId = await db.ensureUserId();
    if (!uId) throw new Error('Usuario no encontrado');
    await ensureTables(queryFn);

    const list = Array.isArray(items) ? items : [items];
    const resultados = [];

    for (const item of list) {
        if (!item || !/^\d{4}-\d{2}-\d{2}$/.test(String(item.fecha || '').trim())) {
            throw new Error(`Fecha inválida: "${item && item.fecha}"`);
        }
        const fecha = String(item.fecha).trim();
        const diamParsed = parseSumExpression(item.diamantesApp, { allowNegative: false, decimals: 0 });
        const usdParsed = parseSumExpression(item.dineroUsd, { allowNegative: false, decimals: 2 });
        const nota = String(item.nota || '').trim().slice(0, 500);

        if (diamParsed.empty && usdParsed.empty && !nota) {
            await queryFn(
                `DELETE FROM conciliacion_diaria WHERE user_id = $1 AND fecha = $2::date`,
                [uId, fecha]
            );
            resultados.push({ fecha, deleted: true });
        } else {
            await queryFn(
                `INSERT INTO conciliacion_diaria (
                    user_id, fecha, diamantes_app, diamantes_app_expr, dinero_usd, dinero_usd_expr, nota, updated_by, updated_at
                 )
                 VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP)
                 ON CONFLICT (user_id, fecha)
                 DO UPDATE SET
                    diamantes_app = EXCLUDED.diamantes_app,
                    diamantes_app_expr = EXCLUDED.diamantes_app_expr,
                    dinero_usd = EXCLUDED.dinero_usd,
                    dinero_usd_expr = EXCLUDED.dinero_usd_expr,
                    nota = EXCLUDED.nota,
                    updated_by = EXCLUDED.updated_by,
                    updated_at = CURRENT_TIMESTAMP`,
                [
                    uId,
                    fecha,
                    diamParsed.value,
                    diamParsed.expr,
                    usdParsed.value,
                    usdParsed.expr,
                    nota,
                    String(updatedBy || 'admin').slice(0, 50)
                ]
            );
            resultados.push({
                fecha,
                diamantesApp: diamParsed.value,
                diamantesAppExpr: diamParsed.expr,
                dineroUsd: usdParsed.value,
                dineroUsdExpr: usdParsed.expr,
                nota
            });
        }
    }

    return resultados;
}

async function guardarAjusteQueen(db, { fecha, queenName, ajuste, motivo = '' }, updatedBy = 'admin', queryFn = defaultQuery) {
    const uId = await db.ensureUserId();
    if (!uId) throw new Error('Usuario no encontrado');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '').trim())) {
        throw new Error('Fecha inválida (use YYYY-MM-DD)');
    }
    const cleanQueen = String(queenName || '').trim();
    if (!cleanQueen) throw new Error('Debe especificar la bailarina');

    await ensureTables(queryFn);

    const qRes = await queryFn(
        `SELECT id, name FROM queens WHERE user_id = $1 AND LOWER(name) = LOWER($2) LIMIT 1`,
        [uId, cleanQueen]
    );
    if (!qRes.rows || qRes.rows.length === 0) {
        throw new Error(`Bailarina "${cleanQueen}" no encontrada`);
    }
    const queenId = qRes.rows[0].id;
    const ajParsed = parseSumExpression(ajuste, { allowNegative: true, decimals: 0 });
    const ajVal = ajParsed.empty ? 0 : ajParsed.value;
    const cleanMotivo = String(motivo || '').trim().slice(0, 300);

    if (ajVal === 0 && !cleanMotivo) {
        await queryFn(
            `DELETE FROM conciliacion_ajustes_queen WHERE user_id = $1 AND fecha = $2::date AND queen_id = $3`,
            [uId, fecha, queenId]
        );
        return { fecha, queenName: qRes.rows[0].name, ajuste: 0, motivo: '', deleted: true };
    }

    await queryFn(
        `INSERT INTO conciliacion_ajustes_queen (user_id, fecha, queen_id, ajuste_diamantes, motivo, updated_by, updated_at)
         VALUES ($1, $2::date, $3, $4, $5, $6, CURRENT_TIMESTAMP)
         ON CONFLICT (user_id, fecha, queen_id)
         DO UPDATE SET
            ajuste_diamantes = EXCLUDED.ajuste_diamantes,
            motivo = EXCLUDED.motivo,
            updated_by = EXCLUDED.updated_by,
            updated_at = CURRENT_TIMESTAMP`,
        [uId, fecha, queenId, ajVal, cleanMotivo, String(updatedBy || 'admin').slice(0, 50)]
    );

    return { fecha, queenName: qRes.rows[0].name, ajuste: ajVal, motivo: cleanMotivo };
}

async function guardarConfigMensual(db, mesKey, rawConfig, updatedBy = 'admin', queryFn = defaultQuery) {
    if (!/^\d{4}-\d{2}$/.test(String(mesKey || '').trim())) {
        throw new Error('Mes inválido (use YYYY-MM)');
    }
    const uId = await db.ensureUserId();
    if (!uId) throw new Error('Usuario no encontrado');
    await ensureTables(queryFn);

    const normalized = normalizeConfig(rawConfig);
    await queryFn(
        `INSERT INTO conciliacion_config_mensual (user_id, mes_key, config_json, updated_by, updated_at)
         VALUES ($1, $2, $3::jsonb, $4, CURRENT_TIMESTAMP)
         ON CONFLICT (user_id, mes_key)
         DO UPDATE SET
            config_json = EXCLUDED.config_json,
            updated_by = EXCLUDED.updated_by,
            updated_at = CURRENT_TIMESTAMP`,
        [uId, mesKey, JSON.stringify(normalized), String(updatedBy || 'admin').slice(0, 50)]
    );
    return normalized;
}

async function getDetalleDia(db, fecha, queryFn = defaultQuery) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '').trim())) {
        throw new Error('Fecha inválida (use YYYY-MM-DD)');
    }
    const uId = await db.ensureUserId();
    if (!uId) throw new Error('Usuario no encontrado');
    const tz = typeof db.getTimezone === 'function' ? db.getTimezone() : getTimezone();
    await ensureTables(queryFn);

    const [porQueenRes, porHoraRes, topRegalosRes, concRes, sinAsigRes] = await Promise.all([
        queryFn(`
            SELECT q.name AS queen_name, q.apodo, q.color,
                   COALESCE(SUM(h.diamonds), 0)::bigint AS total_diamantes,
                   COUNT(h.id)::int AS cantidad_regalos
            FROM historial_regalos h
            JOIN queens q ON h.queen_id = q.id
            WHERE h.user_id = $1 AND (h.timestamp AT TIME ZONE $2)::date = $3::date
            GROUP BY q.name, q.apodo, q.color
            ORDER BY total_diamantes DESC
        `, [uId, tz, fecha]),
        queryFn(`
            SELECT LPAD(EXTRACT(HOUR FROM h.timestamp AT TIME ZONE $2)::text, 2, '0') AS hora,
                   COALESCE(SUM(h.diamonds), 0)::bigint AS total_diamantes,
                   COUNT(h.id)::int AS cantidad_regalos
            FROM historial_regalos h
            WHERE h.user_id = $1 AND (h.timestamp AT TIME ZONE $2)::date = $3::date
            GROUP BY hora
            ORDER BY hora ASC
        `, [uId, tz, fecha]),
        queryFn(`
            SELECT h.gift_name, h.viewer_name, q.name AS queen_name,
                   h.diamonds, TO_CHAR(h.timestamp AT TIME ZONE $2, 'HH24:MI:SS') AS hora
            FROM historial_regalos h
            JOIN queens q ON h.queen_id = q.id
            WHERE h.user_id = $1 AND (h.timestamp AT TIME ZONE $2)::date = $3::date
            ORDER BY h.diamonds DESC, h.id DESC
            LIMIT 25
        `, [uId, tz, fecha]),
        queryFn(`
            SELECT diamantes_app, diamantes_app_expr, dinero_usd, dinero_usd_expr, nota
            FROM conciliacion_diaria
            WHERE user_id = $1 AND fecha = $2::date
            LIMIT 1
        `, [uId, fecha]),
        queryFn(`
            SELECT diamantes, cantidad_regalos
            FROM conciliacion_sin_asignar_diario
            WHERE user_id = $1 AND fecha = $2::date
            LIMIT 1
        `, [uId, fecha])
    ]);

    return {
        fecha,
        porQueen: (porQueenRes.rows || []).map(r => ({
            queen_name: r.queen_name,
            apodo: r.apodo || r.queen_name,
            color: r.color || '#ec4899',
            total_diamantes: parseInt(r.total_diamantes, 10) || 0,
            cantidad_regalos: parseInt(r.cantidad_regalos, 10) || 0
        })),
        porHora: (porHoraRes.rows || []).map(r => ({
            hora: `${r.hora}:00`,
            total_diamantes: parseInt(r.total_diamantes, 10) || 0,
            cantidad_regalos: parseInt(r.cantidad_regalos, 10) || 0
        })),
        topRegalos: (topRegalosRes.rows || []).map(r => ({
            ...r,
            diamonds: parseInt(r.diamonds, 10) || 0
        })),
        conciliacion: (concRes.rows && concRes.rows[0]) || null,
        sinAsignar: (sinAsigRes.rows && sinAsigRes.rows[0])
            ? {
                diamantes: parseInt(sinAsigRes.rows[0].diamantes, 10) || 0,
                cantidad_regalos: parseInt(sinAsigRes.rows[0].cantidad_regalos, 10) || 0
            }
            : { diamantes: 0, cantidad_regalos: 0 }
    };
}

function csvEsc(val) {
    if (val === null || val === undefined) return '';
    const s = String(val);
    if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes(';')) {
        return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
}

function generarCsvMensual(libro, streamerName = '') {
    const lines = [];
    const pushRow = (arr) => lines.push(arr.map(csvEsc).join(','));
    const moneda = (libro.config && libro.config.monedaLocal) || 'COP';

    pushRow([`CONTROL MENSUAL Y CONCILIACION - ${streamerName.toUpperCase()}`, `Mes: ${libro.mesKey}`, `TRM (${moneda}): ${libro.config.tasaCambioLocal}`]);
    pushRow([]);

    // 1. Resumen Mensual
    pushRow(['=== RESUMEN MENSUAL ===']);
    pushRow([
        'Nombre', 'Tipo', 'Dias activos', 'Diamantes TikDance', 'Ajustes manuales',
        'Total diamantes', '% Participacion', 'Avance meta %', 'Tramo alcanzado',
        'Bonificacion %', 'Diamantes bono', 'Valor mes (USD)', 'Valor bono (USD)',
        `Valor bono (${moneda})`, 'Faltan siguiente meta'
    ]);

    libro.resumenMensual.bailarinas.forEach(b => {
        pushRow([
            b.apodo || b.name, 'Bailarina', b.diasActivos, b.diamantesTikdance, b.ajustesTotal,
            b.totalDiamantes, `${b.participacionPct}%`, `${b.avanceMetaPct}%`, b.metaAlcanzada,
            `${b.bonoPct}%`, b.diamantesBono, b.valorMesUsd.toFixed(2), b.valorBonoUsd.toFixed(2),
            b.valorBonoLocal, b.esMetaMaxima ? 'Meta maxima' : b.faltanSiguiente
        ]);
    });
    libro.resumenMensual.productores.forEach(p => {
        pushRow([
            p.nombre, p.activo ? 'Productor' : 'Productor (Inactivo)', p.diasActivos, '', '',
            p.totalDiamantes, '', `${p.avanceMetaPct}%`, p.metaAlcanzada,
            `${p.bonoPct}%`, p.diamantesBono, p.valorMesUsd.toFixed(2), p.valorBonoUsd.toFixed(2),
            p.valorBonoLocal, p.esMetaMaxima ? 'Meta maxima' : (p.faltanSiguiente ?? '')
        ]);
    });
    const tb = libro.resumenMensual.totalesBailarinas;
    const tbon = libro.resumenMensual.totalBonosPagar;
    pushRow(['TOTAL BAILARINAS', '', '', libro.totalesDiario.diamantesTikdance, libro.totalesDiario.ajustesTotal, tb.totalDiamantes, '100%', '', '', '', tb.diamantesBono, tb.valorMesUsd.toFixed(2), tb.valorBonoUsd.toFixed(2), tb.valorBonoLocal, '']);
    pushRow(['TOTAL BONIFICACIONES A PAGAR', '', '', '', '', '', '', '', '', '', tbon.diamantesBono, '', tbon.valorBonoUsd.toFixed(2), tbon.valorBonoLocal, '']);
    pushRow([]);

    // 2. Meta Mensual del Equipo
    const me = libro.resumenMensual.metaEquipo;
    pushRow(['=== META MENSUAL DEL EQUIPO ===']);
    pushRow(['Meta diamantes', me.metaDiamantes, 'Conseguido', me.totalConseguido, 'App referencia', me.diamantesAppRef, 'Avance', `${me.avancePct}%`, 'Cumplida', me.cumplida ? 'SI' : 'NO', 'Faltan', me.faltan, `Bono (${me.bonoPct}%) USD`, me.valorBonoUsd.toFixed(2)]);
    pushRow([]);

    // 3. Resumen Diario (Conciliacion)
    pushRow(['=== RESUMEN DIARIO Y CONCILIACION ===']);
    const headerDiario = [
        'Dia', 'Fecha', 'Diamantes TikDance', 'Ajustes', 'Total Bailarinas',
        'Diamantes App (Manual)', 'Diferencia (App - Bailarinas)', 'Sin asignar (Live)',
        'Dinero USD (Manual)', 'Diamantes por 1 USD', 'Motivo / Nota'
    ];
    libro.bailarinas.forEach(b => headerDiario.push(`${b.apodo || b.name} (Diam)`));
    libro.bailarinas.forEach(b => headerDiario.push(`${b.apodo || b.name} (USD)`));
    pushRow(headerDiario);

    libro.resumenDiario.forEach(r => {
        const rowArr = [
            r.dia, r.fecha, r.diamantesTikdance, r.ajustesTotal, r.diamantesBailarinas,
            r.diamantesApp ?? '', r.diferencia ?? '', r.diamantesSinAsignar || '',
            r.dineroUsd !== null ? r.dineroUsd.toFixed(2) : '', r.tasaDia ?? '', r.nota || ''
        ];
        libro.bailarinas.forEach(b => rowArr.push(r.porBailarina[b.name]?.diamantes || ''));
        libro.bailarinas.forEach(b => {
            const u = r.porBailarina[b.name]?.usd;
            rowArr.push(u !== null && u !== undefined ? u.toFixed(2) : '');
        });
        pushRow(rowArr);
    });

    const td = libro.totalesDiario;
    const totalRow = [
        'TOTAL', '', td.diamantesTikdance, td.ajustesTotal, td.diamantesBailarinas,
        td.diamantesApp, td.diferencia, td.diamantesSinAsignar,
        td.dineroUsd.toFixed(2), td.tasaPromedioMes ?? '', ''
    ];
    libro.bailarinas.forEach(b => {
        const rb = libro.resumenMensual.bailarinas.find(x => x.name === b.name);
        totalRow.push(rb ? rb.totalDiamantes : 0);
    });
    libro.bailarinas.forEach(b => {
        totalRow.push((td.porBailarinaUsd[b.name] || 0).toFixed(2));
    });
    pushRow(totalRow);

    return '\uFEFF' + lines.join('\r\n');
}

module.exports = {
    getDefaultConfig,
    normalizeConfig,
    parseSumExpression,
    getDaysInMonth,
    evaluarTramo,
    calcularLibroMensual,
    ensureTables,
    registrarRegaloSinAsignar,
    getControlMensual,
    guardarDiasConciliacion,
    guardarAjusteQueen,
    guardarConfigMensual,
    getDetalleDia,
    generarCsvMensual
};
