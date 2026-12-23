// ═══════════════════════════════════════════════════════════════════
//  📊 TikDance – control-mensual.js
//  Dashboard de Control Mensual, Conciliación Manual y Bonificaciones
//  (Exclusivo para Administradores — reutilizable en Urban Queens y Cosmic)
// ═══════════════════════════════════════════════════════════════════
(function () {
    let _streamer = '';
    let _mesKey = '';
    let _libro = null;
    let _sheetTab = 'diario'; // 'diario' | 'mensual' | 'individual' | 'config'
    let _selectedPersona = null; // { tipo: 'bailarina'|'productor', id: string }
    let _dirtyDias = {}; // fecha -> { fecha, diamantesApp, dineroUsd, nota }
    let _chartComparativo = null;
    let _stylesInjected = false;
    let _isSaving = false;

    const NOMBRES_MESES = [
        'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
        'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];

    function esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function fmtInt(n) {
        if (n === null || n === undefined || n === '') return '—';
        return Math.round(Number(n) || 0).toLocaleString('es-ES');
    }

    function fmtUsd(n) {
        if (n === null || n === undefined || n === '') return '—';
        return '$ ' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function fmtLocal(n, moneda = 'COP') {
        if (n === null || n === undefined || n === '') return '—';
        return '$ ' + Math.round(Number(n) || 0).toLocaleString('es-ES') + ' ' + esc(moneda);
    }

    function fmtMesLabel(mesKey) {
        const parts = String(mesKey || '').split('-');
        if (parts.length !== 2) return mesKey || '';
        const idx = parseInt(parts[1], 10) - 1;
        return `${NOMBRES_MESES[idx] || parts[1]} ${parts[0]}`;
    }

    function getCurrentMonthKey() {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        return `${y}-${m}`;
    }

    function evalExprClient(raw, decimals = 2) {
        if (raw === null || raw === undefined) return { empty: true, value: null, invalid: false };
        let str = String(raw).trim();
        if (!str) return { empty: true, value: null, invalid: false };
        str = str.replace(/^=+/, '').replace(/\$/g, '').replace(/\s+/g, '');
        if (!/^[0-9.,+\-]+$/.test(str)) return { empty: false, value: null, invalid: true };
        const matches = str.match(/[+\-]?[^+\-]+/g);
        if (!matches) return { empty: false, value: null, invalid: true };
        let total = 0;
        for (const token of matches) {
            const sign = token.startsWith('-') ? -1 : 1;
            let numStr = token.replace(/^[+\-]/, '');
            if (!numStr) return { empty: false, value: null, invalid: true };
            if (decimals === 0) {
                if (/^\d{1,3}(,\d{3})+$/.test(numStr)) numStr = numStr.replace(/,/g, '');
                else if (/^\d{1,3}(\.\d{3})+$/.test(numStr)) numStr = numStr.replace(/\./g, '');
                else numStr = numStr.replace(/,/g, '');
            } else {
                if (numStr.includes(',') && numStr.includes('.')) {
                    if (numStr.lastIndexOf(',') > numStr.lastIndexOf('.')) numStr = numStr.replace(/\./g, '').replace(',', '.');
                    else numStr = numStr.replace(/,/g, '');
                } else if (numStr.includes(',')) {
                    const p = numStr.split(',');
                    if (p.length === 2 && p[1].length <= 2) numStr = `${p[0]}.${p[1]}`;
                    else numStr = numStr.replace(/,/g, '');
                }
            }
            if (!/^\d+(\.\d+)?$/.test(numStr)) return { empty: false, value: null, invalid: true };
            const v = parseFloat(numStr);
            if (!Number.isFinite(v)) return { empty: false, value: null, invalid: true };
            total += sign * v;
        }
        if (total < 0) return { empty: false, value: null, invalid: true };
        const factor = Math.pow(10, decimals);
        return { empty: false, value: decimals === 0 ? Math.round(total) : Math.round(total * factor) / factor, invalid: false };
    }

    function injectStyles() {
        if (_stylesInjected) return;
        _stylesInjected = true;
        const style = document.createElement('style');
        style.id = 'cm-styles';
        style.textContent = `
            .cm-wrap { display: flex; flex-direction: column; gap: 16px; width: 100%; }
            .cm-toolbar {
                display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
                gap: 12px; padding: 14px 18px; background: var(--surface); border: 1px solid var(--border);
                border-radius: 12px;
            }
            .cm-toolbar-group { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
            .cm-kpis {
                display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
                gap: 12px; width: 100%;
            }
            .cm-kpi {
                background: var(--surface); border: 1px solid var(--border); border-radius: 10px;
                padding: 13px 16px; border-left: 4px solid var(--indigo);
            }
            .cm-kpi-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; color: var(--muted); }
            .cm-kpi-val { font-size: 21px; font-weight: 800; color: #fff; margin-top: 4px; line-height: 1.2; }
            .cm-kpi-sub { font-size: 11px; color: var(--muted); margin-top: 4px; }
            .cm-sheet-tabs { display: flex; flex-wrap: wrap; gap: 8px; }
            .cm-sheet-tab {
                padding: 8px 14px; border-radius: 8px; font-size: 12.5px; font-weight: 700; cursor: pointer;
                background: var(--surface2); color: var(--muted); border: 1px solid var(--border);
                transition: all 0.15s ease;
            }
            .cm-sheet-tab:hover { color: #fff; border-color: var(--border-hi); }
            .cm-sheet-tab.active {
                background: linear-gradient(135deg, var(--indigo), var(--pink));
                color: #fff; border-color: transparent;
            }
            .cm-alerts {
                background: rgba(245, 158, 11, 0.08); border: 1px solid rgba(245, 158, 11, 0.35);
                border-radius: 10px; padding: 12px 16px; display: flex; flex-direction: column; gap: 6px;
            }
            .cm-alert-item { font-size: 12px; color: #fde68a; display: flex; align-items: center; gap: 8px; }
            .cm-alert-item.danger { color: #fca5a5; }
            .cm-table-scroll {
                overflow-x: auto; max-height: 620px; overflow-y: auto;
                border: 1px solid var(--border); border-radius: 10px; background: var(--surface);
            }
            .cm-table { width: 100%; border-collapse: collapse; font-size: 12px; white-space: nowrap; }
            .cm-table th {
                position: sticky; top: 0; z-index: 6; background: #161c2f; color: #cbd5e1;
                font-size: 10px; text-transform: uppercase; letter-spacing: 0.4px;
                padding: 10px 8px; border-bottom: 1px solid var(--border-hi); text-align: right;
            }
            .cm-table th.left, .cm-table td.left { text-align: left; }
            .cm-table th.center, .cm-table td.center { text-align: center; }
            .cm-table th.manual-col { background: rgba(245, 158, 11, 0.18); color: #fde68a; }
            .cm-table td {
                padding: 6px 8px; border-bottom: 1px solid rgba(255, 255, 255, 0.04);
                text-align: right; color: var(--text); vertical-align: middle;
            }
            .cm-table tbody tr:hover { background: rgba(99, 102, 241, 0.06); }
            .cm-table tbody tr.cm-row-dirty { background: rgba(245, 158, 11, 0.09); }
            .cm-table tbody tr.cm-row-empty td { color: rgba(148, 163, 184, 0.45); }
            .cm-table tfoot td {
                position: sticky; bottom: 0; z-index: 6; background: #182038;
                font-weight: 800; color: #fff; padding: 10px 8px;
                border-top: 2px solid var(--border-hi);
            }
            .cm-input-manual {
                width: 112px; padding: 5px 7px; font-size: 12px; font-weight: 700; text-align: right;
                background: rgba(245, 158, 11, 0.10); color: #fef3c7;
                border: 1px solid rgba(245, 158, 11, 0.35); border-radius: 6px; outline: none;
            }
            .cm-input-manual:focus { border-color: #f59e0b; background: rgba(245, 158, 11, 0.18); }
            .cm-input-manual.invalid { border-color: var(--red); background: rgba(239, 68, 68, 0.18); }
            .cm-input-nota {
                width: 170px; padding: 5px 7px; font-size: 11.5px; text-align: left;
                background: rgba(255, 255, 255, 0.04); color: #e2e8f0;
                border: 1px solid var(--border); border-radius: 6px; outline: none;
            }
            .cm-input-nota:focus { border-color: var(--indigo); background: rgba(99, 102, 241, 0.10); }
            .cm-badge {
                display: inline-flex; align-items: center; gap: 4px;
                padding: 2px 7px; border-radius: 999px; font-size: 11px; font-weight: 700;
            }
            .cm-badge-ok { background: rgba(16, 185, 129, 0.16); color: #6ee7b7; }
            .cm-badge-warn { background: rgba(245, 158, 11, 0.18); color: #fcd34d; }
            .cm-badge-err { background: rgba(239, 68, 68, 0.18); color: #fca5a5; }
            .cm-badge-info { background: rgba(99, 102, 241, 0.18); color: #c7d2fe; }
            .cm-mini-btn {
                padding: 4px 7px; font-size: 11px; border-radius: 6px; cursor: pointer;
                background: var(--surface2); color: #cbd5e1; border: 1px solid var(--border);
            }
            .cm-mini-btn:hover { background: var(--surface3); color: #fff; border-color: var(--border-hi); }
            .cm-pills { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
            .cm-pill {
                display: inline-flex; align-items: center; gap: 6px; padding: 7px 13px;
                border-radius: 999px; font-size: 12px; font-weight: 700; cursor: pointer;
                background: var(--surface2); color: var(--muted); border: 1px solid var(--border);
            }
            .cm-pill.active { background: var(--surface3); color: #fff; border-color: var(--pink); box-shadow: 0 0 10px rgba(236,72,153,0.25); }
            .cm-progress-bar {
                width: 100%; height: 14px; border-radius: 999px; background: var(--surface3);
                overflow: hidden; border: 1px solid var(--border);
            }
            .cm-progress-fill {
                height: 100%; border-radius: 999px;
                background: linear-gradient(90deg, var(--indigo), var(--pink), var(--green));
                transition: width 0.35s ease;
            }
            .cm-config-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
            .cm-field { display: flex; flex-direction: column; gap: 4px; }
            .cm-field label { font-size: 11px; font-weight: 700; color: var(--muted); text-transform: uppercase; }
            .cm-field input, .cm-field select {
                height: 36px; padding: 6px 10px; border-radius: 8px;
                background: var(--surface2); color: #fff; border: 1px solid var(--border); font-size: 13px;
            }
        `;
        document.head.appendChild(style);
    }

    function getContainer() {
        return document.getElementById('analytics-section-control-mensual');
    }

    function toast(msg, icon = 'success') {
        if (typeof showToast === 'function') {
            showToast(msg, icon);
        } else if (window.Swal) {
            Swal.fire({ toast: true, position: 'top-end', icon, title: msg, showConfirmButton: false, timer: 2500 });
        }
    }

    async function cargar(streamer, mesOptional = null) {
        injectStyles();
        const container = getContainer();
        if (!container) return;

        if (streamer) _streamer = streamer;
        if (mesOptional) _mesKey = mesOptional;
        if (!_mesKey) _mesKey = getCurrentMonthKey();

        _dirtyDias = {};
        container.innerHTML = `<div class="card" style="padding: 36px; text-align: center; color: var(--muted);">⏳ Cargando Control Mensual de <strong>${esc(_streamer)}</strong> (${esc(fmtMesLabel(_mesKey))})...</div>`;

        try {
            const url = `/api/analytics/control-mensual?mes=${encodeURIComponent(_mesKey)}&user=${encodeURIComponent(_streamer)}`;
            const res = await fetch(url);
            if (res.status === 403) {
                container.innerHTML = `<div class="card" style="padding: 28px; text-align: center; color: #fca5a5;">🔒 Acceso restringido: solo administradores pueden acceder al Control Mensual y Conciliación.</div>`;
                return;
            }
            if (!res.ok) {
                const errJson = await res.json().catch(() => ({}));
                throw new Error(errJson.error || `Error HTTP ${res.status}`);
            }
            _libro = await res.json();
            _mesKey = _libro.mesKey || _mesKey;

            // Seleccionar primera bailarina por defecto en vista individual si no hay selección válida
            if (!_selectedPersona) {
                if (_libro.bailarinas && _libro.bailarinas.length > 0) {
                    _selectedPersona = { tipo: 'bailarina', id: _libro.bailarinas[0].name };
                } else if (_libro.productores && _libro.productores.length > 0) {
                    _selectedPersona = { tipo: 'productor', id: _libro.productores[0].id };
                }
            } else if (_selectedPersona.tipo === 'bailarina' && !_libro.hojasIndividuales.bailarinas[_selectedPersona.id]) {
                _selectedPersona = _libro.bailarinas.length > 0 ? { tipo: 'bailarina', id: _libro.bailarinas[0].name } : null;
            } else if (_selectedPersona.tipo === 'productor' && !_libro.hojasIndividuales.productores[_selectedPersona.id]) {
                _selectedPersona = _libro.productores.length > 0 ? { tipo: 'productor', id: _libro.productores[0].id } : null;
            }

            render();
        } catch (err) {
            console.error('Error cargando control mensual:', err);
            container.innerHTML = `
                <div class="card" style="padding: 24px; color: #fca5a5; display: flex; flex-direction: column; gap: 10px;">
                    <strong>⚠️ No se pudo cargar el Control Mensual</strong>
                    <span style="font-size: 12px; color: var(--muted);">${esc(err.message)}</span>
                    <div><button class="btn btn-primary" onclick="window.ControlMensualUI.cargar()">🔄 Reintentar</button></div>
                </div>
            `;
        }
    }

    function render() {
        const container = getContainer();
        if (!container || !_libro) return;

        const td = _libro.totalesDiario;
        const rm = _libro.resumenMensual;
        const cfg = _libro.config;
        const moneda = cfg.monedaLocal || 'COP';
        const dirtyCount = Object.keys(_dirtyDias).length;

        const diffColor = td.diferencia === 0 ? 'var(--green)' : (td.diferencia < 0 ? 'var(--red)' : 'var(--yellow)');
        const diffSign = td.diferencia > 0 ? '+' : '';

        const alertsHtml = (_libro.alertas && _libro.alertas.length > 0) ? `
            <div class="cm-alerts">
                <div style="font-size: 11px; font-weight: 800; text-transform: uppercase; color: #fbbf24; letter-spacing: 0.5px;">
                    ⚠️ Alertas de Conciliación Detectadas (${_libro.alertas.length})
                </div>
                ${_libro.alertas.map(a => `
                    <div class="cm-alert-item ${a.tipo === 'danger' ? 'danger' : ''}">
                        <span>${a.tipo === 'danger' ? '🔴' : '🟡'}</span>
                        <span>${esc(a.mensaje)}</span>
                        <button class="cm-mini-btn" style="margin-left:auto;" onclick="window.ControlMensualUI.verDetalleDia('${esc(a.fecha)}')">🔍 Investigar</button>
                    </div>
                `).join('')}
            </div>
        ` : '';

        container.innerHTML = `
            <div class="cm-wrap">
                <!-- Barra Superior -->
                <div class="cm-toolbar">
                    <div class="cm-toolbar-group">
                        <span style="font-size: 14px; font-weight: 800; color: #fff;">📊 Control Mensual</span>
                        <input type="month" id="cm-input-mes" value="${esc(_mesKey)}"
                            onchange="window.ControlMensualUI.cambiarMes(this.value)"
                            style="height: 36px; padding: 4px 10px; border-radius: 8px; background: var(--surface2); color: #fff; border: 1.5px solid var(--indigo); font-weight: 700; font-size: 13px;" />
                        <span class="cm-badge cm-badge-info">
                            ${_libro.configHeredadoDe ? `Config heredada de ${esc(_libro.configHeredadoDe)}` : `Config propia de ${esc(_mesKey)}`}
                        </span>
                    </div>
                    <div class="cm-toolbar-group">
                        <button id="cm-btn-save-all" class="btn ${dirtyCount > 0 ? 'btn-primary' : ''}"
                            onclick="window.ControlMensualUI.guardarCambiosDiarios()"
                            style="height: 36px; padding: 0 14px; font-size: 12.5px; font-weight: 700; border-radius: 8px; ${dirtyCount > 0 ? 'box-shadow: 0 0 14px rgba(236,72,153,0.45);' : 'background: var(--surface2); color: var(--muted); border: 1px solid var(--border);'}">
                            💾 Guardar Cambios${dirtyCount > 0 ? ` (${dirtyCount})` : ''}
                        </button>
                        <button class="btn" onclick="window.ControlMensualUI.exportarCsv()"
                            style="height: 36px; padding: 0 14px; font-size: 12.5px; font-weight: 700; border-radius: 8px; background: rgba(16,185,129,0.16); color: #6ee7b7; border: 1px solid rgba(16,185,129,0.35);">
                            📥 Exportar Excel (CSV)
                        </button>
                        <button class="btn" onclick="window.ControlMensualUI.cargar()"
                            style="height: 36px; padding: 0 12px; font-size: 12.5px; border-radius: 8px; background: var(--surface2); color: #fff; border: 1px solid var(--border);">
                            🔄
                        </button>
                    </div>
                </div>

                <!-- KPIs del Mes -->
                <div class="cm-kpis">
                    <div class="cm-kpi" style="border-left-color: var(--pink);">
                        <div class="cm-kpi-label">Diamantes TikDance (Bailarinas)</div>
                        <div class="cm-kpi-val">${fmtInt(td.diamantesBailarinas)} 💎</div>
                        <div class="cm-kpi-sub">
                            ${td.diasActivosBailarinas} días activos${td.ajustesTotal !== 0 ? ` · Ajustes: ${td.ajustesTotal > 0 ? '+' : ''}${fmtInt(td.ajustesTotal)}` : ''}
                        </div>
                    </div>
                    <div class="cm-kpi" style="border-left-color: var(--yellow);">
                        <div class="cm-kpi-label">Diamantes TikTok App (Manual)</div>
                        <div class="cm-kpi-val">${fmtInt(td.diamantesApp)} 💎</div>
                        <div class="cm-kpi-sub">${td.diasActivosApp} días cargados</div>
                    </div>
                    <div class="cm-kpi" style="border-left-color: ${diffColor};">
                        <div class="cm-kpi-label">Diferencia (App − Bailarinas)</div>
                        <div class="cm-kpi-val" style="color: ${diffColor};">${diffSign}${fmtInt(td.diferencia)} 💎</div>
                        <div class="cm-kpi-sub">
                            Sin asignar en live: ${fmtInt(td.diamantesSinAsignar)} 💎
                        </div>
                    </div>
                    <div class="cm-kpi" style="border-left-color: var(--green);">
                        <div class="cm-kpi-label">Dinero Real Generado (USD)</div>
                        <div class="cm-kpi-val">${fmtUsd(td.dineroUsd)}</div>
                        <div class="cm-kpi-sub">Tasa prom: ${td.tasaPromedioMes ? `${td.tasaPromedioMes} 💎/$1` : `Fallback ${cfg.tasaDiamantesFallback}`}</div>
                    </div>
                    <div class="cm-kpi" style="border-left-color: var(--cyan);">
                        <div class="cm-kpi-label">Meta Grupal (${fmtInt(rm.metaEquipo.metaDiamantes)})</div>
                        <div class="cm-kpi-val">${rm.metaEquipo.avancePct}% ${rm.metaEquipo.cumplida ? '✅' : ''}</div>
                        <div class="cm-kpi-sub">${rm.metaEquipo.cumplida ? `Bono equipo: ${fmtUsd(rm.metaEquipo.valorBonoUsd)}` : `Faltan ${fmtInt(rm.metaEquipo.faltan)} 💎`}</div>
                    </div>
                    <div class="cm-kpi" style="border-left-color: var(--indigo);">
                        <div class="cm-kpi-label">Total Bonos a Pagar</div>
                        <div class="cm-kpi-val">${fmtUsd(rm.totalBonosPagar.valorBonoUsd)}</div>
                        <div class="cm-kpi-sub">${fmtLocal(rm.totalBonosPagar.valorBonoLocal, moneda)} (${rm.totalBonosPagar.porcentajeSobreIngreso}%)</div>
                    </div>
                </div>

                ${alertsHtml}

                <!-- Sub-pestañas estilo hojas de Excel -->
                <div class="cm-sheet-tabs">
                    <button class="cm-sheet-tab ${_sheetTab === 'diario' ? 'active' : ''}" onclick="window.ControlMensualUI.cambiarHoja('diario')">📅 Resumen Diario (Conciliación)</button>
                    <button class="cm-sheet-tab ${_sheetTab === 'mensual' ? 'active' : ''}" onclick="window.ControlMensualUI.cambiarHoja('mensual')">🏆 Resumen Mensual y Metas</button>
                    <button class="cm-sheet-tab ${_sheetTab === 'individual' ? 'active' : ''}" onclick="window.ControlMensualUI.cambiarHoja('individual')">💃 Hojas Individuales</button>
                    <button class="cm-sheet-tab ${_sheetTab === 'config' ? 'active' : ''}" onclick="window.ControlMensualUI.cambiarHoja('config')">⚙️ Configuración (${esc(moneda)} / Metas)</button>
                </div>

                <!-- Contenido de la hoja activa -->
                <div id="cm-sheet-body" style="width: 100%;"></div>
            </div>
        `;

        renderActiveSheet();
    }

    function renderActiveSheet() {
        const body = document.getElementById('cm-sheet-body');
        if (!body || !_libro) return;

        if (_chartComparativo) {
            try { _chartComparativo.destroy(); } catch (e) {}
            _chartComparativo = null;
        }

        if (_sheetTab === 'diario') renderHojaDiario(body);
        else if (_sheetTab === 'mensual') renderHojaMensual(body);
        else if (_sheetTab === 'individual') renderHojaIndividual(body);
        else if (_sheetTab === 'config') renderHojaConfig(body);
    }

    // ── HOJA 1: RESUMEN DIARIO (CONCILIACIÓN) ────────────────────────
    function renderHojaDiario(body) {
        const bailarinas = _libro.bailarinas || [];
        const prodActivos = _libro.productoresActivos || [];
        const td = _libro.totalesDiario;

        const rowsHtml = _libro.resumenDiario.map(r => {
            const draft = _dirtyDias[r.fecha];
            const diamVal = draft ? draft.diamantesApp : r.diamantesAppExpr;
            const usdVal = draft ? draft.dineroUsd : r.dineroUsdExpr;
            const notaVal = draft ? draft.nota : r.nota;

            const isEmptyRow = r.diamantesBailarinas === 0 && r.diamantesApp === null && !draft;
            const diffBadge = r.diferencia === null
                ? `<span style="color:var(--muted);">—</span>`
                : (r.diferencia === 0
                    ? `<span class="cm-badge cm-badge-ok">0</span>`
                    : (r.diferencia < 0
                        ? `<span class="cm-badge cm-badge-err">${fmtInt(r.diferencia)}</span>`
                        : `<span class="cm-badge cm-badge-warn">+${fmtInt(r.diferencia)}</span>`));

            const tasaHtml = r.tasaDia === null
                ? `<span style="color:var(--muted);">—</span>`
                : (r.tasaAnomala
                    ? `<span class="cm-badge cm-badge-err" title="Tasa fuera del rango normal">⚠️ ${r.tasaDia}</span>`
                    : `<span>${r.tasaDia}</span>`);

            const bailCols = bailarinas.map(b => {
                const cell = r.porBailarina[b.name];
                if (!cell || cell.diamantes === 0) return `<td style="color:var(--muted);">—</td>`;
                const title = `TikDance: ${fmtInt(cell.diamantesTikdance)}${cell.ajuste ? ` | Ajuste: ${cell.ajuste > 0 ? '+' : ''}${fmtInt(cell.ajuste)} (${cell.motivoAjuste})` : ''}`;
                return `<td title="${esc(title)}">${cell.usd !== null ? fmtUsd(cell.usd) : `${fmtInt(cell.diamantes)} 💎`}</td>`;
            }).join('');

            const prodCols = prodActivos.map(p => {
                const cell = r.porProductor[p.id];
                if (!cell || cell.diamantes === 0) return `<td style="color:var(--muted);">—</td>`;
                return `<td>${cell.usd !== null ? fmtUsd(cell.usd) : `${fmtInt(cell.diamantes)} 💎`}</td>`;
            }).join('');

            return `
                <tr data-fecha="${esc(r.fecha)}" class="${draft ? 'cm-row-dirty' : ''} ${isEmptyRow ? 'cm-row-empty' : ''}">
                    <td class="center" style="font-weight: 800;">${r.dia}</td>
                    <td style="font-weight: 700;">
                        ${r.diamantesBailarinas > 0 ? fmtInt(r.diamantesBailarinas) : '—'}
                        ${r.ajustesTotal !== 0 ? `<div style="font-size:10px;color:#c7d2fe;">(Aj: ${r.ajustesTotal > 0 ? '+' : ''}${fmtInt(r.ajustesTotal)})</div>` : ''}
                    </td>
                    <td>
                        <input type="text" class="cm-input-manual" data-field="diamantesApp" data-fecha="${esc(r.fecha)}"
                            value="${esc(diamVal)}" placeholder="Ej: 19743+3144"
                            oninput="window.ControlMensualUI.onInputDiario('${esc(r.fecha)}', 'diamantesApp', this)"
                            onkeydown="if(event.key==='Enter'){window.ControlMensualUI.guardarFilaDia('${esc(r.fecha)}')}" />
                    </td>
                    <td class="cm-diff-cell" data-fecha="${esc(r.fecha)}">
                        ${diffBadge}
                        ${r.diamantesSinAsignar > 0 ? `<div style="font-size:9.5px;color:#93c5fd;" title="Regalos recibidos sin bailarina asignada">Sin asig: ${fmtInt(r.diamantesSinAsignar)}</div>` : ''}
                    </td>
                    <td>
                        <input type="text" class="cm-input-manual" data-field="dineroUsd" data-fecha="${esc(r.fecha)}"
                            value="${esc(usdVal)}" placeholder="Ej: 78.97+12.26"
                            oninput="window.ControlMensualUI.onInputDiario('${esc(r.fecha)}', 'dineroUsd', this)"
                            onkeydown="if(event.key==='Enter'){window.ControlMensualUI.guardarFilaDia('${esc(r.fecha)}')}" />
                    </td>
                    <td class="cm-tasa-cell" data-fecha="${esc(r.fecha)}">${tasaHtml}</td>
                    <td class="left">
                        <input type="text" class="cm-input-nota" data-field="nota" data-fecha="${esc(r.fecha)}"
                            value="${esc(notaVal)}" placeholder="Motivo de diferencia..."
                            oninput="window.ControlMensualUI.onInputDiario('${esc(r.fecha)}', 'nota', this)"
                            onkeydown="if(event.key==='Enter'){window.ControlMensualUI.guardarFilaDia('${esc(r.fecha)}')}" />
                    </td>
                    <td class="center">
                        <button class="cm-mini-btn" title="Guardar este día" onclick="window.ControlMensualUI.guardarFilaDia('${esc(r.fecha)}')">💾</button>
                        <button class="cm-mini-btn" title="Investigar regalos del día" onclick="window.ControlMensualUI.verDetalleDia('${esc(r.fecha)}')">🔍</button>
                    </td>
                    ${bailCols}
                    ${prodCols}
                </tr>
            `;
        }).join('');

        const totalBailCols = bailarinas.map(b => `<td>${fmtUsd(td.porBailarinaUsd[b.name] || 0)}</td>`).join('');
        const totalProdCols = prodActivos.map(p => `<td>${fmtUsd(td.porProductorUsd[p.id] || 0)}</td>`).join('');

        body.innerHTML = `
            <div style="font-size: 12px; color: var(--muted); margin-bottom: 10px; display: flex; flex-wrap: wrap; gap: 12px; align-items: center;">
                <span>🟡 <strong style="color:#fde68a;">Columnas ámbar = edición manual</strong> (admite sumas por bloques de stream, ej. <code>19743+3144</code> o <code>78.97+12.26</code>). Presiona <strong>Enter</strong> o <strong>💾 Guardar</strong>.</span>
            </div>
            <div class="cm-table-scroll">
                <table class="cm-table">
                    <thead>
                        <tr>
                            <th class="center">Día</th>
                            <th>TikDance (Bailarinas)</th>
                            <th class="manual-col">Diamantes App (Manual)</th>
                            <th>Diferencia (App − Bail.)</th>
                            <th class="manual-col">Dinero USD (Manual)</th>
                            <th>Diam / 1 USD</th>
                            <th class="manual-col left">Motivo / Nota</th>
                            <th class="center">Acciones</th>
                            ${bailarinas.map(b => `<th style="color:${esc(b.color)};">${esc((b.apodo || b.name).toUpperCase())} (USD)</th>`).join('')}
                            ${prodActivos.map(p => `<th style="color:#94a3b8;">${esc(p.nombre.toUpperCase())} (Prod.)</th>`).join('')}
                        </tr>
                    </thead>
                    <tbody>${rowsHtml}</tbody>
                    <tfoot>
                        <tr>
                            <td class="center">TOTAL</td>
                            <td>${fmtInt(td.diamantesBailarinas)}</td>
                            <td>${fmtInt(td.diamantesApp)}</td>
                            <td>${td.diferencia > 0 ? '+' : ''}${fmtInt(td.diferencia)}</td>
                            <td>${fmtUsd(td.dineroUsd)}</td>
                            <td>${td.tasaPromedioMes ?? '—'}</td>
                            <td class="left" style="font-size:11px;color:var(--muted);">Prom. del mes</td>
                            <td></td>
                            ${totalBailCols}
                            ${totalProdCols}
                        </tr>
                    </tfoot>
                </table>
            </div>
        `;
    }

    function onInputDiario(fecha, field, el) {
        const row = _libro.resumenDiario.find(r => r.fecha === fecha);
        if (!row) return;

        if (!_dirtyDias[fecha]) {
            _dirtyDias[fecha] = {
                fecha,
                diamantesApp: row.diamantesAppExpr || '',
                dineroUsd: row.dineroUsdExpr || '',
                nota: row.nota || ''
            };
        }
        _dirtyDias[fecha][field] = el.value;

        // Marcar fila visualmente
        const tr = el.closest('tr');
        if (tr) tr.classList.add('cm-row-dirty');

        // Previsualizar diferencia y tasa en vivo
        const dEval = evalExprClient(_dirtyDias[fecha].diamantesApp, 0);
        const uEval = evalExprClient(_dirtyDias[fecha].dineroUsd, 2);

        if (field === 'diamantesApp') el.classList.toggle('invalid', dEval.invalid);
        if (field === 'dineroUsd') el.classList.toggle('invalid', uEval.invalid);

        const diffCell = document.querySelector(`.cm-diff-cell[data-fecha="${fecha}"]`);
        if (diffCell && !dEval.invalid) {
            if (dEval.empty) {
                diffCell.innerHTML = `<span style="color:var(--muted);">—</span>`;
            } else {
                const diff = dEval.value - row.diamantesBailarinas;
                const cls = diff === 0 ? 'cm-badge-ok' : (diff < 0 ? 'cm-badge-err' : 'cm-badge-warn');
                diffCell.innerHTML = `<span class="cm-badge ${cls}">${diff > 0 ? '+' : ''}${fmtInt(diff)}</span>`;
            }
        }

        const tasaCell = document.querySelector(`.cm-tasa-cell[data-fecha="${fecha}"]`);
        if (tasaCell && !dEval.invalid && !uEval.invalid) {
            if (!dEval.empty && !uEval.empty && uEval.value > 0) {
                const tasa = Math.round((dEval.value / uEval.value) * 100) / 100;
                const anomala = tasa < _libro.config.alertaTasaMin || tasa > _libro.config.alertaTasaMax;
                tasaCell.innerHTML = anomala
                    ? `<span class="cm-badge cm-badge-err">⚠️ ${tasa}</span>`
                    : `<span>${tasa}</span>`;
            } else {
                tasaCell.innerHTML = `<span style="color:var(--muted);">—</span>`;
            }
        }

        // Actualizar contador en botón global
        const btnSave = document.getElementById('cm-btn-save-all');
        const cnt = Object.keys(_dirtyDias).length;
        if (btnSave) {
            btnSave.textContent = `💾 Guardar Cambios${cnt > 0 ? ` (${cnt})` : ''}`;
            btnSave.className = cnt > 0 ? 'btn btn-primary' : 'btn';
            if (cnt > 0) {
                btnSave.style.background = '';
                btnSave.style.color = '';
                btnSave.style.border = '';
                btnSave.style.boxShadow = '0 0 14px rgba(236,72,153,0.45)';
            }
        }
    }

    async function guardarFilaDia(fecha) {
        const row = _libro.resumenDiario.find(r => r.fecha === fecha);
        const draft = _dirtyDias[fecha] || (row ? {
            fecha,
            diamantesApp: row.diamantesAppExpr || '',
            dineroUsd: row.dineroUsdExpr || '',
            nota: row.nota || ''
        } : null);
        if (!draft) return;
        await persistirDias([draft]);
    }

    async function guardarCambiosDiarios() {
        const dias = Object.values(_dirtyDias);
        if (dias.length === 0) {
            toast('No hay cambios pendientes por guardar', 'info');
            return;
        }
        await persistirDias(dias);
    }

    async function persistirDias(diasArray) {
        if (_isSaving) return;
        _isSaving = true;
        try {
            const res = await fetch(`/api/analytics/control-mensual/dia?user=${encodeURIComponent(_streamer)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ mes: _mesKey, dias: diasArray })
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || 'Error guardando cambios');
            _libro = json.libro;
            diasArray.forEach(d => { delete _dirtyDias[d.fecha]; });
            toast(`✅ ${diasArray.length === 1 ? 'Día guardado' : `${diasArray.length} días guardados`} correctamente`);
            render();
        } catch (err) {
            toast('❌ ' + err.message, 'error');
        } finally {
            _isSaving = false;
        }
    }

    // ── HOJA 2: RESUMEN MENSUAL Y METAS ──────────────────────────────
    function renderHojaMensual(body) {
        const rm = _libro.resumenMensual;
        const cfg = _libro.config;
        const moneda = cfg.monedaLocal || 'COP';
        const me = rm.metaEquipo;

        const bailRows = rm.bailarinas.map(b => `
            <tr>
                <td class="left" style="font-weight: 800; color: ${esc(b.color)};">
                    <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${esc(b.color)};margin-right:6px;"></span>
                    ${esc((b.apodo || b.name).toUpperCase())}
                </td>
                <td class="left" style="color:var(--muted);">Bailarina</td>
                <td>${b.diasActivos}</td>
                <td style="font-weight:700;">${fmtInt(b.totalDiamantes)}</td>
                <td>${b.participacionPct}%</td>
                <td>${fmtInt(b.promedioDiario)}</td>
                <td>${b.avanceMetaPct}%</td>
                <td><span class="cm-badge ${b.esMetaMaxima ? 'cm-badge-ok' : 'cm-badge-info'}">${esc(b.metaAlcanzada)}</span></td>
                <td style="font-weight:700;">${b.bonoPct}%</td>
                <td>${fmtInt(b.diamantesBono)}</td>
                <td>${fmtUsd(b.valorMesUsd)}</td>
                <td style="font-weight:800;color:#6ee7b7;">${fmtUsd(b.valorBonoUsd)}</td>
                <td style="color:#a7f3d0;">${fmtLocal(b.valorBonoLocal, moneda)}</td>
                <td>${b.esMetaMaxima ? '<span class="cm-badge cm-badge-ok">Meta máxima</span>' : fmtInt(b.faltanSiguiente)}</td>
            </tr>
        `).join('');

        const prodRows = rm.productores.map(p => `
            <tr style="${p.activo ? '' : 'opacity:0.45;'}">
                <td class="left" style="font-weight: 800; color: #cbd5e1;">🎛️ ${esc(p.nombre.toUpperCase())}</td>
                <td class="left" style="color:var(--muted);">${p.activo ? 'Productor' : 'Inactivo'}</td>
                <td>${p.diasActivos}</td>
                <td style="font-weight:700;">${fmtInt(p.totalDiamantes)}</td>
                <td>—</td>
                <td>—</td>
                <td>${p.avanceMetaPct}%</td>
                <td><span class="cm-badge ${p.esMetaMaxima ? 'cm-badge-ok' : 'cm-badge-info'}">${esc(p.metaAlcanzada)}</span></td>
                <td style="font-weight:700;">${p.bonoPct}%</td>
                <td>${fmtInt(p.diamantesBono)}</td>
                <td>${fmtUsd(p.valorMesUsd)}</td>
                <td style="font-weight:800;color:#93c5fd;">${fmtUsd(p.valorBonoUsd)}</td>
                <td style="color:#bfdbfe;">${fmtLocal(p.valorBonoLocal, moneda)}</td>
                <td>${!p.activo ? 'Desactivado' : (p.esMetaMaxima ? '<span class="cm-badge cm-badge-ok">Meta máxima</span>' : fmtInt(p.faltanSiguiente))}</td>
            </tr>
        `).join('');

        const pctBar = Math.min(100, Math.max(0, me.avancePct));

        body.innerHTML = `
            <div style="display:flex;flex-direction:column;gap:16px;">
                <div class="cm-table-scroll">
                    <table class="cm-table">
                        <thead>
                            <tr>
                                <th class="left">Nombre</th>
                                <th class="left">Tipo</th>
                                <th>Días</th>
                                <th>Total Diamantes</th>
                                <th>% Part.</th>
                                <th>Prom./Día</th>
                                <th>Avance Meta</th>
                                <th>Tramo</th>
                                <th>Bono %</th>
                                <th>Diam. Bono</th>
                                <th>Valor Mes (USD)</th>
                                <th>Bono (USD)</th>
                                <th>Bono (${esc(moneda)})</th>
                                <th>Faltan Sig. Meta</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${bailRows}
                            ${prodRows}
                        </tbody>
                        <tfoot>
                            <tr>
                                <td class="left" colspan="3">TOTAL BAILARINAS (sin duplicar productores)</td>
                                <td>${fmtInt(rm.totalesBailarinas.totalDiamantes)}</td>
                                <td>100%</td>
                                <td></td><td></td><td></td><td></td>
                                <td>${fmtInt(rm.totalesBailarinas.diamantesBono)}</td>
                                <td>${fmtUsd(rm.totalesBailarinas.valorMesUsd)}</td>
                                <td>${fmtUsd(rm.totalesBailarinas.valorBonoUsd)}</td>
                                <td>${fmtLocal(rm.totalesBailarinas.valorBonoLocal, moneda)}</td>
                                <td></td>
                            </tr>
                            <tr style="background: rgba(16, 185, 129, 0.16);">
                                <td class="left" colspan="9" style="color:#6ee7b7;">💰 TOTAL BONIFICACIONES A PAGAR (Bailarinas + Productores)</td>
                                <td style="color:#6ee7b7;">${fmtInt(rm.totalBonosPagar.diamantesBono)}</td>
                                <td></td>
                                <td style="color:#6ee7b7;font-size:14px;">${fmtUsd(rm.totalBonosPagar.valorBonoUsd)}</td>
                                <td style="color:#6ee7b7;font-size:13px;">${fmtLocal(rm.totalBonosPagar.valorBonoLocal, moneda)}</td>
                                <td style="color:#a7f3d0;">${rm.totalBonosPagar.porcentajeSobreIngreso}% ingreso</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>

                <!-- Meta Grupal + Gráfica Comparativa -->
                <div style="display:grid;grid-template-columns:1fr 1.35fr;gap:16px;align-items:stretch;">
                    <div class="card" style="padding:18px;display:flex;flex-direction:column;gap:12px;">
                        <div class="card-title" style="margin:0;">🎯 <span class="card-title-accent">Meta Mensual del Equipo</span></div>
                        <div style="display:flex;justify-content:space-between;align-items:baseline;">
                            <span style="font-size:24px;font-weight:800;color:#fff;">${fmtInt(me.totalConseguido)} <span style="font-size:13px;color:var(--muted);">/ ${fmtInt(me.metaDiamantes)} 💎</span></span>
                            <span class="cm-badge ${me.cumplida ? 'cm-badge-ok' : 'cm-badge-warn'}" style="font-size:13px;">${me.avancePct}% · ${me.cumplida ? 'CUMPLIDA' : 'PENDIENTE'}</span>
                        </div>
                        <div class="cm-progress-bar"><div class="cm-progress-fill" style="width:${pctBar}%;"></div></div>
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:12px;margin-top:4px;">
                            <div style="background:var(--surface2);padding:10px;border-radius:8px;">
                                <div style="color:var(--muted);font-size:10px;text-transform:uppercase;">Faltan para la meta</div>
                                <div style="font-weight:800;font-size:15px;margin-top:2px;">${fmtInt(me.faltan)} 💎</div>
                            </div>
                            <div style="background:var(--surface2);padding:10px;border-radius:8px;">
                                <div style="color:var(--muted);font-size:10px;text-transform:uppercase;">Ref. TikTok App</div>
                                <div style="font-weight:800;font-size:15px;margin-top:2px;">${fmtInt(me.diamantesAppRef)} 💎</div>
                            </div>
                            <div style="background:var(--surface2);padding:10px;border-radius:8px;">
                                <div style="color:var(--muted);font-size:10px;text-transform:uppercase;">Bono Equipo (${me.bonoPct}%) Ganado</div>
                                <div style="font-weight:800;font-size:15px;color:#6ee7b7;margin-top:2px;">${fmtUsd(me.valorBonoUsd)} (${fmtInt(me.diamantesBonoGanados)} 💎)</div>
                            </div>
                            <div style="background:var(--surface2);padding:10px;border-radius:8px;">
                                <div style="color:var(--muted);font-size:10px;text-transform:uppercase;">Bono al llegar justo a meta</div>
                                <div style="font-weight:800;font-size:15px;color:#c7d2fe;margin-top:2px;">${fmtInt(me.bonoReferenciaMeta)} 💎</div>
                            </div>
                        </div>
                    </div>

                    <div class="card" style="padding:18px;display:flex;flex-direction:column;gap:10px;">
                        <div class="card-title" style="margin:0;">📈 <span class="card-title-accent">Comparativa Diaria: TikDance vs. TikTok App</span></div>
                        <div style="height:220px;position:relative;"><canvas id="cm-chart-comparativo"></canvas></div>
                    </div>
                </div>
            </div>
        `;

        // Renderizar Chart.js
        const canvas = document.getElementById('cm-chart-comparativo');
        if (canvas && window.Chart) {
            const labels = _libro.resumenDiario.map(r => `D${r.dia}`);
            const dataTikdance = _libro.resumenDiario.map(r => r.diamantesBailarinas);
            const dataApp = _libro.resumenDiario.map(r => r.diamantesApp ?? 0);

            _chartComparativo = new Chart(canvas.getContext('2d'), {
                type: 'bar',
                data: {
                    labels,
                    datasets: [
                        {
                            label: 'TikDance (Bailarinas)',
                            data: dataTikdance,
                            backgroundColor: 'rgba(236, 72, 153, 0.72)',
                            borderRadius: 4
                        },
                        {
                            label: 'TikTok App (Manual)',
                            data: dataApp,
                            backgroundColor: 'rgba(245, 158, 11, 0.72)',
                            borderRadius: 4
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { labels: { color: '#cbd5e1', font: { size: 11 } } }
                    },
                    scales: {
                        x: { ticks: { color: '#94a3b8', font: { size: 10 } }, grid: { display: false } },
                        y: { ticks: { color: '#94a3b8', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.05)' } }
                    }
                }
            });
        }
    }

    // ── HOJA 3: INDIVIDUALES (BAILARINA / PRODUCTOR) ─────────────────
    function renderHojaIndividual(body) {
        const bailarinas = _libro.bailarinas || [];
        const productores = _libro.productores || [];
        const moneda = _libro.config.monedaLocal || 'COP';

        const pillsHtml = [
            ...bailarinas.map(b => {
                const active = _selectedPersona && _selectedPersona.tipo === 'bailarina' && _selectedPersona.id === b.name;
                return `<button class="cm-pill ${active ? 'active' : ''}" onclick="window.ControlMensualUI.seleccionarPersona('bailarina','${esc(b.name)}')">
                    <span style="width:8px;height:8px;border-radius:50%;background:${esc(b.color)};display:inline-block;"></span>
                    ${esc((b.apodo || b.name).toUpperCase())}
                </button>`;
            }),
            ...productores.map(p => {
                const active = _selectedPersona && _selectedPersona.tipo === 'productor' && _selectedPersona.id === p.id;
                return `<button class="cm-pill ${active ? 'active' : ''}" onclick="window.ControlMensualUI.seleccionarPersona('productor','${esc(p.id)}')">
                    🎛️ ${esc(p.nombre.toUpperCase())}${p.activo ? '' : ' (Off)'}
                </button>`;
            })
        ].join('');

        let hoja = null;
        let isBailarina = true;
        if (_selectedPersona) {
            if (_selectedPersona.tipo === 'bailarina') {
                hoja = _libro.hojasIndividuales.bailarinas[_selectedPersona.id];
            } else {
                hoja = _libro.hojasIndividuales.productores[_selectedPersona.id];
                isBailarina = false;
            }
        }

        if (!hoja) {
            body.innerHTML = `<div class="cm-pills">${pillsHtml}</div><div class="card" style="padding:24px;color:var(--muted);">Selecciona una bailarina o productor para ver su hoja individual.</div>`;
            return;
        }

        const res = hoja.resumen;
        const rowsHtml = hoja.dias.map(d => {
            const empty = d.diamantesDia === null;
            return `
                <tr class="${empty ? 'cm-row-empty' : ''}">
                    <td class="center" style="font-weight:700;">${d.dia}</td>
                    <td>${d.tasaDia ?? '—'}</td>
                    ${isBailarina ? `<td>${d.diamantesTikdance > 0 ? fmtInt(d.diamantesTikdance) : '—'}</td>` : ''}
                    ${isBailarina ? `
                        <td>
                            ${d.ajuste !== 0 ? `<span class="cm-badge ${d.ajuste > 0 ? 'cm-badge-ok' : 'cm-badge-err'}" title="${esc(d.motivoAjuste)}">${d.ajuste > 0 ? '+' : ''}${fmtInt(d.ajuste)}</span>` : '—'}
                        </td>
                    ` : ''}
                    <td style="font-weight:800;">${d.diamantesDia !== null ? fmtInt(d.diamantesDia) : '—'}</td>
                    <td>${d.acumulado !== null ? fmtInt(d.acumulado) : '—'}</td>
                    <td>${d.avanceMetaPct !== null ? `${d.avanceMetaPct}%` : '—'}</td>
                    <td>${d.metaAlcanzada !== null ? esc(d.metaAlcanzada) : '—'}</td>
                    <td>${d.bonoPct !== null ? `${d.bonoPct}%` : '—'}</td>
                    <td>${d.diamantesBonoAcum !== null ? fmtInt(d.diamantesBonoAcum) : '—'}</td>
                    <td>${d.esMetaMaxima ? '<span class="cm-badge cm-badge-ok">Meta máxima</span>' : (d.faltanSiguiente !== null ? fmtInt(d.faltanSiguiente) : '—')}</td>
                    <td style="font-weight:700;color:#6ee7b7;">${d.usd !== null ? fmtUsd(d.usd) : '—'}</td>
                    ${isBailarina ? `
                        <td class="center">
                            <button class="cm-mini-btn" title="Ajuste manual auditado (+/-)" onclick="window.ControlMensualUI.abrirAjusteQueen('${esc(d.fecha)}','${esc(res.name)}',${d.ajuste || 0},'${esc(d.motivoAjuste || '')}')">±</button>
                        </td>
                    ` : ''}
                </tr>
            `;
        }).join('');

        body.innerHTML = `
            <div class="cm-pills">${pillsHtml}</div>
            <div class="card" style="padding:14px 18px;margin-bottom:14px;display:flex;flex-wrap:wrap;gap:18px;align-items:center;justify-content:space-between;">
                <div>
                    <div style="font-size:16px;font-weight:800;color:#fff;">
                        ${isBailarina ? '💃' : '🎛️'} ${esc((isBailarina ? (res.apodo || res.name) : res.nombre).toUpperCase())} — ${esc(fmtMesLabel(_mesKey))}
                    </div>
                    <div style="font-size:12px;color:var(--muted);">
                        ${res.diasActivos} días activos · Avance: <strong>${res.avanceMetaPct}%</strong> · Tramo: <strong>${esc(res.metaAlcanzada)}</strong> · Bono: <strong>${res.bonoPct}%</strong>
                    </div>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:14px;align-items:center;">
                    <div><div class="cm-kpi-label">Total Diamantes</div><div style="font-size:18px;font-weight:800;">${fmtInt(res.totalDiamantes)} 💎</div></div>
                    <div><div class="cm-kpi-label">Valor Mes (USD)</div><div style="font-size:18px;font-weight:800;color:#fff;">${fmtUsd(res.valorMesUsd)}</div></div>
                    <div><div class="cm-kpi-label">Bono (USD / ${esc(moneda)})</div><div style="font-size:18px;font-weight:800;color:#6ee7b7;">${fmtUsd(res.valorBonoUsd)} <span style="font-size:12px;color:#a7f3d0;">(${fmtLocal(res.valorBonoLocal, moneda)})</span></div></div>
                </div>
            </div>
            <div class="cm-table-scroll">
                <table class="cm-table">
                    <thead>
                        <tr>
                            <th class="center">Día</th>
                            <th>Diam/USD</th>
                            ${isBailarina ? '<th>TikDance</th><th>Ajuste</th>' : ''}
                            <th>Diam. Día</th>
                            <th>Acumulado</th>
                            <th>Avance</th>
                            <th>Tramo</th>
                            <th>Bono %</th>
                            <th>Diam. Bono Acum.</th>
                            <th>Faltan Sig. Meta</th>
                            <th>Valor (USD)</th>
                            ${isBailarina ? '<th class="center">Ajuste</th>' : ''}
                        </tr>
                    </thead>
                    <tbody>${rowsHtml}</tbody>
                    <tfoot>
                        <tr>
                            <td class="center">TOTAL</td>
                            <td></td>
                            ${isBailarina ? `<td>${fmtInt(res.diamantesTikdance)}</td><td>${res.ajustesTotal !== 0 ? (res.ajustesTotal > 0 ? '+' : '') + fmtInt(res.ajustesTotal) : '0'}</td>` : ''}
                            <td>${fmtInt(res.totalDiamantes)}</td>
                            <td></td>
                            <td>${res.avanceMetaPct}%</td>
                            <td>${esc(res.metaAlcanzada)}</td>
                            <td>${res.bonoPct}%</td>
                            <td>${fmtInt(res.diamantesBono)}</td>
                            <td>${res.esMetaMaxima ? 'Meta máxima' : fmtInt(res.faltanSiguiente)}</td>
                            <td>${fmtUsd(res.valorMesUsd)}</td>
                            ${isBailarina ? '<td></td>' : ''}
                        </tr>
                    </tfoot>
                </table>
            </div>
        `;
    }

    // ── HOJA 4: CONFIGURACIÓN POR MES ────────────────────────────────
    function renderHojaConfig(body) {
        const cfg = _libro.config;

        const renderTramosRows = (list, prefix) => (list || []).map((t, idx) => `
            <tr>
                <td><input type="number" class="cm-cfg-tramo-desde" data-prefix="${prefix}" value="${t.desde}" min="0" style="width:110px;height:32px;background:var(--surface2);color:#fff;border:1px solid var(--border);border-radius:6px;padding:4px 8px;" /></td>
                <td><input type="text" class="cm-cfg-tramo-etiqueta" data-prefix="${prefix}" value="${esc(t.etiqueta)}" style="width:100px;height:32px;background:var(--surface2);color:#fff;border:1px solid var(--border);border-radius:6px;padding:4px 8px;" /></td>
                <td><input type="number" step="0.1" class="cm-cfg-tramo-bono" data-prefix="${prefix}" value="${t.bonoPct}" min="0" max="100" style="width:80px;height:32px;background:var(--surface2);color:#fff;border:1px solid var(--border);border-radius:6px;padding:4px 8px;" /></td>
                <td class="center">${idx > 0 ? `<button class="cm-mini-btn" onclick="this.closest('tr').remove()">🗑️</button>` : '<span style="color:var(--muted);font-size:10px;">Base</span>'}</td>
            </tr>
        `).join('');

        const prodRows = (cfg.productores || []).map(p => `
            <tr>
                <td><input type="text" class="cm-cfg-prod-nombre" data-id="${esc(p.id)}" value="${esc(p.nombre)}" style="width:160px;height:32px;background:var(--surface2);color:#fff;border:1px solid var(--border);border-radius:6px;padding:4px 8px;" /></td>
                <td class="center"><input type="checkbox" class="cm-cfg-prod-activo" ${p.activo ? 'checked' : ''} style="width:18px;height:18px;cursor:pointer;" /></td>
                <td class="center"><button class="cm-mini-btn" onclick="this.closest('tr').remove()">🗑️</button></td>
            </tr>
        `).join('');

        body.innerHTML = `
            <div style="display:flex;flex-direction:column;gap:16px;">
                <div class="card" style="padding:18px;">
                    <div class="card-title" style="margin-bottom:12px;">⚙️ <span class="card-title-accent">Parámetros Generales de ${esc(fmtMesLabel(_mesKey))}</span></div>
                    <div style="font-size:12px;color:var(--muted);margin-bottom:14px;">
                        Los cambios se guardan solo para <strong>${esc(_mesKey)}</strong> (y los heredarán los meses nuevos), sin alterar meses anteriores ya cerrados.
                    </div>
                    <div class="cm-config-grid">
                        <div class="cm-field">
                            <label>Moneda Local</label>
                            <input id="cm-cfg-moneda" type="text" value="${esc(cfg.monedaLocal)}" maxlength="10" />
                        </div>
                        <div class="cm-field">
                            <label>Tasa de Cambio (TRM por 1 USD)</label>
                            <input id="cm-cfg-trm" type="number" step="0.01" value="${cfg.tasaCambioLocal}" />
                        </div>
                        <div class="cm-field">
                            <label>Tasa Diamantes Fallback (si no hay USD)</label>
                            <input id="cm-cfg-fallback" type="number" step="0.01" value="${cfg.tasaDiamantesFallback}" />
                        </div>
                        <div class="cm-field">
                            <label>Meta Grupal Mensual (Diamantes)</label>
                            <input id="cm-cfg-meta-grupal" type="number" value="${cfg.metaGrupal}" />
                        </div>
                        <div class="cm-field">
                            <label>Bonificación Grupal (%)</label>
                            <input id="cm-cfg-bono-grupal" type="number" step="0.1" value="${cfg.bonoGrupalPct}" />
                        </div>
                        <div class="cm-field">
                            <label>Base para Meta Grupal</label>
                            <select id="cm-cfg-base-equipo">
                                <option value="bailarinas" ${cfg.baseBonoEquipo === 'bailarinas' ? 'selected' : ''}>Total Bailarinas (TikDance)</option>
                                <option value="app" ${cfg.baseBonoEquipo === 'app' ? 'selected' : ''}>Diamantes según TikTok App</option>
                            </select>
                        </div>
                        <div class="cm-field">
                            <label>Cálculo de Bono en USD</label>
                            <select id="cm-cfg-metodo-bono">
                                <option value="suma_diaria" ${cfg.metodoBonoUsd === 'suma_diaria' ? 'selected' : ''}>Suma USD diarios × % (igual al Excel)</option>
                                <option value="promedio_mensual" ${cfg.metodoBonoUsd === 'promedio_mensual' ? 'selected' : ''}>Diamantes bono ÷ Tasa prom. mes</option>
                            </select>
                        </div>
                        <div class="cm-field">
                            <label>Alerta Tasa Mín / Máx (Diam/USD)</label>
                            <div style="display:flex;gap:8px;">
                                <input id="cm-cfg-alerta-min" type="number" value="${cfg.alertaTasaMin}" style="width:50%;" />
                                <input id="cm-cfg-alerta-max" type="number" value="${cfg.alertaTasaMax}" style="width:50%;" />
                            </div>
                        </div>
                    </div>
                </div>

                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(310px,1fr));gap:16px;">
                    <div class="card" style="padding:18px;">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                            <div class="card-title" style="margin:0;">💃 <span class="card-title-accent">Metas Bailarinas</span></div>
                            <button class="cm-mini-btn" onclick="window.ControlMensualUI.agregarFilaTramo('bailarinas')">+ Tramo</button>
                        </div>
                        <table class="cm-table">
                            <thead><tr><th class="left">Desde (💎)</th><th class="left">Etiqueta</th><th class="left">Bono %</th><th class="center"></th></tr></thead>
                            <tbody id="cm-tbody-tramos-bailarinas">${renderTramosRows(cfg.tramosBailarinas, 'bailarinas')}</tbody>
                        </table>
                    </div>

                    <div class="card" style="padding:18px;">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                            <div class="card-title" style="margin:0;">🎛️ <span class="card-title-accent">Metas Productores</span></div>
                            <button class="cm-mini-btn" onclick="window.ControlMensualUI.agregarFilaTramo('productores')">+ Tramo</button>
                        </div>
                        <table class="cm-table">
                            <thead><tr><th class="left">Desde (💎)</th><th class="left">Etiqueta</th><th class="left">Bono %</th><th class="center"></th></tr></thead>
                            <tbody id="cm-tbody-tramos-productores">${renderTramosRows(cfg.tramosProductores, 'productores')}</tbody>
                        </table>
                    </div>

                    <div class="card" style="padding:18px;">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                            <div class="card-title" style="margin:0;">👥 <span class="card-title-accent">Productores del Mes</span></div>
                            <button class="cm-mini-btn" onclick="window.ControlMensualUI.agregarFilaProductor()">+ Productor</button>
                        </div>
                        <table class="cm-table">
                            <thead><tr><th class="left">Nombre</th><th class="center">Activo</th><th class="center"></th></tr></thead>
                            <tbody id="cm-tbody-productores">${prodRows}</tbody>
                        </table>
                    </div>
                </div>

                <div style="display:flex;justify-content:flex-end;">
                    <button class="btn btn-primary" onclick="window.ControlMensualUI.guardarConfig()" style="padding:10px 22px;font-weight:800;border-radius:8px;">
                        💾 Guardar Configuración de ${esc(fmtMesLabel(_mesKey))}
                    </button>
                </div>
            </div>
        `;
    }

    function agregarFilaTramo(prefix) {
        const tbody = document.getElementById(`cm-tbody-tramos-${prefix}`);
        if (!tbody) return;
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><input type="number" class="cm-cfg-tramo-desde" data-prefix="${prefix}" value="0" min="0" style="width:110px;height:32px;background:var(--surface2);color:#fff;border:1px solid var(--border);border-radius:6px;padding:4px 8px;" /></td>
            <td><input type="text" class="cm-cfg-tramo-etiqueta" data-prefix="${prefix}" value="Nuevo" style="width:100px;height:32px;background:var(--surface2);color:#fff;border:1px solid var(--border);border-radius:6px;padding:4px 8px;" /></td>
            <td><input type="number" step="0.1" class="cm-cfg-tramo-bono" data-prefix="${prefix}" value="0" min="0" max="100" style="width:80px;height:32px;background:var(--surface2);color:#fff;border:1px solid var(--border);border-radius:6px;padding:4px 8px;" /></td>
            <td class="center"><button class="cm-mini-btn" onclick="this.closest('tr').remove()">🗑️</button></td>
        `;
        tbody.appendChild(tr);
    }

    function agregarFilaProductor() {
        const tbody = document.getElementById('cm-tbody-productores');
        if (!tbody) return;
        const tr = document.createElement('tr');
        const newId = 'prod_' + Date.now();
        tr.innerHTML = `
            <td><input type="text" class="cm-cfg-prod-nombre" data-id="${newId}" value="" placeholder="Nombre" style="width:160px;height:32px;background:var(--surface2);color:#fff;border:1px solid var(--border);border-radius:6px;padding:4px 8px;" /></td>
            <td class="center"><input type="checkbox" class="cm-cfg-prod-activo" checked style="width:18px;height:18px;cursor:pointer;" /></td>
            <td class="center"><button class="cm-mini-btn" onclick="this.closest('tr').remove()">🗑️</button></td>
        `;
        tbody.appendChild(tr);
    }

    async function guardarConfig() {
        const leerTramos = (prefix) => {
            const tbody = document.getElementById(`cm-tbody-tramos-${prefix}`);
            if (!tbody) return [];
            return Array.from(tbody.querySelectorAll('tr')).map(tr => ({
                desde: Number(tr.querySelector('.cm-cfg-tramo-desde')?.value || 0),
                etiqueta: String(tr.querySelector('.cm-cfg-tramo-etiqueta')?.value || '0%').trim(),
                bonoPct: Number(tr.querySelector('.cm-cfg-tramo-bono')?.value || 0)
            }));
        };

        const prodTbody = document.getElementById('cm-tbody-productores');
        const productores = prodTbody ? Array.from(prodTbody.querySelectorAll('tr')).map((tr, i) => {
            const inp = tr.querySelector('.cm-cfg-prod-nombre');
            return {
                id: inp?.dataset?.id || `prod_${i + 1}`,
                nombre: String(inp?.value || '').trim(),
                activo: !!tr.querySelector('.cm-cfg-prod-activo')?.checked
            };
        }).filter(p => p.nombre) : [];

        const config = {
            monedaLocal: document.getElementById('cm-cfg-moneda')?.value || 'COP',
            tasaCambioLocal: Number(document.getElementById('cm-cfg-trm')?.value || 3353),
            tasaDiamantesFallback: Number(document.getElementById('cm-cfg-fallback')?.value || 250),
            metaGrupal: Number(document.getElementById('cm-cfg-meta-grupal')?.value || 1000000),
            bonoGrupalPct: Number(document.getElementById('cm-cfg-bono-grupal')?.value || 5),
            baseBonoEquipo: document.getElementById('cm-cfg-base-equipo')?.value || 'bailarinas',
            metodoBonoUsd: document.getElementById('cm-cfg-metodo-bono')?.value || 'suma_diaria',
            alertaTasaMin: Number(document.getElementById('cm-cfg-alerta-min')?.value || 245),
            alertaTasaMax: Number(document.getElementById('cm-cfg-alerta-max')?.value || 255),
            tramosBailarinas: leerTramos('bailarinas'),
            tramosProductores: leerTramos('productores'),
            productores
        };

        try {
            const res = await fetch(`/api/analytics/control-mensual/config?user=${encodeURIComponent(_streamer)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ mes: _mesKey, config })
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || 'Error guardando configuración');
            _libro = json.libro;
            toast(`✅ Configuración guardada para ${fmtMesLabel(_mesKey)}`);
            render();
        } catch (err) {
            toast('❌ ' + err.message, 'error');
        }
    }

    // ── MODALES: DETALLE DEL DÍA Y AJUSTE AUDITADO ───────────────────
    async function verDetalleDia(fecha) {
        if (!window.Swal) return;
        Swal.fire({
            title: `🔍 Diagnóstico del ${fecha}`,
            html: '<div style="padding:20px;color:#94a3b8;">Cargando desglose de regalos...</div>',
            background: '#101422',
            color: '#f1f5f9',
            width: 720,
            showConfirmButton: false
        });

        try {
            const res = await fetch(`/api/analytics/control-mensual/detalle-dia?fecha=${encodeURIComponent(fecha)}&user=${encodeURIComponent(_streamer)}`);
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Error obteniendo detalle');

            const rowLibro = (_libro && _libro.resumenDiario || []).find(r => r.fecha === fecha);
            const totalTik = (data.porQueen || []).reduce((s, q) => s + q.total_diamantes, 0);
            const appDiam = rowLibro ? rowLibro.diamantesApp : null;
            const diff = appDiam !== null && rowLibro ? (appDiam - rowLibro.diamantesBailarinas) : null;

            const queensHtml = (data.porQueen || []).length > 0
                ? data.porQueen.map(q => `
                    <div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid rgba(255,255,255,0.06);">
                        <span style="font-weight:700;color:${esc(q.color)};">${esc((q.apodo || q.queen_name).toUpperCase())}</span>
                        <span>${fmtInt(q.total_diamantes)} 💎 <span style="color:#94a3b8;font-size:11px;">(${q.cantidad_regalos} reg.)</span></span>
                    </div>
                `).join('')
                : '<div style="color:#94a3b8;font-size:12px;">Sin regalos registrados en TikDance este día.</div>';

            const horasHtml = (data.porHora || []).length > 0
                ? data.porHora.map(h => `<span style="background:#1f273f;padding:3px 8px;border-radius:6px;font-size:11px;">${esc(h.hora)}: <strong>${fmtInt(h.total_diamantes)}</strong></span>`).join(' ')
                : '<span style="color:#94a3b8;font-size:12px;">Sin actividad horaria.</span>';

            const topHtml = (data.topRegalos || []).slice(0, 10).map(g => `
                <tr style="border-bottom:1px solid rgba(255,255,255,0.05);">
                    <td style="padding:4px 6px;color:#94a3b8;">${esc(g.hora)}</td>
                    <td style="padding:4px 6px;">${esc(g.viewer_name)}</td>
                    <td style="padding:4px 6px;font-weight:700;">${esc(g.queen_name)}</td>
                    <td style="padding:4px 6px;">${esc(g.gift_name)}</td>
                    <td style="padding:4px 6px;text-align:right;font-weight:700;color:#6ee7b7;">${fmtInt(g.diamonds)}</td>
                </tr>
            `).join('');

            Swal.fire({
                title: `🔍 Diagnóstico del ${fecha}`,
                background: '#101422',
                color: '#f1f5f9',
                width: 740,
                confirmButtonText: 'Cerrar',
                html: `
                    <div style="text-align:left;font-size:12.5px;display:flex;flex-direction:column;gap:14px;">
                        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;">
                            <div style="background:#161c2f;padding:10px;border-radius:8px;">
                                <div style="font-size:10px;color:#94a3b8;">TIKDANCE</div>
                                <div style="font-size:16px;font-weight:800;">${fmtInt(totalTik)} 💎</div>
                            </div>
                            <div style="background:#161c2f;padding:10px;border-radius:8px;">
                                <div style="font-size:10px;color:#fde68a;">TIKTOK APP</div>
                                <div style="font-size:16px;font-weight:800;">${appDiam !== null ? fmtInt(appDiam) + ' 💎' : 'Sin cargar'}</div>
                            </div>
                            <div style="background:#161c2f;padding:10px;border-radius:8px;">
                                <div style="font-size:10px;color:#94a3b8;">DIFERENCIA</div>
                                <div style="font-size:16px;font-weight:800;color:${diff === 0 ? '#6ee7b7' : (diff < 0 ? '#fca5a5' : '#fcd34d')};">${diff !== null ? (diff > 0 ? '+' : '') + fmtInt(diff) + ' 💎' : '—'}</div>
                            </div>
                            <div style="background:#161c2f;padding:10px;border-radius:8px;">
                                <div style="font-size:10px;color:#93c5fd;">SIN ASIGNAR (LIVE)</div>
                                <div style="font-size:16px;font-weight:800;color:#93c5fd;">${fmtInt(data.sinAsignar.diamantes)} 💎</div>
                            </div>
                        </div>

                        <div>
                            <div style="font-size:11px;font-weight:800;color:#cbd5e1;margin-bottom:6px;">DESGLOSE POR BAILARINA (HISTORIAL TIKDANCE)</div>
                            <div style="background:#161c2f;padding:10px 12px;border-radius:8px;">${queensHtml}</div>
                        </div>

                        <div>
                            <div style="font-size:11px;font-weight:800;color:#cbd5e1;margin-bottom:6px;">ACTIVIDAD POR HORA</div>
                            <div style="display:flex;flex-wrap:wrap;gap:6px;">${horasHtml}</div>
                        </div>

                        ${topHtml ? `
                            <div>
                                <div style="font-size:11px;font-weight:800;color:#cbd5e1;margin-bottom:6px;">MAYORES REGALOS DEL DÍA</div>
                                <div style="max-height:170px;overflow-y:auto;background:#161c2f;border-radius:8px;padding:6px;">
                                    <table style="width:100%;border-collapse:collapse;font-size:11.5px;">${topHtml}</table>
                                </div>
                            </div>
                        ` : ''}
                    </div>
                `
            });
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Error', text: err.message, background: '#101422', color: '#fff' });
        }
    }

    async function abrirAjusteQueen(fecha, queenName, ajusteActual, motivoActual) {
        if (!window.Swal) return;
        const { value: formValues } = await Swal.fire({
            title: `± Ajuste Auditado — ${queenName}`,
            background: '#101422',
            color: '#f1f5f9',
            showCancelButton: true,
            confirmButtonText: '💾 Guardar Ajuste',
            cancelButtonText: 'Cancelar',
            html: `
                <div style="text-align:left;display:flex;flex-direction:column;gap:10px;font-size:13px;">
                    <div style="color:#94a3b8;font-size:12px;">
                        Fecha: <strong>${esc(fecha)}</strong><br/>
                        El valor capturado por TikDance se conserva intacto; este ajuste (+/-) se suma aparte con su motivo. Pon <code>0</code> para quitarlo.
                    </div>
                    <label style="font-size:11px;font-weight:700;color:#cbd5e1;">Ajuste en diamantes (ej: -230 o +1500)</label>
                    <input id="swal-cm-ajuste" type="text" value="${ajusteActual || ''}" placeholder="-230"
                        style="width:100%;padding:8px 10px;border-radius:8px;background:#161c2f;color:#fff;border:1px solid rgba(255,255,255,0.15);" />
                    <label style="font-size:11px;font-weight:700;color:#cbd5e1;">Motivo del ajuste</label>
                    <input id="swal-cm-motivo" type="text" value="${esc(motivoActual || '')}" placeholder="Ej: Ajuste cuadre con TikTok App / caída stream"
                        style="width:100%;padding:8px 10px;border-radius:8px;background:#161c2f;color:#fff;border:1px solid rgba(255,255,255,0.15);" />
                </div>
            `,
            preConfirm: () => ({
                ajuste: document.getElementById('swal-cm-ajuste')?.value ?? '0',
                motivo: document.getElementById('swal-cm-motivo')?.value ?? ''
            })
        });

        if (!formValues) return;

        try {
            const res = await fetch(`/api/analytics/control-mensual/ajuste-queen?user=${encodeURIComponent(_streamer)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ fecha, queenName, ajuste: formValues.ajuste, motivo: formValues.motivo })
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || 'Error guardando ajuste');
            _libro = json.libro;
            toast(`✅ Ajuste guardado para ${queenName} (${fecha})`);
            render();
        } catch (err) {
            toast('❌ ' + err.message, 'error');
        }
    }

    function cambiarMes(nuevoMes) {
        if (!nuevoMes || !/^\d{4}-\d{2}$/.test(nuevoMes)) return;
        cargar(_streamer, nuevoMes);
    }

    function cambiarHoja(tab) {
        _sheetTab = tab;
        render();
    }

    function seleccionarPersona(tipo, id) {
        _selectedPersona = { tipo, id };
        renderActiveSheet();
    }

    function exportarCsv() {
        if (!_streamer || !_mesKey) return;
        const url = `/api/analytics/control-mensual/export-csv?mes=${encodeURIComponent(_mesKey)}&user=${encodeURIComponent(_streamer)}`;
        window.open(url, '_blank');
    }

    function reset() {
        _libro = null;
        _dirtyDias = {};
        const container = getContainer();
        if (container) container.innerHTML = '';
    }

    window.ControlMensualUI = {
        cargar,
        cambiarMes,
        cambiarHoja,
        seleccionarPersona,
        onInputDiario,
        guardarFilaDia,
        guardarCambiosDiarios,
        agregarFilaTramo,
        agregarFilaProductor,
        guardarConfig,
        verDetalleDia,
        abrirAjusteQueen,
        exportarCsv,
        reset
    };
})();
