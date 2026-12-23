const { query } = require('./src/config/dbPool');

class DBInstance {
    constructor(username, userId = null) {
        this.username = username;
        this.userId = userId;
        this.cacheQueens = [];
        this.cacheAliases = [];
        this.cacheGrupos = [];
        this.cacheConfig = {};
        this.cacheSonidos = {};
        this.cacheRegalosCustom = [];
        this.cacheDinamicas = [];
        this._initPromise = null;
        this._syncPromise = null;
        this._lastSyncTime = 0;
        this._pendingWrites = new Set();
    }

    _trackWrite(promise) {
        this._pendingWrites.add(promise);
        const cleanup = () => this._pendingWrites.delete(promise);
        promise.then(cleanup, cleanup);
        return promise;
    }

    close() {
        // No-op para compatibilidad
    }

    async ensureUserId() {
        if (this.userId) return this.userId;
        try {
            let res = await query('SELECT u.id, a.slug as agency_slug FROM users u LEFT JOIN agencies a ON u.agency_id = a.id WHERE LOWER(u.username) = LOWER($1)', [this.username]);
            if (res.rows.length === 0) {
                const crypto = require('crypto');
                const salt = crypto.randomBytes(16).toString('hex');
                const hashed = `${salt}:${crypto.pbkdf2Sync(this.username, salt, 1000, 64, 'sha512').toString('hex')}`;
                const instRes = await query('INSERT INTO users (username, password, name) VALUES ($1, $2, $3) RETURNING id', [this.username.toLowerCase(), hashed, this.username]);
                if (instRes.rows.length > 0) this.userId = instRes.rows[0].id;
                this.agencySlug = (this.username && this.username.toLowerCase().includes('cosmic')) ? 'cosmic' : 'urbanqueens';
            } else {
                this.userId = res.rows[0].id;
                this.agencySlug = res.rows[0].agency_slug || ((this.username && this.username.toLowerCase().includes('cosmic')) ? 'cosmic' : 'urbanqueens');
            }
        } catch (e) {
            console.error('Error en ensureUserId:', e.message);
        }
        return this.userId;
    }

    async init(userId) {
        if (userId) this.userId = userId;
        if (this._initPromise) return this._initPromise;
        if (this._initialized && !userId) return;
        this._initPromise = (async () => {
            try {
                await this.ensureUserId();
                await this.cargarCache();
                this._initialized = true;
            } finally {
                this._initPromise = null;
            }
        })();
        return this._initPromise;
    }

    async cargarCache() {
        const uId = await this.ensureUserId();
        if (!uId) return;
        try {
            const [qRes, aRes, gRes, cRes, sRes, rcRes, rlRes] = await Promise.all([
                query('SELECT * FROM queens WHERE user_id = $1 ORDER BY activo DESC, name', [uId]),
                query('SELECT a.alias_name, q.name as queen_name FROM aliases a JOIN queens q ON a.queen_id = q.id WHERE q.user_id = $1', [uId]),
                query('SELECT * FROM grupos WHERE user_id = $1 ORDER BY nombre', [uId]),
                query('SELECT * FROM config WHERE user_id = $1', [uId]),
                query('SELECT evento, url FROM sonidos WHERE user_id = $1', [uId]),
                query('SELECT * FROM regalos_custom WHERE user_id = $1 ORDER BY COALESCE(orden, 0) ASC, id DESC', [uId]),
                query('SELECT * FROM regalos_listas WHERE user_id = $1 ORDER BY id ASC', [uId]).catch(() => ({ rows: [] }))
            ]);

            this.cacheQueens = qRes.rows;
            this.cacheAliases = aRes.rows;
            this.cacheGrupos = gRes.rows;
            this.cacheConfig = {};
            cRes.rows.forEach(r => { this.cacheConfig[r.clave] = r.valor; });
            this.cacheSonidos = {};
            sRes.rows.forEach(r => { this.cacheSonidos[r.evento] = r.url; });

            // Manejo de listas de regalos en DB
            let listas = (rlRes && rlRes.rows) || [];
            if (listas.length === 0) {
                try {
                    const checkExisting = await query('SELECT * FROM regalos_listas WHERE user_id = $1 ORDER BY id ASC', [uId]);
                    if (checkExisting.rows && checkExisting.rows.length > 0) {
                        listas = checkExisting.rows;
                    } else {
                        const insL = await query('INSERT INTO regalos_listas (user_id, nombre, activa) VALUES ($1, $2, 1) RETURNING *', [uId, 'Lista Principal']);
                        if (insL.rows && insL.rows.length > 0) {
                            listas = insL.rows;
                        }
                    }
                } catch (e) {
                    console.error('Error creando lista inicial en DB:', e.message);
                }
            }

            // Asegurar que al menos una lista esté activa
            if (listas.length > 0 && !listas.some(l => l.activa === 1)) {
                listas[0].activa = 1;
                await query('UPDATE regalos_listas SET activa = 1 WHERE user_id = $1 AND id = $2', [uId, listas[0].id]).catch(() => {});
            }
            this.cacheRegalosListas = listas;

            // Si hay regalos antiguos con lista_id NULL, asociarlos a la lista activa
            const activeList = listas.find(l => l.activa === 1) || listas[0];
            if (activeList) {
                const nullGifts = rcRes.rows.filter(r => r.lista_id === null || r.lista_id === undefined);
                if (nullGifts.length > 0) {
                    await query('UPDATE regalos_custom SET lista_id = $1 WHERE user_id = $2 AND lista_id IS NULL', [activeList.id, uId]).catch(() => {});
                    nullGifts.forEach(r => { r.lista_id = activeList.id; });
                }
            }

            this.cacheRegalosCustom = rcRes.rows;
            await this.sincronizarRankingsDesdeHistorial();
        } catch (e) {
            console.error(`⚠️ Error cargando cache desde Supabase para ${this.username}:`, e.message);
        }
    }

    async recargarQueensCache() {
        const uId = await this.ensureUserId();
        if (!uId) return;
        const qRes = await query('SELECT * FROM queens WHERE user_id = $1 ORDER BY activo DESC, name', [uId]);
        this.cacheQueens = qRes.rows;
        await this.sincronizarRankingsDesdeHistorial();
    }

