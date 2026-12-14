(function () {
    let _eeState = null;
    let _eeDraft = null;
    let _eeCatalogo = [];
    let _eeInitialized = false;
    let _eeMounted = false;
    let _eeSocketBound = false;

    function esc(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function fmtNum(n) {
        return (parseInt(n, 10) || 0).toLocaleString('es-ES');
    }

    function fmtTimer(sec) {
        const s = Math.max(0, parseInt(sec, 10) || 0);
        const m = Math.floor(s / 60);
        const r = s % 60;
        return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
    }

    function getOverlayHref() {
        const isCosmic = window.location.pathname.toLowerCase().includes('/cosmic') ||
            (window.CURRENT_AGENCY_SLUG && window.CURRENT_AGENCY_SLUG.toLowerCase() === 'cosmic');
        return isCosmic ? '/cosmic/elegir-equipo' : '/elegir-equipo';
    }

    function cloneDraftFromState(st) {
        return {
            activo: st.activo !== false,
            titulo: st.titulo || 'ELIGE SU CAMISETA',
            subtitulo: st.subtitulo !== undefined ? st.subtitulo : 'Comenta el # de tu bailarina + envía el regalo del país',
            mostrarInstruccion: st.mostrarInstruccion !== false,
            duracionSeg: parseInt(st.duracionSeg, 10) || 0,
            regalos: (st.regalos || []).map((r, i) => ({
                slot: i,
                nombre: r.nombre || '',
                giftId: r.giftId || '',
                img: r.img || '',
                diamantes: parseInt(r.diamantes, 10) || 1
            })),
            participantes: (st.participantes || []).map((p, idx) => ({
                nombre: p.nombre,
                displayName: p.displayName || p.nombre,
                avatar_img: p.avatar_img || '',
                color: p.color || '#ff2a5f',
                numero: parseInt(p.numero, 10) || (idx + 1),
                activa: p.activa !== false,
                opciones: (p.opciones || []).map((op, sIdx) => ({
                    slot: sIdx,
                    pais: op.pais || `País ${sIdx + 1}`,
                    img: op.img || ''
                }))
            }))
        };
    }

    function ensureShell() {
        const root = document.getElementById('tab-elegir-equipo');
        if (!root || _eeMounted) return;
        _eeMounted = true;

        const overlayHref = getOverlayHref();
        root.innerHTML = `
            <div class="card" style="grid-column: 1 / -1;">
                <div class="card-title" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                    <span>👕 <span class="card-title-accent">Dinámica: Elegir Equipo / Camiseta</span></span>
                    <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
                        <span id="ee-status-badge" style="padding:4px 10px;border-radius:999px;font-size:11px;font-weight:800;background:rgba(16,185,129,0.2);color:#34d399;border:1px solid rgba(16,185,129,0.4);">🟢 ACTIVA</span>
                        <span id="ee-timer-live" style="display:none;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:900;background:rgba(0,229,255,0.16);color:#00e5ff;border:1px solid rgba(0,229,255,0.4);">⏱ 00:00</span>
                        <label style="display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:700;cursor:pointer;">
                            <input type="checkbox" id="ee-activo" checked style="width:16px;height:16px;accent-color:#f59e0b;cursor:pointer;">
                            Dinámica activa
                        </label>
                    </div>
                </div>
                <p class="helper-text" style="margin-bottom:14px;">
                    Cada bailarina tiene un número (<strong>1, 2, 3...</strong>). Los espectadores comentan el número en TikTok Live y envían uno de los <strong>3 regalos globales</strong>; el valor en <strong>diamantes</strong> se suma al país/camiseta correspondiente de esa bailarina.
                </p>

                <!-- Controles en Vivo y Temporizador Opcional -->
                <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;background:var(--surface2);padding:12px 14px;border-radius:12px;border:1px solid var(--border);margin-bottom:14px;">
                    <div style="min-width:170px;">
                        <label class="label" style="margin-bottom:4px;">⏱ Temporizador opcional (seg)</label>
                        <div style="display:flex;gap:6px;align-items:center;">
                            <input type="number" id="ee-duracion" class="input" value="0" min="0" max="3600" style="width:90px;text-align:center;font-weight:800;" title="0 = Modo libre sin límite de tiempo">
                            <button class="btn btn-ghost btn-sm" onclick="eeSetTimerPreset(0)" title="Modo libre">Libre</button>
                            <button class="btn btn-ghost btn-sm" onclick="eeSetTimerPreset(60)">1m</button>
                            <button class="btn btn-ghost btn-sm" onclick="eeSetTimerPreset(180)">3m</button>
                            <button class="btn btn-ghost btn-sm" onclick="eeSetTimerPreset(300)">5m</button>
                        </div>
                    </div>
                    <div style="display:flex;flex-wrap:wrap;gap:8px;flex:1;justify-content:flex-end;">
                        <button class="btn btn-success" style="font-weight:800;" onclick="eeIniciar(false)">▶ Iniciar</button>
                        <button class="btn btn-warning" style="font-weight:800;" onclick="eePausar()">⏸ Pausar</button>
                        <button class="btn btn-primary" style="font-weight:800;" onclick="eeFinalizar()">🏁 Finalizar Ronda</button>
                        <button class="btn btn-danger" style="font-weight:800;" onclick="eeReiniciar()">🔄 Reiniciar Votos</button>
                    </div>
                </div>

                <!-- Accesos rápidos al Overlay -->
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-bottom:16px;">
                    <a href="${overlayHref}" target="_blank" class="btn btn-primary" style="display:flex;align-items:center;justify-content:center;gap:6px;text-decoration:none;height:42px;font-weight:700;">
                        🔗 Abrir Overlay OBS
                    </a>
                    <button class="btn btn-ghost" style="border:1px solid rgba(255,215,0,0.45);color:#ffd700;height:42px;font-weight:700;" onclick="if(typeof cambiarVistaUniversal==='function') cambiarVistaUniversal('/elegir-equipo')">
                        📺 Proyectar en Overlay Universal
                    </button>
                    <button class="btn btn-success" id="ee-btn-guardar-top" style="height:42px;font-weight:800;" onclick="eeGuardarConfig()">
                        💾 Guardar Configuración
                    </button>
                </div>

                <!-- Título y Subtítulo -->
                <div style="display:grid;grid-template-columns:1fr 1.6fr auto;gap:10px;align-items:end;margin-bottom:16px;">
                    <div>
                        <label class="label">Título del Overlay</label>
                        <input type="text" id="ee-titulo" class="input" value="ELIGE SU CAMISETA" placeholder="ELIGE SU CAMISETA">
                    </div>
                    <div>
                        <label class="label">Texto de Instrucción</label>
                        <input type="text" id="ee-subtitulo" class="input" value="Comenta el # de tu bailarina + envía el regalo del país">
                    </div>
                    <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;cursor:pointer;padding-bottom:10px;">
                        <input type="checkbox" id="ee-mostrar-instruccion" checked style="width:15px;height:15px;">
                        Mostrar instrucción
                    </label>
                </div>

                <div class="divider"></div>

                <!-- 1. LOS 3 REGALOS GLOBALES -->
                <div class="card-title" style="margin-bottom:8px;">
                    🎁 <span class="card-title-accent">Paso 1: Configura los 3 Regalos Globales</span>
                </div>
                <p class="helper-text" style="margin-bottom:10px;">
                    Estos 3 regalos aplican para todas las bailarinas (Opción 1, Opción 2 y Opción 3). Se suma su valor en diamantes.
                </p>
                <div id="ee-regalos-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin-bottom:18px;"></div>

                <div class="divider"></div>

                <!-- 2. BAILARINAS, NÚMEROS Y 3 PAÍSES POR BAILARINA -->
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
                    <div class="card-title" style="margin-bottom:0;">
                        💃 <span class="card-title-accent">Paso 2: Números (#) y 3 Países / Camisetas por Bailarina</span>
                    </div>
                    <button class="btn btn-ghost btn-sm" onclick="eeRecargarDesdeServidor()">🔄 Sincronizar Bailarinas</button>
                </div>
                <div id="ee-participantes-editor" style="display:flex;flex-direction:column;gap:12px;margin-bottom:16px;"></div>

                <button class="btn btn-success btn-full" id="ee-btn-guardar-bottom" style="height:44px;font-weight:800;font-size:14px;" onclick="eeGuardarConfig()">
                    💾 Guardar Regalos, Números y Países
                </button>
            </div>

            <!-- 3. SIMULADOR + MARCADOR EN VIVO -->
            <div class="card" style="grid-column: 1 / -1;">
                <div class="card-title" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                    <span>📊 <span class="card-title-accent">Marcador en Vivo y Simulador de Pruebas</span></span>
                    <span id="ee-total-selecciones" style="font-size:12px;color:var(--cyan);font-weight:800;">💬 0 espectadores con # elegido</span>
                </div>

                <!-- Simulador -->
                <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;background:var(--surface2);padding:12px;border-radius:10px;border:1px solid var(--border);margin-bottom:14px;">
                    <span style="font-size:12px;font-weight:800;color:#fde047;">🧪 Probar flujo:</span>
                    <input type="text" id="ee-sim-viewer" class="input" value="FanPrueba" placeholder="Usuario" style="width:130px;height:36px;">
                    <select id="ee-sim-numero" class="input" style="width:170px;height:36px;"></select>
                    <button class="btn btn-primary btn-sm" id="ee-sim-btn-0" onclick="eeSimular(0)">🎁 Opción 1</button>
                    <button class="btn btn-primary btn-sm" id="ee-sim-btn-1" onclick="eeSimular(1)">🎁 Opción 2</button>
                    <button class="btn btn-primary btn-sm" id="ee-sim-btn-2" onclick="eeSimular(2)">🎁 Opción 3</button>
                </div>

                <!-- Alerta de regalos sin # -->
                <div id="ee-sin-seleccion-box" style="display:none;background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.4);border-radius:10px;padding:8px 12px;margin-bottom:12px;font-size:12px;color:#fcd34d;"></div>

                <!-- Grilla de puntajes en vivo -->
                <div id="ee-live-scoreboard" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:12px;"></div>
            </div>
        `;
    }

    async function cargarCatalogoLocal(q = '') {
        try {
            if (_eeCatalogo.length === 0) {
                if (typeof _catalogoCache !== 'undefined' && Array.isArray(_catalogoCache) && _catalogoCache.length > 0) {
                    _eeCatalogo = _catalogoCache;
                } else {
                    const data = await fetch('/api/tiktok/catalogo').then(r => r.json());
                    _eeCatalogo = (data && data.regalos) ? data.regalos : [];
                }
            }
            if (!q) return _eeCatalogo.slice(0, 60);
            const ql = q.toLowerCase();
            return _eeCatalogo.filter(g => g.name && g.name.toLowerCase().includes(ql)).slice(0, 60);
        } catch (e) {
            return [];
        }
    }

    function renderRegalosGlobales() {
        const cont = document.getElementById('ee-regalos-grid');
        if (!cont || !_eeDraft) return;

        cont.innerHTML = [0, 1, 2].map(idx => {
            const r = _eeDraft.regalos[idx] || { slot: idx, nombre: '', giftId: '', img: '', diamantes: 1 };
            const imgHtml = r.img
                ? `<img src="${esc(r.img)}" style="width:36px;height:36px;object-fit:contain;border-radius:8px;background:rgba(0,0,0,0.3);padding:3px;" onerror="this.style.display='none'">`
                : `<div style="width:36px;height:36px;border-radius:8px;background:rgba(255,255,255,0.08);display:flex;align-items:center;justify-content:center;">🎁</div>`;

            return `
                <div style="position:relative;background:var(--surface2);border:1.5px solid var(--border);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:8px;">
                    <div style="display:flex;align-items:center;justify-content:space-between;">
                        <span style="font-size:11px;font-weight:900;color:#fde047;text-transform:uppercase;letter-spacing:0.6px;">Opción ${idx + 1}</span>
                        <span style="font-size:11px;font-weight:800;color:var(--cyan);">${fmtNum(r.diamantes)} 💎</span>
                    </div>
                    <div style="display:flex;align-items:center;gap:10px;cursor:pointer;background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:8px 10px;"
                         onclick="eeToggleGiftDropdown(${idx})">
                        ${imgHtml}
                        <div style="flex:1;min-width:0;">
                            <div style="font-size:13px;font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(r.nombre || 'Seleccionar regalo...')}</div>
                            <div style="font-size:10px;color:var(--muted);">Clic para buscar en catálogo TikTok</div>
                        </div>
                        <span style="color:var(--muted);font-size:11px;">▼</span>
                    </div>
                    <div id="ee-gift-dd-${idx}" style="display:none;position:absolute;left:12px;right:12px;top:96px;z-index:200;background:#14141f;border:1.5px solid var(--cyan);border-radius:10px;padding:8px;box-shadow:0 12px 30px rgba(0,0,0,0.85);">
                        <input type="text" id="ee-gift-search-${idx}" class="input" placeholder="Buscar regalo (ej. Rose, Corgi, Galaxy)..."
                               style="width:100%;height:34px;margin-bottom:6px;"
                               oninput="eeFiltrarGiftSlot(${idx}, this.value)">
                        <div id="ee-gift-results-${idx}" style="max-height:200px;overflow-y:auto;display:flex;flex-direction:column;gap:4px;"></div>
                    </div>
                    <div style="display:grid;grid-template-columns:1fr 82px;gap:6px;">
                        <input type="text" class="input" value="${esc(r.nombre)}" placeholder="Nombre exacto regalo"
                               style="height:32px;font-size:12px;"
                               onchange="eeEditarGiftManual(${idx}, 'nombre', this.value)">
                        <input type="number" class="input" value="${r.diamantes || 1}" min="1" title="Diamantes de referencia"
                               style="height:32px;font-size:12px;text-align:center;"
                               onchange="eeEditarGiftManual(${idx}, 'diamantes', this.value)">
                    </div>
                </div>
            `;
        }).join('');

        // Actualizar etiquetas de los botones del simulador
        [0, 1, 2].forEach(idx => {
            const btn = document.getElementById(`ee-sim-btn-${idx}`);
            const r = _eeDraft.regalos[idx];
            if (btn && r) {
                btn.textContent = `🎁 ${r.nombre || 'Opción ' + (idx + 1)} (${r.diamantes || 1}💎)`;
            }
        });
    }

    function renderParticipantesEditor() {
        const cont = document.getElementById('ee-participantes-editor');
        if (!cont || !_eeDraft) return;

        const regalos = _eeDraft.regalos || [];
        if (!_eeDraft.participantes || _eeDraft.participantes.length === 0) {
            cont.innerHTML = `<div class="info-box">No hay bailarinas activas todavía. Agrega bailarinas en la pestaña <strong>Bailarinas</strong> y presiona <strong>Sincronizar</strong>.</div>`;
            return;
        }

        cont.innerHTML = _eeDraft.participantes.map((p, pIdx) => {
            const avatar = p.avatar_img
                ? `<img src="${esc(p.avatar_img)}" style="width:42px;height:42px;border-radius:50%;object-fit:cover;border:2px solid ${esc(p.color || '#ff2a5f')};flex-shrink:0;" onerror="this.style.display='none'">`
                : `<div style="width:42px;height:42px;border-radius:50%;background:${esc(p.color || '#ff2a5f')};display:flex;align-items:center;justify-content:center;font-weight:900;color:#fff;flex-shrink:0;">${esc((p.displayName || p.nombre).charAt(0).toUpperCase())}</div>`;

            const opcionesCols = [0, 1, 2].map(sIdx => {
                const op = (p.opciones && p.opciones[sIdx]) || { slot: sIdx, pais: `País ${sIdx + 1}`, img: '' };
                const reg = regalos[sIdx] || {};
                const regMini = reg.img
                    ? `<img src="${esc(reg.img)}" style="width:18px;height:18px;object-fit:contain;" onerror="this.style.display='none'">`
                    : '🎁';
                const previewHtml = op.img
                    ? `<img src="${esc(op.img)}" style="width:52px;height:52px;border-radius:10px;object-fit:cover;border:1.5px solid rgba(255,255,255,0.22);background:#000;" onerror="this.style.display='none'">`
                    : `<div style="width:52px;height:52px;border-radius:10px;border:1.5px dashed rgba(255,255,255,0.25);display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--muted);text-align:center;padding:2px;">Sin foto</div>`;

                return `
                    <div style="background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:9px;display:flex;flex-direction:column;gap:7px;">
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                            <span style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:800;color:#fde047;">
                                ${regMini} ${esc(reg.nombre || 'Regalo ' + (sIdx + 1))}
                            </span>
                            ${op.img ? `<button class="btn btn-ghost btn-sm" style="padding:2px 6px;font-size:10px;color:var(--red);" onclick="eeLimpiarImagenPais(${pIdx}, ${sIdx})" title="Quitar imagen">✖</button>` : ''}
                        </div>
                        <div style="display:flex;align-items:center;gap:8px;">
                            ${previewHtml}
                            <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:5px;">
                                <input type="text" class="input" value="${esc(op.pais)}" placeholder="Nombre país / equipo"
                                       style="height:32px;font-size:12px;font-weight:700;"
                                       onchange="eeEditarPais(${pIdx}, ${sIdx}, 'pais', this.value)">
                                <label class="btn btn-ghost btn-sm" style="cursor:pointer;text-align:center;font-size:11px;padding:4px 8px;">
                                    📷 Subir imagen
                                    <input type="file" accept="image/*" style="display:none;" onchange="eeSubirImagenPais(${pIdx}, ${sIdx}, this)">
                                </label>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');

            return `
                <div style="background:var(--surface2);border:1.5px solid ${p.activa ? 'var(--border)' : 'rgba(255,255,255,0.06)'};opacity:${p.activa ? '1' : '0.6'};border-radius:14px;padding:12px;">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
                        <div style="display:flex;align-items:center;gap:10px;">
                            <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;" title="Incluir en la dinámica">
                                <input type="checkbox" ${p.activa ? 'checked' : ''} style="width:16px;height:16px;accent-color:#10b981;cursor:pointer;"
                                       onchange="eeEditarParticipante(${pIdx}, 'activa', this.checked)">
                            </label>
                            <div style="display:flex;align-items:center;gap:4px;">
                                <span style="font-size:12px;font-weight:900;color:#ff2a5f;">#</span>
                                <input type="number" class="input" value="${p.numero}" min="1" max="99"
                                       style="width:58px;height:34px;text-align:center;font-weight:900;font-size:14px;"
                                       onchange="eeEditarParticipante(${pIdx}, 'numero', this.value)">
                            </div>
                            ${avatar}
                            <div>
                                <div style="font-size:14px;font-weight:900;color:#fff;">${esc(p.displayName || p.nombre)}</div>
                                <div style="font-size:11px;color:var(--muted);">Chat comenta <strong>${p.numero}</strong></div>
                            </div>
                        </div>
                        <button class="btn btn-ghost btn-sm" style="font-size:11px;" onclick="eeCopiarPaisesATodas(${pIdx})">
                            📋 Copiar estos 3 países a todas
                        </button>
                    </div>
                    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px;">
                        ${opcionesCols}
                    </div>
                </div>
            `;
        }).join('');
    }

    function renderLiveWidgets(st) {
        if (!st) return;

        // Estado & Timer badge
        const badge = document.getElementById('ee-status-badge');
        if (badge) {
            if (st.estado === 'pausado') {
                badge.textContent = '⏸ EN PAUSA';
                badge.style.background = 'rgba(245,158,11,0.2)';
                badge.style.color = '#fbbf24';
                badge.style.borderColor = 'rgba(245,158,11,0.45)';
            } else if (st.estado === 'finalizado') {
                badge.textContent = '🏁 FINALIZADA';
                badge.style.background = 'rgba(250,204,21,0.25)';
                badge.style.color = '#fde047';
                badge.style.borderColor = 'rgba(250,204,21,0.6)';
            } else {
                badge.textContent = '🟢 VOTACIÓN ACTIVA';
                badge.style.background = 'rgba(16,185,129,0.2)';
                badge.style.color = '#34d399';
                badge.style.borderColor = 'rgba(16,185,129,0.4)';
            }
        }

        const timerEl = document.getElementById('ee-timer-live');
        if (timerEl) {
            if (st.usandoTimer && (st.tiempoRestante > 0 || st.estado === 'finalizado')) {
                timerEl.style.display = 'inline-block';
                timerEl.textContent = `⏱ ${fmtTimer(st.tiempoRestante)}`;
            } else {
                timerEl.style.display = 'none';
            }
        }

        const selEl = document.getElementById('ee-total-selecciones');
        if (selEl) {
            selEl.textContent = `💬 ${st.totalSelecciones || 0} espectadores con # elegido`;
        }

        // Selector de bailarina del simulador
        const simSelect = document.getElementById('ee-sim-numero');
        if (simSelect) {
            const prevVal = simSelect.value;
            const activas = (st.participantes || []).filter(p => p.activa !== false);
            simSelect.innerHTML = activas.map(p =>
                `<option value="${p.numero}">#${p.numero} — ${esc(p.displayName || p.nombre)}</option>`
            ).join('');
            if (prevVal && activas.some(p => String(p.numero) === String(prevVal))) {
                simSelect.value = prevVal;
            }
        }

        // Alerta de regalos sin # comentado
        const sinBox = document.getElementById('ee-sin-seleccion-box');
        if (sinBox) {
            const lista = st.sinSeleccion || [];
            if (lista.length > 0) {
                const ultimo = lista[0];
                sinBox.style.display = 'block';
                sinBox.innerHTML = `⚠️ <strong>Último regalo sin número comentado:</strong> @${esc(ultimo.viewer)} envió <strong>${esc(ultimo.giftName)}</strong> (${fmtNum(ultimo.puntos)} 💎) sin comentar el # de bailarina primero.`;
            } else {
                sinBox.style.display = 'none';
            }
        }

        // Grilla del marcador en vivo
        const board = document.getElementById('ee-live-scoreboard');
        if (!board) return;
        const activas = (st.participantes || []).filter(p => p.activa !== false);
        const regalos = st.regalos || [];

        if (activas.length === 0) {
            board.innerHTML = '<div style="color:var(--muted);font-size:12px;">Sin bailarinas activas.</div>';
            return;
        }

        board.innerHTML = activas.map(p => {
            const liderText = p.liderSlot >= 0 && p.opciones[p.liderSlot]
                ? `👑 ${esc(p.opciones[p.liderSlot].pais)} (${fmtNum(p.votos[p.liderSlot])} 💎)`
                : (p.empate && p.totalPuntos > 0 ? '⚖️ Empate' : 'Sin votos aún');

            const rows = (p.opciones || []).map((op, idx) => {
                const isLider = p.liderSlot === idx && op.puntos > 0;
                const reg = regalos[idx] || {};
                const qEsc = esc(p.nombre).replace(/'/g, "\\'");
                return `
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:8px;background:${isLider ? 'rgba(255,215,0,0.14)' : 'rgba(255,255,255,0.03)'};border:1px solid ${isLider ? 'rgba(255,215,0,0.5)' : 'rgba(255,255,255,0.06)'};">
                        <div style="display:flex;align-items:center;gap:6px;min-width:0;flex:1;">
                            ${op.img ? `<img src="${esc(op.img)}" style="width:24px;height:24px;border-radius:5px;object-fit:cover;">` : ''}
                            <div style="min-width:0;">
                                <div style="font-size:12px;font-weight:800;color:${isLider ? '#fde047' : '#fff'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${isLider ? '👑 ' : ''}${esc(op.pais)}</div>
                                <div style="font-size:10px;color:var(--muted);">${esc(reg.nombre || '')} · ${op.regalos || 0} reg.</div>
                            </div>
                        </div>
                        <div style="display:flex;align-items:center;gap:4px;">
                            <span style="font-size:12px;font-weight:900;color:${isLider ? '#fde047' : '#38bdf8'};min-width:52px;text-align:right;">${fmtNum(op.puntos)} 💎</span>
                            <button class="btn btn-ghost btn-sm" style="padding:2px 6px;font-size:10px;" onclick="eeAjustarPuntos('${qEsc}', ${idx}, 10)" title="+10 💎">+10</button>
                            <button class="btn btn-ghost btn-sm" style="padding:2px 6px;font-size:10px;color:var(--red);" onclick="eeAjustarPuntos('${qEsc}', ${idx}, -10)" title="-10 💎">-10</button>
                        </div>
                    </div>
                `;
            }).join('');

            return `
                <div style="background:var(--surface2);border:1px solid var(--border);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:8px;">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                        <div style="display:flex;align-items:center;gap:8px;">
                            <span style="padding:2px 8px;border-radius:8px;background:#ff2a5f;color:#fff;font-size:12px;font-weight:900;">#${p.numero}</span>
                            <strong style="font-size:14px;color:#fff;">${esc(p.displayName || p.nombre)}</strong>
                        </div>
                        <span style="font-size:11px;color:#93c5fd;font-weight:700;">👥 ${p.votantes || 0}</span>
                    </div>
                    <div style="font-size:11px;font-weight:800;color:#fde047;">${liderText}</div>
                    <div style="display:flex;flex-direction:column;gap:5px;">
                        ${rows}
                    </div>
                </div>
            `;
        }).join('');
    }

    function poblarFormularioDesdeDraft() {
        if (!_eeDraft) return;
        const elActivo = document.getElementById('ee-activo');
        const elTitulo = document.getElementById('ee-titulo');
        const elSub = document.getElementById('ee-subtitulo');
        const elInst = document.getElementById('ee-mostrar-instruccion');
        const elDur = document.getElementById('ee-duracion');

        if (elActivo) elActivo.checked = _eeDraft.activo !== false;
        if (elTitulo) elTitulo.value = _eeDraft.titulo || 'ELIGE SU CAMISETA';
        if (elSub) elSub.value = _eeDraft.subtitulo || '';
        if (elInst) elInst.checked = _eeDraft.mostrarInstruccion !== false;
        if (elDur) elDur.value = _eeDraft.duracionSeg || 0;

        renderRegalosGlobales();
        renderParticipantesEditor();
    }

    function bindSocketListeners() {
        if (_eeSocketBound) return;
        if (typeof socket === 'undefined' || !socket) return;
        _eeSocketBound = true;

        socket.on('elegirEquipoEstado', (data) => {
            _eeState = data;
            if (!_eeDraft) {
                _eeDraft = cloneDraftFromState(data);
                if (_eeMounted) poblarFormularioDesdeDraft();
            }
            if (_eeMounted) renderLiveWidgets(data);
        });

        socket.on('elegirEquipoTick', (tick) => {
            if (_eeState) {
                _eeState.tiempoRestante = tick.tiempoRestante;
                _eeState.usandoTimer = true;
            }
            const timerEl = document.getElementById('ee-timer-live');
            if (timerEl) {
                timerEl.style.display = 'inline-block';
                timerEl.textContent = `⏱ ${fmtTimer(tick.tiempoRestante)}`;
            }
        });

        socket.on('elegirEquipoSeleccion', () => {
            // Refrescar estado liviano si estamos viendo la pestaña
            const tab = document.getElementById('tab-elegir-equipo');
            if (tab && tab.classList.contains('active')) {
                fetch('/api/elegir-equipo/estado')
                    .then(r => r.json())
                    .then(data => {
                        _eeState = data;
                        renderLiveWidgets(data);
                    })
                    .catch(() => {});
            }
        });

        socket.on('elegirEquipoSinSeleccion', (aviso) => {
            if (_eeState) {
                _eeState.sinSeleccion = [aviso, ...(_eeState.sinSeleccion || [])].slice(0, 8);
                if (_eeMounted) renderLiveWidgets(_eeState);
            }
        });
    }

    async function cargarElegirEquipoConfig(forceReload = false) {
        ensureShell();
        bindSocketListeners();
        try {
            const data = await fetch('/api/elegir-equipo/estado').then(r => r.json());
            _eeState = data;
            if (!_eeDraft || forceReload) {
                _eeDraft = cloneDraftFromState(data);
                poblarFormularioDesdeDraft();
            }
            renderLiveWidgets(data);
            _eeInitialized = true;
        } catch (e) {
            console.error('[ElegirEquipo] Error cargando estado:', e);
        }
    }

    // ── Acciones expuestas globalmente para los handlers HTML ──────

    window.cargarElegirEquipoConfig = cargarElegirEquipoConfig;

    window.eeRecargarDesdeServidor = async function () {
        await cargarElegirEquipoConfig(true);
    };

    window.eeSetTimerPreset = function (seg) {
        const el = document.getElementById('ee-duracion');
        if (el) el.value = seg;
        if (_eeDraft) _eeDraft.duracionSeg = seg;
    };

    window.eeToggleGiftDropdown = async function (slotIdx) {
        [0, 1, 2].forEach(i => {
            if (i !== slotIdx) {
                const other = document.getElementById(`ee-gift-dd-${i}`);
                if (other) other.style.display = 'none';
            }
        });
        const dd = document.getElementById(`ee-gift-dd-${slotIdx}`);
        if (!dd) return;
        const willOpen = dd.style.display === 'none';
        dd.style.display = willOpen ? 'block' : 'none';
        if (willOpen) {
            const inp = document.getElementById(`ee-gift-search-${slotIdx}`);
            if (inp) { inp.value = ''; inp.focus(); }
            await window.eeFiltrarGiftSlot(slotIdx, '');
        }
    };

    window.eeFiltrarGiftSlot = async function (slotIdx, q) {
        const resEl = document.getElementById(`ee-gift-results-${slotIdx}`);
        if (!resEl) return;
        resEl.innerHTML = '<div style="padding:6px;font-size:11px;color:var(--muted);">Cargando catálogo...</div>';
        const lista = await cargarCatalogoLocal(q);
        if (!lista || lista.length === 0) {
            resEl.innerHTML = '<div style="padding:6px;font-size:11px;color:var(--muted);">Sin resultados (puedes escribir el nombre manualmente abajo)</div>';
            return;
        }
        resEl.innerHTML = lista.map(g => {
            const payload = encodeURIComponent(JSON.stringify({
                name: g.name || '',
                id: g.id || g.giftId || '',
                imageUrl: g.imageUrl || '',
                diamondCount: g.diamondCount || 1
            }));
            return `
                <div onclick="eeElegirGiftCatalogo(${slotIdx}, '${payload}')"
                     style="display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:8px;cursor:pointer;"
                     onmouseover="this.style.background='rgba(255,255,255,0.08)'" onmouseout="this.style.background=''">
                    ${g.imageUrl ? `<img src="${esc(g.imageUrl)}" style="width:26px;height:26px;object-fit:contain;border-radius:5px;" onerror="this.style.display='none'">` : '🎁'}
                    <div style="flex:1;min-width:0;">
                        <div style="font-size:12px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(g.name)}</div>
                        <div style="font-size:10px;color:var(--muted);">${fmtNum(g.diamondCount || 1)} 💎</div>
                    </div>
                </div>
            `;
        }).join('');
    };

    window.eeElegirGiftCatalogo = function (slotIdx, encodedJson) {
        try {
            const g = JSON.parse(decodeURIComponent(encodedJson));
            if (!_eeDraft) return;
            const nombreVal = (g.diamondCount > 1 && (g.name.toLowerCase() === 'rosa' || g.name.toLowerCase() === 'rose'))
                ? `${g.name} ${g.diamondCount}`
                : g.name;
            _eeDraft.regalos[slotIdx] = {
                slot: slotIdx,
                nombre: nombreVal,
                giftId: String(g.id || ''),
                img: g.imageUrl || '',
                diamantes: parseInt(g.diamondCount, 10) || 1
            };
            renderRegalosGlobales();
            renderParticipantesEditor();
        } catch (e) {
            console.error('[ElegirEquipo] Error seleccionando regalo:', e);
        }
    };

    window.eeEditarGiftManual = function (slotIdx, field, val) {
        if (!_eeDraft || !_eeDraft.regalos[slotIdx]) return;
        if (field === 'diamantes') {
            _eeDraft.regalos[slotIdx].diamantes = Math.max(1, parseInt(val, 10) || 1);
        } else {
            _eeDraft.regalos[slotIdx].nombre = String(val || '').trim();
            _eeDraft.regalos[slotIdx].giftId = '';
        }
        renderRegalosGlobales();
        renderParticipantesEditor();
    };

    window.eeEditarParticipante = function (pIdx, field, val) {
        if (!_eeDraft || !_eeDraft.participantes[pIdx]) return;
        if (field === 'numero') {
            _eeDraft.participantes[pIdx].numero = Math.max(1, Math.min(99, parseInt(val, 10) || 1));
        } else if (field === 'activa') {
            _eeDraft.participantes[pIdx].activa = !!val;
        }
        renderParticipantesEditor();
    };

    window.eeEditarPais = function (pIdx, sIdx, field, val) {
        if (!_eeDraft || !_eeDraft.participantes[pIdx] || !_eeDraft.participantes[pIdx].opciones[sIdx]) return;
        _eeDraft.participantes[pIdx].opciones[sIdx][field] = String(val || '').trim();
    };

    window.eeLimpiarImagenPais = function (pIdx, sIdx) {
        if (!_eeDraft || !_eeDraft.participantes[pIdx] || !_eeDraft.participantes[pIdx].opciones[sIdx]) return;
        _eeDraft.participantes[pIdx].opciones[sIdx].img = '';
        renderParticipantesEditor();
    };

    window.eeSubirImagenPais = async function (pIdx, sIdx, inputEl) {
        const file = inputEl && inputEl.files && inputEl.files[0];
        if (!file || !_eeDraft || !_eeDraft.participantes[pIdx]) return;

        try {
            let base64 = '';
            if (typeof window.comprimirImagenWebP === 'function') {
                base64 = await window.comprimirImagenWebP(file, 360, 0.85);
            } else {
                base64 = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result);
                    reader.onerror = reject;
                    reader.readAsDataURL(file);
                });
            }

            const p = _eeDraft.participantes[pIdx];
            const op = p.opciones[sIdx];
            const res = await fetch('/api/elegir-equipo/subir-imagen', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    imagen: base64,
                    nombre: `${p.nombre}_${op.pais || sIdx + 1}`
                })
            });
            const data = await res.json();
            if (res.ok && data.url) {
                op.img = data.url;
                renderParticipantesEditor();
            } else {
                alert('Error subiendo imagen: ' + (data.error || 'Desconocido'));
            }
        } catch (e) {
            console.error('[ElegirEquipo] Error subiendo imagen país:', e);
            alert('No se pudo subir la imagen.');
        } finally {
            if (inputEl) inputEl.value = '';
        }
    };

    window.eeCopiarPaisesATodas = function (sourceIdx) {
        if (!_eeDraft || !_eeDraft.participantes[sourceIdx]) return;
        const srcOps = _eeDraft.participantes[sourceIdx].opciones;
        _eeDraft.participantes.forEach((p, idx) => {
            if (idx !== sourceIdx) {
                p.opciones = srcOps.map(o => ({ slot: o.slot, pais: o.pais, img: o.img }));
            }
        });
        renderParticipantesEditor();
    };

    window.eeGuardarConfig = async function () {
        if (!_eeDraft) return;
        const elActivo = document.getElementById('ee-activo');
        const elTitulo = document.getElementById('ee-titulo');
        const elSub = document.getElementById('ee-subtitulo');
        const elInst = document.getElementById('ee-mostrar-instruccion');
        const elDur = document.getElementById('ee-duracion');

        _eeDraft.activo = elActivo ? elActivo.checked : true;
        _eeDraft.titulo = elTitulo ? elTitulo.value.trim() : 'ELIGE SU CAMISETA';
        _eeDraft.subtitulo = elSub ? elSub.value.trim() : '';
        _eeDraft.mostrarInstruccion = elInst ? elInst.checked : true;
        _eeDraft.duracionSeg = elDur ? Math.max(0, parseInt(elDur.value, 10) || 0) : 0;

        // Validar que no haya números duplicados en bailarinas activas
        const nums = new Set();
        for (const p of _eeDraft.participantes) {
            if (p.activa) {
                if (nums.has(p.numero)) {
                    alert(`⚠️ El número #${p.numero} está repetido en más de una bailarina activa. Asigna un número distinto a cada bailarina.`);
                    return;
                }
                nums.add(p.numero);
            }
        }

        const btnTop = document.getElementById('ee-btn-guardar-top');
        const btnBot = document.getElementById('ee-btn-guardar-bottom');
        if (btnTop) btnTop.textContent = '⏳ Guardando...';
        if (btnBot) btnBot.textContent = '⏳ Guardando...';

        try {
            const res = await fetch('/api/elegir-equipo/config', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(_eeDraft)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Error al guardar');
            _eeState = data.estado;
            _eeDraft = cloneDraftFromState(data.estado);
            poblarFormularioDesdeDraft();
            renderLiveWidgets(data.estado);

            if (btnTop) btnTop.textContent = '✅ ¡Guardado!';
            if (btnBot) btnBot.textContent = '✅ ¡Configuración Guardada!';
            setTimeout(() => {
                if (btnTop) btnTop.textContent = '💾 Guardar Configuración';
                if (btnBot) btnBot.textContent = '💾 Guardar Regalos, Números y Países';
            }, 1800);
        } catch (e) {
            alert('❌ Error guardando configuración: ' + e.message);
            if (btnTop) btnTop.textContent = '💾 Guardar Configuración';
            if (btnBot) btnBot.textContent = '💾 Guardar Regalos, Números y Países';
        }
    };

    window.eeIniciar = async function (reanudar) {
        const elDur = document.getElementById('ee-duracion');
        const duracionSeg = elDur ? Math.max(0, parseInt(elDur.value, 10) || 0) : 0;
        const isPaused = _eeState && _eeState.estado === 'pausado';
        try {
            const res = await fetch('/api/elegir-equipo/iniciar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    duracionSeg,
                    reanudar: reanudar || isPaused
                })
            });
            const data = await res.json();
            if (data && data.estado) {
                _eeState = data.estado;
                renderLiveWidgets(data.estado);
            }
        } catch (e) {
            console.error('[ElegirEquipo] Error iniciando:', e);
        }
    };

    window.eePausar = async function () {
        try {
            const res = await fetch('/api/elegir-equipo/pausar', { method: 'POST' });
            const data = await res.json();
            if (data && data.estado) {
                _eeState = data.estado;
                renderLiveWidgets(data.estado);
            }
        } catch (e) {
            console.error('[ElegirEquipo] Error pausando:', e);
        }
    };

    window.eeFinalizar = async function () {
        try {
            const res = await fetch('/api/elegir-equipo/finalizar', { method: 'POST' });
            const data = await res.json();
            if (data && data.estado) {
                _eeState = data.estado;
                renderLiveWidgets(data.estado);
            }
        } catch (e) {
            console.error('[ElegirEquipo] Error finalizando:', e);
        }
    };

    window.eeReiniciar = async function () {
        if (!confirm('¿Reiniciar todos los votos y selecciones del chat a cero? (Tus regalos y países guardados se conservan)')) return;
        try {
            const res = await fetch('/api/elegir-equipo/reset', { method: 'POST' });
            const data = await res.json();
            if (data && data.estado) {
                _eeState = data.estado;
                renderLiveWidgets(data.estado);
            }
        } catch (e) {
            console.error('[ElegirEquipo] Error reiniciando:', e);
        }
    };

    window.eeAjustarPuntos = async function (bailarina, slot, delta) {
        try {
            const res = await fetch('/api/elegir-equipo/ajustar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ bailarina, slot, delta })
            });
            const data = await res.json();
            if (data && data.estado) {
                _eeState = data.estado;
                renderLiveWidgets(data.estado);
            }
        } catch (e) {
            console.error('[ElegirEquipo] Error ajustando puntos:', e);
        }
    };

    window.eeSimular = async function (slotIdx) {
        const viewer = (document.getElementById('ee-sim-viewer')?.value || 'FanPrueba').trim();
        const numero = parseInt(document.getElementById('ee-sim-numero')?.value || '1', 10);
        try {
            const res = await fetch('/api/elegir-equipo/simular', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ viewer, numero, slot: slotIdx, repeat: 1 })
            });
            const data = await res.json();
            if (data && data.estado) {
                _eeState = data.estado;
                renderLiveWidgets(data.estado);
            }
        } catch (e) {
            console.error('[ElegirEquipo] Error simulando voto:', e);
        }
    };

    // Cerrar dropdowns de regalos si se hace clic fuera
    document.addEventListener('click', (e) => {
        if (!e.target.closest('#ee-regalos-grid')) {
            [0, 1, 2].forEach(i => {
                const dd = document.getElementById(`ee-gift-dd-${i}`);
                if (dd) dd.style.display = 'none';
            });
        }
    });

    // Inicializar listeners de socket tan pronto cargue la página
    window.addEventListener('DOMContentLoaded', () => {
        bindSocketListeners();
    });
    setTimeout(bindSocketListeners, 500);
})();