    async initQueens(queensArray) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        try {
            const countRes = await query('SELECT COUNT(*) as total FROM queens WHERE user_id = $1', [uId]);
            if (parseInt(countRes.rows[0].total) > 0) return;

            const colores = { Amy: '#ff1493', Ray: '#ffd700', Nucita: '#00ffff', Venus: '#b026ff' };
            for (const name of queensArray) {
                await query(
                    'INSERT INTO queens (user_id, name, color, activo) VALUES ($1, $2, $3, 1) ON CONFLICT (user_id, name) DO NOTHING',
                    [uId, name, colores[name] || '#ffffff']
                );
            }
            await this.recargarQueensCache();
        } catch (e) {
            console.error('Error en initQueens:', e.message);
        }
    }

    getActiveQueenNames() {
        return this.cacheQueens.filter(q => q.activo === 1 || q.activo === true).map(q => q.name);
    }

    getAllQueensFull() {
        return this.cacheQueens;
    }

    async crearQueen(name, color, apodo = '', regaloImg = '', regaloPts = 0, avatarImg = '', nombreImg = '') {
        const uId = await this.ensureUserId();
        if (!uId) return;
        try {
            await query(`
                INSERT INTO queens (user_id, name, color, apodo, regalo_img, regalo_pts, avatar_img, nombre_img, activo)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1)
                ON CONFLICT (user_id, name) DO UPDATE SET
                    color = EXCLUDED.color,
                    apodo = EXCLUDED.apodo,
                    regalo_img = EXCLUDED.regalo_img,
                    regalo_pts = EXCLUDED.regalo_pts,
                    avatar_img = EXCLUDED.avatar_img,
                    nombre_img = EXCLUDED.nombre_img,
                    activo = 1
            `, [uId, name, color, apodo, regaloImg, regaloPts, avatarImg, nombreImg]);
            await this.recargarQueensCache();
        } catch (e) {
            console.error('Error en crearQueen:', e.message);
        }
    }

    async editarQueen(name, color, apodo = null, regaloImg = null, regaloPts = null, avatarImg = null, nombreImg = null) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        try {
            let sets = ['color = $1'];
            let vals = [color];
            let idx = 1;

            if (apodo !== null)     { sets.push(`apodo = $${++idx}`); vals.push(apodo.trim()); }
            if (regaloImg !== null) { sets.push(`regalo_img = $${++idx}`); vals.push(regaloImg); }
            if (regaloPts !== null) { sets.push(`regalo_pts = $${++idx}`); vals.push(regaloPts); }
            if (avatarImg !== null) { sets.push(`avatar_img = $${++idx}`); vals.push(avatarImg); }
            if (nombreImg !== null) { sets.push(`nombre_img = $${++idx}`); vals.push(nombreImg); }

            vals.push(uId);
            const idxUid = ++idx;
            vals.push(name);
            const idxName = ++idx;

            await query(`UPDATE queens SET ${sets.join(', ')} WHERE user_id = $${idxUid} AND LOWER(name) = LOWER($${idxName})`, vals);
            await this.recargarQueensCache();
        } catch (e) {
            console.error('Error en editarQueen:', e.message);
        }
    }

    getApodosMap() {
        const map = {};
        this.cacheQueens.forEach(q => { map[q.name] = (q.apodo && q.apodo.trim()) ? q.apodo.trim() : q.name; });
        return map;
    }

    async toggleQueenActivo(name) {
        const uId = await this.ensureUserId();
        if (!uId) return 0;
        try {
            const res = await query('UPDATE queens SET activo = CASE WHEN activo = 1 THEN 0 ELSE 1 END WHERE user_id = $1 AND LOWER(name) = LOWER($2) RETURNING activo', [uId, name]);
            await this.recargarQueensCache();
            return res.rows.length > 0 ? res.rows[0].activo : 0;
        } catch (e) {
            console.error('Error en toggleQueenActivo:', e.message);
            return 0;
        }
    }

    async setQueensActivas(activeNames = []) {
        const uId = await this.ensureUserId();
        if (!uId) return this.getActiveQueenNames();
        const normalizedSet = new Set(
            (Array.isArray(activeNames) ? activeNames : [])
                .map(n => String(n || '').trim().toLowerCase())
                .filter(Boolean)
        );
        if (normalizedSet.size === 0) return this.getActiveQueenNames();

        const validCanonicalNames = this.cacheQueens
            .filter(q => normalizedSet.has(String(q.name || '').trim().toLowerCase()))
            .map(q => q.name);
        if (validCanonicalNames.length === 0) return this.getActiveQueenNames();

        try {
            await query(
                `UPDATE queens
                 SET activo = CASE WHEN name = ANY($2::text[]) THEN 1 ELSE 0 END
                 WHERE user_id = $1`,
                [uId, validCanonicalNames]
            );
            await this.recargarQueensCache();
        } catch (e) {
            console.error('Error en setQueensActivas:', e.message);
        }
        return this.getActiveQueenNames();
    }

    async renombrarQueen(nombreViejo, nombreNuevo) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        try {
            await query('UPDATE queens SET name = $1 WHERE user_id = $2 AND LOWER(name) = LOWER($3)', [nombreNuevo, uId, nombreViejo]);
            await this.recargarQueensCache();
        } catch (e) {
            console.error('Error en renombrarQueen:', e.message);
        }
    }

    async eliminarQueen(nombre) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        try {
            await query('DELETE FROM queens WHERE user_id = $1 AND LOWER(name) = LOWER($2)', [uId, nombre]);
            await this.recargarQueensCache();
        } catch (e) {
            console.error('Error en eliminarQueen:', e.message);
        }
    }

    getRanking() {
        const obj = {};
        this.cacheQueens.forEach(q => obj[q.name] = q.ranking_semanal || 0);
        return obj;
    }

    getRankingMensual() {
        const obj = {};
        this.cacheQueens.forEach(q => obj[q.name] = q.ranking_mensual || 0);
        return obj;
    }

    getRankingDiario() {
        const obj = {};
        this.cacheQueens.forEach(q => obj[q.name] = q.ranking_diario || 0);
        return obj;
    }

    getRankingsPayload() {
        return {
            semanal: this.getRanking(),
            mensual: this.getRankingMensual(),
            diario: this.getRankingDiario()
        };
    }

    async limpiarResetsManuales(tipos = ['diario', 'semanal', 'mensual']) {
        const claves = (tipos || []).map(t => `reset_${t}_desde`);
        if (claves.length === 0) return;
        claves.forEach(c => { delete this.cacheConfig[c]; });
        const uId = await this.ensureUserId();
        if (!uId) return;
        try {
            await query('DELETE FROM config WHERE user_id = $1 AND clave = ANY($2)', [uId, claves]);
        } catch (e) {
            console.error('Error en limpiarResetsManuales:', e.message);
        }
    }

    async sincronizarRankingsDesdeHistorial({ ignorarResetsManuales = false } = {}) {
        if (this._syncPromise && !ignorarResetsManuales) {
            return this._syncPromise;
        }
        const runSync = async () => {
            const uId = await this.ensureUserId();
            const tz = this.getTimezone();
            if (!uId) {
                return { changed: false, dbUpdated: false, memoryChanged: false, timezone: tz, diarios: [], semanales: [], mensuales: [] };
            }

            if (ignorarResetsManuales) {
                await this.limpiarResetsManuales(['diario', 'semanal', 'mensual']);
            }

            for (let pass = 0; pass < 3 && this._pendingWrites.size > 0; pass++) {
                await Promise.allSettled([...this._pendingWrites]);
            }

            const parseCutoff = (val) => {
                if (!val) return null;
                const d = new Date(val);
                return Number.isNaN(d.getTime()) ? null : d.toISOString();
            };

            const cutoffDiario = ignorarResetsManuales ? null : parseCutoff(this.getConfigVal('reset_diario_desde'));
            const cutoffSemanal = ignorarResetsManuales ? null : parseCutoff(this.getConfigVal('reset_semanal_desde'));
            const cutoffMensual = ignorarResetsManuales ? null : parseCutoff(this.getConfigVal('reset_mensual_desde'));

            try {
                const res = await query(`
                    WITH bounds AS (
                        SELECT 
                            GREATEST(
                                DATE_TRUNC('day', CURRENT_TIMESTAMP AT TIME ZONE $2) AT TIME ZONE $2,
                                COALESCE($3::timestamptz, '-infinity'::timestamptz)
                            ) AS inicio_dia,
                            GREATEST(
                                DATE_TRUNC('week', CURRENT_TIMESTAMP AT TIME ZONE $2) AT TIME ZONE $2,
                                COALESCE($4::timestamptz, '-infinity'::timestamptz)
                            ) AS inicio_semana,
                            GREATEST(
                                DATE_TRUNC('month', CURRENT_TIMESTAMP AT TIME ZONE $2) AT TIME ZONE $2,
                                COALESCE($5::timestamptz, '-infinity'::timestamptz)
                            ) AS inicio_mes
                    ),
                    agregados AS (
                        SELECT 
                            h.queen_id,
                            COALESCE(SUM(CASE WHEN h.timestamp >= b.inicio_dia    THEN h.diamonds ELSE 0 END), 0)::int AS diario,
                            COALESCE(SUM(CASE WHEN h.timestamp >= b.inicio_semana THEN h.diamonds ELSE 0 END), 0)::int AS semanal,
                            COALESCE(SUM(CASE WHEN h.timestamp >= b.inicio_mes    THEN h.diamonds ELSE 0 END), 0)::int AS mensual
                        FROM historial_regalos h
                        CROSS JOIN bounds b
                        WHERE h.user_id = $1
                          AND h.timestamp >= LEAST(b.inicio_dia, b.inicio_semana, b.inicio_mes)
                        GROUP BY h.queen_id
                    ),
                    calculado AS (
                        SELECT 
                            q2.id AS queen_id,
                            q2.name AS queen_name,
                            GREATEST(0, COALESCE(ag.diario, 0))::int AS diario,
                            GREATEST(0, COALESCE(ag.semanal, 0))::int AS semanal,
                            GREATEST(0, COALESCE(ag.mensual, 0))::int AS mensual,
                            (
                                q2.ranking_diario  IS DISTINCT FROM GREATEST(0, COALESCE(ag.diario, 0))::int
                             OR q2.ranking_semanal IS DISTINCT FROM GREATEST(0, COALESCE(ag.semanal, 0))::int
                             OR q2.ranking_mensual IS DISTINCT FROM GREATEST(0, COALESCE(ag.mensual, 0))::int
                            ) AS needs_update
                        FROM queens q2
                        LEFT JOIN agregados ag ON ag.queen_id = q2.id
                        WHERE q2.user_id = $1
                    ),
                    actualizado AS (
                        UPDATE queens q
                        SET 
                            ranking_diario  = c.diario,
                            ranking_semanal = c.semanal,
                            ranking_mensual = c.mensual
                        FROM calculado c
                        WHERE q.id = c.queen_id AND q.user_id = $1 AND c.needs_update
                        RETURNING q.id
                    )
                    SELECT c.queen_id, c.queen_name, c.diario, c.semanal, c.mensual, c.needs_update,
                           EXISTS(SELECT 1 FROM actualizado) AS any_updated
                    FROM calculado c
                `, [uId, tz, cutoffDiario, cutoffSemanal, cutoffMensual]);

                const rows = res.rows || [];
                let dbUpdated = false;
                let memoryChanged = false;

                if (this._pendingWrites.size === 0) {
                    rows.forEach(r => {
                        if (r.needs_update || r.any_updated) dbUpdated = true;
                        const qCache = this.cacheQueens.find(q => q.id === r.queen_id || q.name.toLowerCase() === r.queen_name.toLowerCase());
                        if (qCache) {
                            if (
                                (qCache.ranking_diario || 0) !== r.diario ||
                                (qCache.ranking_semanal || 0) !== r.semanal ||
                                (qCache.ranking_mensual || 0) !== r.mensual
                            ) {
                                memoryChanged = true;
                            }
                            qCache.ranking_diario = r.diario;
                            qCache.ranking_semanal = r.semanal;
                            qCache.ranking_mensual = r.mensual;
                        }
                    });
                }

                this._lastSyncTime = Date.now();
                return {
                    changed: dbUpdated || memoryChanged,
                    dbUpdated,
                    memoryChanged,
                    timezone: tz,
                    diarios: rows.filter(r => r.diario > 0).map(r => ({ queen_name: r.queen_name, total: r.diario })),
                    semanales: rows.filter(r => r.semanal > 0).map(r => ({ queen_name: r.queen_name, total: r.semanal })),
                    mensuales: rows.filter(r => r.mensual > 0).map(r => ({ queen_name: r.queen_name, total: r.mensual }))
                };
            } catch (e) {
                console.error(`⚠️ Error sincronizando rankings desde historial para ${this.username}:`, e.message);
                return { changed: false, dbUpdated: false, memoryChanged: false, timezone: tz, diarios: [], semanales: [], mensuales: [] };
            }
        };

        const promise = runSync().finally(() => {
            if (this._syncPromise === promise) {
                this._syncPromise = null;
            }
        });
        this._syncPromise = promise;
        return promise;
    }

    async sincronizarRankingsSiNecesario(maxAgeMs = 3000) {
        if (this._syncPromise) return this._syncPromise;
        if (Date.now() - this._lastSyncTime < maxAgeMs && this._pendingWrites.size === 0) {
            return { changed: false, cached: true };
        }
        return this.sincronizarRankingsDesdeHistorial();
    }

    getVictorias() {
        const obj = {};
        this.cacheQueens.forEach(q => obj[q.name] = q.victorias || 0);
        return obj;
    }

    getCopa() {
        const obj = {};
        this.cacheQueens.forEach(q => obj[q.name] = q.copa || 0);
        return obj;
    }

    getRankingTitulos() {
        const isCosmic = (this.agencySlug === 'cosmic');
        const defaultColor = isCosmic ? '#ffffff' : '#ffee00';
        const parseColor = (val) => {
            if (!val) return defaultColor;
            if (isCosmic && val.toLowerCase() === '#ffee00') return '#ffffff';
            return val;
        };

        return {
            semanal: this.getConfigVal('titulo_semanal') || '',
            mensual: this.getConfigVal('titulo_mensual') || '',
            diario:  this.getConfigVal('titulo_diario') || '',
            revivir: this.getConfigVal('titulo_revivir') || '',
            color_semanal: parseColor(this.getConfigVal('color_titulo_semanal')),
            color_mensual: parseColor(this.getConfigVal('color_titulo_mensual')),
            color_diario:  parseColor(this.getConfigVal('color_titulo_diario')),
            color_revivir: parseColor(this.getConfigVal('color_titulo_revivir'))
        };
    }

    async setRankingTitulos({ semanal, mensual, diario, revivir, color_semanal, color_mensual, color_diario, color_revivir }) {
        if (semanal !== undefined) await this.setConfigVal('titulo_semanal', semanal);
        if (mensual !== undefined) await this.setConfigVal('titulo_mensual', mensual);
        if (diario  !== undefined) await this.setConfigVal('titulo_diario', diario);
        if (revivir !== undefined) await this.setConfigVal('titulo_revivir', revivir);
        if (color_semanal !== undefined) await this.setConfigVal('color_titulo_semanal', color_semanal);
        if (color_mensual !== undefined) await this.setConfigVal('color_titulo_mensual', color_mensual);
        if (color_diario  !== undefined) await this.setConfigVal('color_titulo_diario', color_diario);
        if (color_revivir !== undefined) await this.setConfigVal('color_titulo_revivir', color_revivir);
    }

    // Config Futbol
    getFutbolConfig() {
        const raw = this.getConfigVal('futbol_config');
        try {
            return raw ? JSON.parse(raw) : { equipo1: [], equipo2: [] };
        } catch (e) {
            return { equipo1: [], equipo2: [] };
        }
    }

    async setFutbolConfig(config) {
        await this.setConfigVal('futbol_config', JSON.stringify(config || {}));
    }

    // Config Agencia
    getAgenciaConfig() {
        const raw = this.getConfigVal('agencia_config');
        try {
            return raw ? JSON.parse(raw) : {};
        } catch (e) {
            return {};
        }
    }

    async setAgenciaConfig(config) {
        await this.setConfigVal('agencia_config', JSON.stringify(config || {}));
    }

    sumarPuntos(name, puntos) {
        const qCache = this.cacheQueens.find(item => item.name.toLowerCase() === name.toLowerCase());
        if (qCache) {
            qCache.ranking_semanal = Math.max(0, (qCache.ranking_semanal || 0) + puntos);
            qCache.ranking_mensual = Math.max(0, (qCache.ranking_mensual || 0) + puntos);
            qCache.ranking_diario  = Math.max(0, (qCache.ranking_diario || 0) + puntos);
            qCache.copa            = Math.max(0, (qCache.copa || 0) + puntos);
        }
        return this._trackWrite((async () => {
            const uId = await this.ensureUserId();
            if (!uId) return;
            try {
                await query(`
                    UPDATE queens 
                    SET ranking_semanal = GREATEST(0, ranking_semanal + $1),
                        ranking_mensual = GREATEST(0, ranking_mensual + $1),
                        ranking_diario = GREATEST(0, ranking_diario + $1),
                        copa = GREATEST(0, copa + $1)
                    WHERE user_id = $2 AND LOWER(name) = LOWER($3)
                `, [puntos, uId, name]);
            } catch (e) {
                console.error('Error en sumarPuntos:', e.message);
            }
        })());
    }

    async sumarVictoria(name) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        try {
            var q = this.cacheQueens.find(item => item.name.toLowerCase() === name.toLowerCase());
            if (q) q.victorias = (q.victorias || 0) + 1;
            await query('UPDATE queens SET victorias = victorias + 1 WHERE user_id = $1 AND LOWER(name) = LOWER($2)', [uId, name]);
        } catch (e) {
            console.error('Error en sumarVictoria:', e.message);
        }
    }

    async sumarEmpate(name) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        try {
            var q = this.cacheQueens.find(item => item.name.toLowerCase() === name.toLowerCase());
            if (q) q.empates = (q.empates || 0) + 1;
            await query('UPDATE queens SET empates = empates + 1 WHERE user_id = $1 AND LOWER(name) = LOWER($2)', [uId, name]);
        } catch (e) {
            console.error('Error en sumarEmpate:', e.message);
        }
    }

    async sumarDerrota(name) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        try {
            var q = this.cacheQueens.find(item => item.name.toLowerCase() === name.toLowerCase());
            if (q) q.derrotas = (q.derrotas || 0) + 1;
            await query('UPDATE queens SET derrotas = derrotas + 1 WHERE user_id = $1 AND LOWER(name) = LOWER($2)', [uId, name]);
        } catch (e) {
            console.error('Error en sumarDerrota:', e.message);
        }
    }

    async resetSemanal() {
        const uId = await this.ensureUserId();
        if (!uId) return;
        this.cacheQueens.forEach(q => q.ranking_semanal = 0);
        await query('UPDATE queens SET ranking_semanal = 0 WHERE user_id = $1', [uId]);
    }

    async resetMensual() {
        const uId = await this.ensureUserId();
        if (!uId) return;
        this.cacheQueens.forEach(q => q.ranking_mensual = 0);
        await query('UPDATE queens SET ranking_mensual = 0 WHERE user_id = $1', [uId]);
    }

    async resetDiario() {
        const uId = await this.ensureUserId();
        if (!uId) return;
        this.cacheQueens.forEach(q => q.ranking_diario = 0);
        await query('UPDATE queens SET ranking_diario = 0 WHERE user_id = $1', [uId]);
    }

    async resetCopa() {
        const uId = await this.ensureUserId();
        if (!uId) return;
        this.cacheQueens.forEach(q => q.copa = 0);
        await query('UPDATE queens SET copa = 0 WHERE user_id = $1', [uId]);
    }

    async resetVictorias() {
        const uId = await this.ensureUserId();
        if (!uId) return;
        this.cacheQueens.forEach(q => { q.victorias = 0; q.empates = 0; q.derrotas = 0; });
        await query('UPDATE queens SET victorias = 0, empates = 0, derrotas = 0 WHERE user_id = $1', [uId]);
    }

    resolverAlias(aliasName) {
        const found = this.cacheAliases.find(a => a.alias_name.toLowerCase() === aliasName.toLowerCase());
        return found ? found.queen_name : null;
    }

    async recargarAliasesCache() {
        const uId = await this.ensureUserId();
        if (!uId) return;
        const aRes = await query('SELECT a.alias_name, q.name as queen_name FROM aliases a JOIN queens q ON a.queen_id = q.id WHERE q.user_id = $1', [uId]);
        this.cacheAliases = aRes.rows;
    }

    async agregarAlias(aliasName, queenName) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        try {
            const qRes = await query('SELECT id FROM queens WHERE user_id = $1 AND LOWER(name) = LOWER($2)', [uId, queenName]);
            if (qRes.rows.length === 0) return;
            const queenId = qRes.rows[0].id;
            await query('INSERT INTO aliases (queen_id, alias_name) VALUES ($1, $2) ON CONFLICT (queen_id, alias_name) DO NOTHING', [queenId, aliasName]);
            await this.recargarAliasesCache();
        } catch (e) {
            console.error('Error en agregarAlias:', e.message);
        }
    }

    async eliminarAlias(aliasName) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        try {
            await query('DELETE FROM aliases WHERE LOWER(alias_name) = LOWER($1) AND queen_id IN (SELECT id FROM queens WHERE user_id = $2)', [aliasName, uId]);
            await this.recargarAliasesCache();
        } catch (e) {
            console.error('Error en eliminarAlias:', e.message);
        }
    }

    getAliases() {
        return this.cacheAliases;
    }

    getAliasesPorQueen(queenName) {
        return this.cacheAliases.filter(a => a.queen_name === queenName).map(a => a.alias_name);
    }

    // Grupos
    getGrupos() {
        return this.cacheGrupos.map(g => ({
            ...g,
            miembros: []
        }));
    }

    async recargarGruposCache() {
        const uId = await this.ensureUserId();
        if (!uId) return;
        const gRes = await query('SELECT * FROM grupos WHERE user_id = $1 ORDER BY nombre', [uId]);
        this.cacheGrupos = gRes.rows;
    }

    async crearGrupo(nombre, color) {
        const uId = await this.ensureUserId();
        if (!uId) return null;
        const res = await query('INSERT INTO grupos (user_id, nombre, color) VALUES ($1, $2, $3) RETURNING id', [uId, nombre, color]);
        await this.recargarGruposCache();
        return res.rows[0]?.id;
    }

    async eliminarGrupo(id) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        await query('DELETE FROM grupos WHERE user_id = $1 AND id = $2', [uId, id]);
        await this.recargarGruposCache();
    }

    async agregarMiembro(grupoId, queenName) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        const qRes = await query('SELECT id FROM queens WHERE user_id = $1 AND LOWER(name) = LOWER($2)', [uId, queenName]);
        if (qRes.rows.length > 0) {
            await query('INSERT INTO grupo_miembros (grupo_id, queen_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [grupoId, qRes.rows[0].id]);
        }
    }

    async removerMiembro(grupoId, queenName) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        const qRes = await query('SELECT id FROM queens WHERE user_id = $1 AND LOWER(name) = LOWER($2)', [uId, queenName]);
        if (qRes.rows.length > 0) {
            await query('DELETE FROM grupo_miembros WHERE grupo_id = $1 AND queen_id = $2', [grupoId, qRes.rows[0].id]);
        }
    }

    // Sonidos
    getSonidos() {
        return Object.keys(this.cacheSonidos).map(evento => ({ evento, url: this.cacheSonidos[evento] }));
    }

    async setSonido(evento, url) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        await query('INSERT INTO sonidos (user_id, evento, url) VALUES ($1, $2, $3) ON CONFLICT (user_id, evento) DO UPDATE SET url = EXCLUDED.url', [uId, evento, url]);
        this.cacheSonidos[evento] = url;
    }

    // Dinámicas personalizadas
    getDinamicas() {
        return this.cacheDinamicas;
    }

    getDinamica(id) {
        return this.cacheDinamicas.find(d => d.id === parseInt(id)) || null;
    }

    async crearDinamica(data) {
        this.cacheDinamicas.push({ id: Date.now(), ...data });
    }

    async editarDinamica(id, data) {
        const idx = this.cacheDinamicas.findIndex(d => d.id === parseInt(id));
        if (idx !== -1) {
            this.cacheDinamicas[idx] = { id: parseInt(id), ...data };
        }
    }

    async eliminarDinamica(id) {
        this.cacheDinamicas = this.cacheDinamicas.filter(d => d.id !== parseInt(id));
    }

    async duplicarDinamica(id) {
        const d = this.getDinamica(id);
        if (d) {
            this.cacheDinamicas.push({ ...d, id: Date.now(), nombre: '[Copia] ' + d.nombre });
        }
    }

    // Regalos Custom
    getRegalosCustom(lista_id = null) {
        if (lista_id === 'all') {
            return this.cacheRegalosCustom;
        }

        let targetId = (lista_id !== null && lista_id !== undefined && lista_id !== '') 
            ? parseInt(lista_id) 
            : null;

        if (!targetId) {
            const activeList = (this.cacheRegalosListas || []).find(l => l.activa === 1) || (this.cacheRegalosListas || [])[0];
            targetId = activeList ? activeList.id : null;
        }

        if (!targetId) return this.cacheRegalosCustom;

        return this.cacheRegalosCustom.filter(r => r.lista_id === targetId);
    }

    async crearRegaloCustom(data) {
        const uId = await this.ensureUserId();
        if (!uId) return;

        let listaId = (data.lista_id !== null && data.lista_id !== undefined && data.lista_id !== '') 
            ? parseInt(data.lista_id) 
            : null;

        if (!listaId) {
            const activeList = (this.cacheRegalosListas || []).find(l => l.activa === 1) || (this.cacheRegalosListas || [])[0];
            if (activeList) listaId = activeList.id;
        }

        const currentCount = this.cacheRegalosCustom.filter(r => r.lista_id === listaId).length;
        const res = await query(
            'INSERT INTO regalos_custom (user_id, nombre, accion, imagen, lista_id, orden) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
            [uId, data.nombre, data.accion || '', data.imagen || '', listaId, currentCount]
        );

        if (res.rows && res.rows.length > 0) {
            this.cacheRegalosCustom.push(res.rows[0]);
            return res.rows[0];
        } else {
            await this.cargarCache();
        }
    }

    async editarRegaloCustom(id, data) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        await query('UPDATE regalos_custom SET nombre=$1, accion=$2, imagen=$3 WHERE user_id=$4 AND id=$5', [data.nombre, data.accion || '', data.imagen || '', uId, id]);
        const item = this.cacheRegalosCustom.find(r => r.id === id);
        if (item) {
            item.nombre = data.nombre;
            item.accion = data.accion || '';
            item.imagen = data.imagen || '';
        }
    }

    async eliminarRegaloCustom(id) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        await query('DELETE FROM regalos_custom WHERE user_id=$1 AND id=$2', [uId, id]);
        this.cacheRegalosCustom = this.cacheRegalosCustom.filter(r => r.id !== id);
    }

    async reordenarRegalosCustom(ids) {
        const uId = await this.ensureUserId();
        if (!uId || !Array.isArray(ids) || ids.length === 0) return;
        try {
            const queries = ids.map((id, index) => {
                return query('UPDATE regalos_custom SET orden = $1 WHERE user_id = $2 AND id = $3', [index, uId, parseInt(id)]);
            });
            await Promise.all(queries);
            ids.forEach((id, index) => {
                const item = this.cacheRegalosCustom.find(r => r.id === parseInt(id));
                if (item) item.orden = index;
            });
            this.cacheRegalosCustom.sort((a, b) => (a.orden || 0) - (b.orden || 0));
        } catch (e) {
            console.error('Error en reordenarRegalosCustom:', e.message);
        }
    }

    // Regalos Listas
    getRegalosListas() {
        return (this.cacheRegalosListas && this.cacheRegalosListas.length > 0) 
            ? this.cacheRegalosListas 
            : [{ id: 1, nombre: 'Lista Principal', activa: 1 }];
    }

    async recargarRegalosListasCache() {
        const uId = await this.ensureUserId();
        if (!uId) return;
        const res = await query('SELECT * FROM regalos_listas WHERE user_id = $1 ORDER BY id ASC', [uId]).catch(() => ({ rows: [] }));
        this.cacheRegalosListas = res.rows || [];
    }

    async crearRegaloLista(nombre) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        try {
            const hasActive = (this.cacheRegalosListas || []).some(l => l.activa === 1);
            const activaVal = hasActive ? 0 : 1;
            const res = await query('INSERT INTO regalos_listas (user_id, nombre, activa) VALUES ($1, $2, $3) RETURNING *', [uId, nombre, activaVal]);
            await this.recargarRegalosListasCache();
            return res.rows[0];
        } catch (e) { console.error('Error en crearRegaloLista:', e.message); }
    }

    async eliminarRegaloLista(id) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        try {
            // Eliminar regalos asociados a esa lista
            await query('DELETE FROM regalos_custom WHERE user_id = $1 AND lista_id = $2', [uId, id]);
            this.cacheRegalosCustom = this.cacheRegalosCustom.filter(r => r.lista_id !== id);
            // Eliminar la lista
            await query('DELETE FROM regalos_listas WHERE user_id = $1 AND id = $2', [uId, id]);
            
            // Verificar si quedó alguna lista activa
            const remaining = await query('SELECT id FROM regalos_listas WHERE user_id = $1 ORDER BY id ASC', [uId]);
            if (remaining.rows.length > 0) {
                const activeCheck = await query('SELECT id FROM regalos_listas WHERE user_id = $1 AND activa = 1', [uId]);
                if (activeCheck.rows.length === 0) {
                    await query('UPDATE regalos_listas SET activa = 1 WHERE user_id = $1 AND id = $2', [uId, remaining.rows[0].id]);
                }
            }
            await this.recargarRegalosListasCache();
        } catch (e) { console.error('Error en eliminarRegaloLista:', e.message); }
    }

    async activarRegaloLista(id) {
        const uId = await this.ensureUserId();
        if (!uId) return;
        try {
            await query('UPDATE regalos_listas SET activa = 0 WHERE user_id = $1', [uId]);
            await query('UPDATE regalos_listas SET activa = 1 WHERE user_id = $1 AND id = $2', [uId, id]);
            await this.recargarRegalosListasCache();
        } catch (e) { console.error('Error en activarRegaloLista:', e.message); }
    }

    // Config
    getConfigVal(clave) {
        return this.cacheConfig[clave] || null;
    }

    async getConfigValFresh(clave) {
        const uId = await this.ensureUserId();
        if (!uId) return null;
        try {
            const res = await query(
                'SELECT valor FROM config WHERE user_id = $1 AND clave = $2 LIMIT 1',
                [uId, clave]
            );
            const val = res.rows.length > 0 ? res.rows[0].valor : null;
            if (val !== null) this.cacheConfig[clave] = val;
            return val;
        } catch (e) {
            console.error('Error en getConfigValFresh:', e.message);
            return null;
        }
    }

    async setConfigVal(clave, valor) {
        this.cacheConfig[clave] = String(valor);
        const uId = await this.ensureUserId();
        if (!uId) return;
        try {
            await query(`
                INSERT INTO config (user_id, clave, valor) VALUES ($1, $2, $3)
                ON CONFLICT (user_id, clave) DO UPDATE SET valor = EXCLUDED.valor
            `, [uId, clave, String(valor)]);
            this.cacheConfig[clave] = String(valor);
        } catch (e) {
            console.error('Error en setConfigVal:', e.message);
        }
    }

    // REGISTRO DE REGALOS (Garantizado para Analíticas y Sincronización)
    registrarRegalo(queenName, giftName, diamonds, viewerName) {
        return this._trackWrite((async () => {
            const uId = await this.ensureUserId();
            if (!uId || !queenName) return;
            try {
                const qCached = this.cacheQueens.find(item => item.name.toLowerCase() === String(queenName).toLowerCase());
                let queenId = qCached ? qCached.id : null;
                if (!queenId) {
                    const qRes = await query('SELECT id FROM queens WHERE user_id = $1 AND LOWER(name) = LOWER($2)', [uId, queenName]);
                    if (qRes.rows.length === 0) {
                        const insRes = await query('INSERT INTO queens (user_id, name, activo) VALUES ($1, $2, 1) RETURNING id', [uId, queenName]);
                        if (insRes.rows.length > 0) queenId = insRes.rows[0].id;
                    } else {
                        queenId = qRes.rows[0].id;
                    }
                }
                if (!queenId) return;
                await query(
                    'INSERT INTO historial_regalos (user_id, queen_id, gift_name, diamonds, viewer_name) VALUES ($1, $2, $3, $4, $5)',
                    [uId, queenId, giftName || 'Regalo', diamonds || 0, viewerName || 'Anónimo']
                );
            } catch (e) {
                console.error('Error en registrarRegalo:', e.message);
            }
        })());
    }

    getTimezone() {
        return process.env.TIMEZONE || 'America/Bogota';
    }

    // CONSULTAS DE ANALÍTICAS
    async getResumenAnalytics(periodo = 'historico', fechaInicio = null, fechaFin = null) {
        const uId = await this.ensureUserId();
        if (!uId) return { totalHistorico: 0, totalHoy: 0, totalSemana: 0, totalMes: 0, totalFiltrado: 0, porQueen: [] };
        const tz = this.getTimezone();
        const tzCol = `(timestamp AT TIME ZONE '${tz}')`;
        const hoyLocal = `(CURRENT_TIMESTAMP AT TIME ZONE '${tz}')::date`;
        const filter = this.getDateFilterSQL(periodo, fechaInicio, fechaFin);
        try {
            const hist = await query("SELECT COALESCE(SUM(diamonds), 0) as total FROM historial_regalos WHERE user_id = $1", [uId]);
            const hoy = await query(`SELECT COALESCE(SUM(diamonds), 0) as total FROM historial_regalos WHERE user_id = $1 AND ${tzCol}::date = ${hoyLocal}`, [uId]);
            const semana = await query(`SELECT COALESCE(SUM(diamonds), 0) as total FROM historial_regalos WHERE user_id = $1 AND DATE_TRUNC('week', ${tzCol}) = DATE_TRUNC('week', CURRENT_TIMESTAMP AT TIME ZONE '${tz}')`, [uId]);
            const mes = await query(`SELECT COALESCE(SUM(diamonds), 0) as total FROM historial_regalos WHERE user_id = $1 AND DATE_TRUNC('month', ${tzCol}) = DATE_TRUNC('month', CURRENT_TIMESTAMP AT TIME ZONE '${tz}')`, [uId]);
            const filtrado = await query(`SELECT COALESCE(SUM(diamonds), 0) as total FROM historial_regalos WHERE user_id = $1 AND ${filter}`, [uId]);

            const pq = await query(`
                SELECT q.name as queen_name, COALESCE(SUM(h.diamonds), 0) as total_diamantes, COUNT(h.id) as cantidad_regalos
                FROM historial_regalos h
                JOIN queens q ON h.queen_id = q.id
                WHERE h.user_id = $1 AND ${filter}
                GROUP BY q.name
                ORDER BY total_diamantes DESC
            `, [uId]);

            return {
                totalHistorico: parseInt(hist.rows[0].total, 10) || 0,
                totalHoy: parseInt(hoy.rows[0].total, 10) || 0,
                totalSemana: parseInt(semana.rows[0].total, 10) || 0,
                totalMes: parseInt(mes.rows[0].total, 10) || 0,
                totalFiltrado: parseInt(filtrado.rows[0].total, 10) || 0,
                porQueen: (pq.rows || []).map(r => ({
                    queen_name: r.queen_name,
                    total_diamantes: parseInt(r.total_diamantes, 10) || 0,
                    cantidad_regalos: parseInt(r.cantidad_regalos, 10) || 0
                }))
            };
        } catch (e) {
            console.error('Error en getResumenAnalytics:', e.message);
            return { totalHistorico: 0, totalHoy: 0, totalSemana: 0, totalMes: 0, totalFiltrado: 0, porQueen: [] };
        }
    }

    async getHistorialRegalos(limite = 50, periodo = 'historico', fechaInicio = null, fechaFin = null) {
        const uId = await this.ensureUserId();
        if (!uId) return [];
        const filter = this.getDateFilterSQL(periodo, fechaInicio, fechaFin);
        try {
            const res = await query(`
                SELECT h.id, q.name as queen_name, h.gift_name, h.diamonds, h.viewer_name, h.timestamp
                FROM historial_regalos h
                JOIN queens q ON h.queen_id = q.id
                WHERE h.user_id = $1 AND ${filter}
                ORDER BY h.id DESC LIMIT $2
            `, [uId, limite]);
            return (res.rows || []).map(r => ({
                ...r,
                diamonds: parseInt(r.diamonds, 10) || 0
            }));
        } catch (e) {
            console.error('Error en getHistorialRegalos:', e.message);
            return [];
        }
    }

    async getTopGifters(limite = 5, periodo = 'historico', fechaInicio = null, fechaFin = null) {
        const uId = await this.ensureUserId();
        if (!uId) return [];
        const filter = this.getDateFilterSQL(periodo, fechaInicio, fechaFin);
        try {
            const res = await query(`
                SELECT viewer_name, COALESCE(SUM(diamonds), 0) as total_donado, COUNT(*) as cantidad_regalos
                FROM historial_regalos
                WHERE user_id = $1 AND ${filter}
                GROUP BY viewer_name
                ORDER BY total_donado DESC LIMIT $2
            `, [uId, limite]);
            return (res.rows || []).map(r => ({
                viewer_name: r.viewer_name,
                total_donado: parseInt(r.total_donado, 10) || 0,
                cantidad_regalos: parseInt(r.cantidad_regalos, 10) || 0
            }));
        } catch (e) {
            console.error('Error en getTopGifters:', e.message);
            return [];
        }
    }

    async getRegalosPorDia(periodo = 'historico', fechaInicio = null, fechaFin = null) {
        const uId = await this.ensureUserId();
        if (!uId) return [];
        const tz = this.getTimezone();
        const filter = (fechaInicio || fechaFin) ? this.getDateFilterSQL(periodo, fechaInicio, fechaFin) : `(timestamp AT TIME ZONE '${tz}') >= (CURRENT_TIMESTAMP AT TIME ZONE '${tz}') - INTERVAL '7 days'`;
        try {
            const res = await query(`
                SELECT TO_CHAR(timestamp AT TIME ZONE '${tz}', 'YYYY-MM-DD') as dia, COALESCE(SUM(diamonds), 0) as total_diamantes
                FROM historial_regalos
                WHERE user_id = $1 AND ${filter}
                GROUP BY dia
                ORDER BY dia ASC
            `, [uId]);
            return (res.rows || []).map(r => ({
                dia: r.dia,
                total_diamantes: parseInt(r.total_diamantes, 10) || 0
            }));
        } catch (e) {
            console.error('Error en getRegalosPorDia:', e.message);
            return [];
        }
    }

    async getRegalosPorMes() {
        const uId = await this.ensureUserId();
        if (!uId) return [];
        const tz = this.getTimezone();
        try {
            const res = await query(`
                SELECT TO_CHAR(timestamp AT TIME ZONE '${tz}', 'YYYY-MM') as mes, COALESCE(SUM(diamonds), 0) as total_diamantes
                FROM historial_regalos
                WHERE user_id = $1 AND (timestamp AT TIME ZONE '${tz}') >= (CURRENT_TIMESTAMP AT TIME ZONE '${tz}') - INTERVAL '6 months'
                GROUP BY mes
                ORDER BY mes ASC
            `, [uId]);
            return (res.rows || []).map(r => ({
                mes: r.mes,
                total_diamantes: parseInt(r.total_diamantes, 10) || 0
            }));
        } catch (e) {
            console.error('Error en getRegalosPorMes:', e.message);
            return [];
        }
    }

    async getMesesConHistorial() {
        const uId = await this.ensureUserId();
        if (!uId) return [];
        const tz = this.getTimezone();
        try {
            const res = await query(`
                SELECT DISTINCT TO_CHAR(timestamp AT TIME ZONE '${tz}', 'YYYY-MM') as mes
                FROM historial_regalos
                WHERE user_id = $1 AND timestamp IS NOT NULL
                ORDER BY mes DESC
            `, [uId]);
            return res.rows;
        } catch (e) {
            console.error('Error en getMesesConHistorial:', e.message);
            return [];
        }
    }

    getDateFilterSQL(periodo, fechaInicio, fechaFin) {
        const tz = this.getTimezone();
        const tzCol = `(timestamp AT TIME ZONE '${tz}')`;
        const hoyLocal = `(CURRENT_TIMESTAMP AT TIME ZONE '${tz}')::date`;

        if (fechaInicio && fechaFin) {
            const fi = String(fechaInicio).trim();
            const ff = String(fechaFin).trim();
            if (/^\d{4}-\d{2}-\d{2}$/.test(fi) && /^\d{4}-\d{2}-\d{2}$/.test(ff)) {
                if (fi === ff) {
                    return `${tzCol}::date = '${fi}'`;
                } else {
                    return `${tzCol}::date >= '${fi}' AND ${tzCol}::date <= '${ff}'`;
                }
            }
        } else if (fechaInicio) {
            const fi = String(fechaInicio).trim();
            if (/^\d{4}-\d{2}-\d{2}$/.test(fi)) {
                return `${tzCol}::date = '${fi}'`;
            }
        }

        if (!periodo || periodo === 'historico') return "1=1";
        let p = String(periodo).trim();
        if (p.startsWith('mes:')) p = p.slice(4).trim();
        if (p === 'diario')  return `${tzCol}::date = ${hoyLocal}`;
        if (p === 'ayer')    return `${tzCol}::date = (${hoyLocal} - INTERVAL '1 day')::date`;
        if (p === 'semanal') return `DATE_TRUNC('week', ${tzCol}) = DATE_TRUNC('week', CURRENT_TIMESTAMP AT TIME ZONE '${tz}')`;
        if (p === 'mensual') return `DATE_TRUNC('month', ${tzCol}) = DATE_TRUNC('month', CURRENT_TIMESTAMP AT TIME ZONE '${tz}')`;
        if (/^\d{4}-\d{2}-\d{2}$/.test(p)) return `${tzCol}::date = '${p}'`;
        if (/^\d{4}-\d{2}$/.test(p)) return `TO_CHAR(${tzCol}, 'YYYY-MM') = '${p}'`;
        return "1=1";
    }

    async getQueensAnalyticsPorPeriodo(periodo = 'historico', fechaInicio = null, fechaFin = null) {
        const uId = await this.ensureUserId();
        if (!uId) return [];
        const filter = this.getDateFilterSQL(periodo, fechaInicio, fechaFin);
        try {
            const res = await query(`
                SELECT q.name as queen_name, 
                       COALESCE(SUM(h.diamonds), 0) as total_diamantes, 
                       COUNT(h.id) as cantidad_regalos,
                       COALESCE(ROUND(AVG(h.diamonds), 1), 0) as promedio
                FROM historial_regalos h
                JOIN queens q ON h.queen_id = q.id
                WHERE h.user_id = $1 AND ${filter}
                GROUP BY q.name 
                ORDER BY total_diamantes DESC
            `, [uId]);
            return (res.rows || []).map(r => ({
                queen_name: r.queen_name,
                total_diamantes: parseInt(r.total_diamantes, 10) || 0,
                cantidad_regalos: parseInt(r.cantidad_regalos, 10) || 0,
                promedio: parseFloat(r.promedio) || 0
            }));
        } catch (e) {
            console.error('Error en getQueensAnalyticsPorPeriodo:', e.message);
            return [];
        }
    }

    async getDatosBailarina(name, periodo = 'historico', fechaInicio = null, fechaFin = null) {
        const uId = await this.ensureUserId();
        if (!uId) return { total: 0, total_regalos: 0, promedio: 0, hora_pico: 'N/A' };
        const tz = this.getTimezone();
        const filter = this.getDateFilterSQL(periodo, fechaInicio, fechaFin);
        try {
            const res = await query(`
                SELECT COALESCE(SUM(h.diamonds), 0) as total, 
                       COUNT(h.id) as total_regalos, 
                       COALESCE(ROUND(AVG(h.diamonds), 1), 0) as promedio 
                FROM historial_regalos h
                JOIN queens q ON h.queen_id = q.id
                WHERE h.user_id = $1 AND LOWER(q.name) = LOWER($2) AND ${filter}
            `, [uId, name]);

            const peakRes = await query(`
                SELECT LPAD(EXTRACT(HOUR FROM h.timestamp AT TIME ZONE '${tz}')::text, 2, '0') as hora,
                       COALESCE(SUM(h.diamonds), 0) as total
                FROM historial_regalos h
                JOIN queens q ON h.queen_id = q.id
                WHERE h.user_id = $1 AND LOWER(q.name) = LOWER($2) AND ${filter}
                GROUP BY hora
                ORDER BY total DESC LIMIT 1
            `, [uId, name]);

            const horaPicoStr = (peakRes.rows.length > 0 && peakRes.rows[0].hora)
                ? `${peakRes.rows[0].hora}:00`
                : 'N/A';

            const row = (res.rows && res.rows[0]) || {};
            return {
                total: parseInt(row.total, 10) || 0,
                total_regalos: parseInt(row.total_regalos, 10) || 0,
                promedio: parseFloat(row.promedio) || 0,
                hora_pico: horaPicoStr
            };
        } catch (e) {
            console.error('Error en getDatosBailarina:', e.message);
            return { total: 0, total_regalos: 0, promedio: 0, hora_pico: 'N/A' };
        }
    }

    async getTopDonadoresBailarina(name, limite = 5, periodo = 'historico', fechaInicio = null, fechaFin = null) {
        const uId = await this.ensureUserId();
        if (!uId) return [];
        const filter = this.getDateFilterSQL(periodo, fechaInicio, fechaFin);
        try {
            const res = await query(`
                SELECT h.viewer_name, COALESCE(SUM(h.diamonds), 0) as total_donado, COUNT(h.id) as cantidad_regalos
                FROM historial_regalos h
                JOIN queens q ON h.queen_id = q.id
                WHERE h.user_id = $1 AND LOWER(q.name) = LOWER($2) AND ${filter}
                GROUP BY h.viewer_name
                ORDER BY total_donado DESC LIMIT $3
            `, [uId, name, limite]);
            return (res.rows || []).map(r => ({
                viewer_name: r.viewer_name,
                total_donado: parseInt(r.total_donado, 10) || 0,
                cantidad_regalos: parseInt(r.cantidad_regalos, 10) || 0
            }));
        } catch (e) {
            console.error('Error en getTopDonadoresBailarina:', e.message);
            return [];
        }
    }

    async getDistribucionRegalosBailarina(name, periodo = 'historico', fechaInicio = null, fechaFin = null) {
        const uId = await this.ensureUserId();
        if (!uId) return [];
        const filter = this.getDateFilterSQL(periodo, fechaInicio, fechaFin);
        try {
            const res = await query(`
                SELECT h.gift_name, COALESCE(SUM(h.diamonds), 0) as total_diamantes, COUNT(h.id) as cantidad
                FROM historial_regalos h
                JOIN queens q ON h.queen_id = q.id
                WHERE h.user_id = $1 AND LOWER(q.name) = LOWER($2) AND ${filter}
                GROUP BY h.gift_name
                ORDER BY total_diamantes DESC
            `, [uId, name]);
            return (res.rows || []).map(r => ({
                gift_name: r.gift_name,
                total_diamantes: parseInt(r.total_diamantes, 10) || 0,
                cantidad: parseInt(r.cantidad, 10) || 0
            }));
        } catch (e) {
            console.error('Error en getDistribucionRegalosBailarina:', e.message);
            return [];
        }
    }

    async getEvolucionBailarina(name, periodo = 'historico', fechaInicio = null, fechaFin = null) {
        const uId = await this.ensureUserId();
        if (!uId) return [];
        const tz = this.getTimezone();
        const filter = this.getDateFilterSQL(periodo, fechaInicio, fechaFin);
        try {
            const res = await query(`
                SELECT TO_CHAR(h.timestamp AT TIME ZONE '${tz}', 'YYYY-MM-DD') as dia, COALESCE(SUM(h.diamonds), 0) as total_diamantes
                FROM historial_regalos h
                JOIN queens q ON h.queen_id = q.id
                WHERE h.user_id = $1 AND LOWER(q.name) = LOWER($2) AND ${filter}
                GROUP BY dia
                ORDER BY dia ASC
            `, [uId, name]);
            return (res.rows || []).map(r => {
                const totalVal = parseInt(r.total_diamantes, 10) || 0;
                return {
                    dia: r.dia,
                    label: r.dia,
                    total_diamantes: totalVal,
                    total: totalVal
                };
            });
        } catch (e) {
            console.error('Error en getEvolucionBailarina:', e.message);
            return [];
        }
    }

    async getDonacionesPorHora(periodo = 'historico', fechaInicio = null, fechaFin = null) {
        const uId = await this.ensureUserId();
        if (!uId) return [];
        const tz = this.getTimezone();
        const filter = this.getDateFilterSQL(periodo, fechaInicio, fechaFin);
        try {
            const res = await query(`
                SELECT LPAD(EXTRACT(HOUR FROM timestamp AT TIME ZONE '${tz}')::text, 2, '0') as hora,
                       COALESCE(SUM(diamonds), 0) as total_diamantes,
                       COUNT(id) as cantidad_regalos
                FROM historial_regalos
                WHERE user_id = $1 AND ${filter}
                GROUP BY hora
                ORDER BY hora ASC
            `, [uId]);
            return (res.rows || []).map(r => ({
                hora: String(r.hora).padStart(2, '0'),
                total_diamantes: parseInt(r.total_diamantes, 10) || 0,
                cantidad_regalos: parseInt(r.cantidad_regalos, 10) || 0
            }));
        } catch (e) {
            console.error('Error en getDonacionesPorHora:', e.message);
            return [];
        }
    }
}

module.exports = {
    DBInstance
};
