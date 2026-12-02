/* ═══════════════════════════════════════════════════════════════════
   🎄 TikDance — Motor Compartido de Tema Navideño (christmas-theme.js)
   - Activo por defecto en todos los overlays soportados
   - Atajo de teclado 'N' para alternar Navidad / Clásico en vivo
   - Parámetro URL '?theme=clasico' o '?navidad=0' para forzar Clásico
   - Sincroniza estado entre overlay contenedor e iframes vía postMessage
   ═══════════════════════════════════════════════════════════════════ */
(function (global) {
    'use strict';

    const STORAGE_KEY = 'tikdance_xmas_theme';

    function getInitialEnabled() {
        try {
            const params = new URLSearchParams(window.location.search);
            const t = (params.get('theme') || '').toLowerCase();
            const nav = params.get('navidad');
            if (t === 'clasico' || t === 'classic' || t === 'default' || t === 'off' || nav === '0' || nav === 'false') {
                return false;
            }
            if (t === 'navidad' || t === 'christmas' || t === 'xmas' || nav === '1' || nav === 'true') {
                return true;
            }
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved === 'clasico') return false;
            if (saved === 'navidad') return true;
        } catch (e) { }
        return true; // Activo por defecto
    }

    let isXmasEnabled = getInitialEnabled();
    let toastTimer = null;

    function injectSharedSvgDefs() {
        if (document.getElementById('xmas-shared-svg-defs')) return;
        const svgNS = 'http://www.w3.org/2000/svg';
        const wrap = document.createElement('div');
        wrap.id = 'xmas-shared-svg-defs';
        wrap.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;';
        wrap.innerHTML = `
            <svg width="0" height="0" xmlns="${svgNS}">
                <defs>
                    <linearGradient id="xmasHatRed" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stop-color="#ef233c"/>
                        <stop offset="55%" stop-color="#c1121f"/>
                        <stop offset="100%" stop-color="#64050c"/>
                    </linearGradient>
                    <radialGradient id="xmasFurWhite" cx="40%" cy="35%" r="65%">
                        <stop offset="0%" stop-color="#ffffff"/>
                        <stop offset="70%" stop-color="#e2e8f0"/>
                        <stop offset="100%" stop-color="#94a3b8"/>
                    </radialGradient>
                    <radialGradient id="xmasBaubleRed" cx="35%" cy="30%" r="70%">
                        <stop offset="0%" stop-color="#ff8585"/>
                        <stop offset="45%" stop-color="#dc2626"/>
                        <stop offset="100%" stop-color="#7f1d1d"/>
                    </radialGradient>
                    <radialGradient id="xmasBaubleGold" cx="35%" cy="30%" r="70%">
                        <stop offset="0%" stop-color="#fff8c5"/>
                        <stop offset="48%" stop-color="#f59e0b"/>
                        <stop offset="100%" stop-color="#92400e"/>
                    </radialGradient>
                    <g id="xmas-holly-cluster">
                        <path d="M11 11 C7 4, 2 5, 1 2 C4 8, 2 11, 6 13 C3 15, 6 19, 2 21 C8 19, 11 16, 11 11 Z" fill="#1b7a3d" stroke="#0a3d1c" stroke-width="0.8"/>
                        <path d="M11 11 C18 7, 17 2, 20 1 C14 4, 11 2, 9 6 C7 3, 3 6, 1 2 C3 8, 6 11, 11 11 Z" fill="#259c4f" stroke="#0a3d1c" stroke-width="0.8"/>
                        <circle cx="11" cy="11" r="2.8" fill="#d62828" stroke="#580409" stroke-width="0.5"/>
                        <circle cx="8" cy="13.2" r="2.5" fill="#e63946" stroke="#580409" stroke-width="0.5"/>
                        <circle cx="13.2" cy="8.5" r="2.4" fill="#c1121f" stroke="#580409" stroke-width="0.5"/>
                        <circle cx="10.2" cy="10.2" r="0.8" fill="#ffb3c1"/>
                    </g>
                    <g id="xmas-candy-cane">
                        <path d="M9,33 L18,14 C21,8 19,3.5 14,3.5 C9.5,3.5 6.5,6.8 5.5,11" fill="none" stroke="#ffffff" stroke-width="5.2" stroke-linecap="round"/>
                        <path d="M9,33 L18,14 C21,8 19,3.5 14,3.5 C9.5,3.5 6.5,6.8 5.5,11" fill="none" stroke="#dc2626" stroke-width="5.2" stroke-linecap="round" stroke-dasharray="3.8 4.4"/>
                        <path d="M9,33 L18,14 C21,8 19,3.5 14,3.5 C9.5,3.5 6.5,6.8 5.5,11" fill="none" stroke="#ffd700" stroke-width="1.1" stroke-linecap="round" stroke-dasharray="1.4 6.8" opacity="0.9"/>
                    </g>
                    <g id="xmas-gold-snowflake" stroke="#ffd700" stroke-linecap="round" fill="none">
                        <line x1="12" y1="2" x2="12" y2="22" stroke-width="1.5"/>
                        <line x1="2" y1="12" x2="22" y2="12" stroke-width="1.5"/>
                        <line x1="4.8" y1="4.8" x2="19.2" y2="19.2" stroke-width="1.3"/>
                        <line x1="19.2" y1="4.8" x2="4.8" y2="19.2" stroke-width="1.3"/>
                        <polyline points="9,4.2 12,7.2 15,4.2" stroke-width="1.2"/>
                        <polyline points="9,19.8 12,16.8 15,19.8" stroke-width="1.2"/>
                        <polyline points="4.2,9 7.2,12 4.2,15" stroke-width="1.2"/>
                        <polyline points="19.8,9 16.8,12 19.8,15" stroke-width="1.2"/>
                        <circle cx="12" cy="12" r="2" fill="#fff3b0" stroke="none"/>
                    </g>
                </defs>
            </svg>
        `;
        document.body.prepend(wrap);
    }

    function createHatSvg(cls) {
        const div = document.createElement('div');
        div.innerHTML = `
            <svg class="xmas-deco ${cls}" viewBox="0 0 120 75">
                <path d="M25,52 C12,42 5,45 3,36 C10,36 16,32 20,38 C18,30 24,25 30,27 C28,36 28,44 25,52 Z" fill="#1b7a3d" stroke="#082e13" stroke-width="1.2"/>
                <circle cx="24" cy="48" r="4.5" fill="#d62828"/>
                <circle cx="19" cy="52" r="4" fill="#e63946"/>
                <path d="M24,52 C28,22 52,6 78,10 C98,13 108,30 110,48 C96,38 82,36 68,46 Z" fill="url(#xmasHatRed)"/>
                <circle cx="107" cy="49" r="11" fill="url(#xmasFurWhite)"/>
                <path d="M18,52 C18,43 34,40 58,41 C80,42 94,46 95,55 C95,63 78,65 56,64 C32,63 18,60 18,52 Z" fill="url(#xmasFurWhite)"/>
            </svg>
        `;
        return div.firstElementChild;
    }

    function createSnowCaps(leftCls, rightCls) {
        const lCls = leftCls || 'xmas-snow-cap-left';
        const rCls = rightCls || 'xmas-snow-cap-right';
        const frag = document.createDocumentFragment();
        const left = document.createElement('div');
        left.innerHTML = `
            <svg class="xmas-deco ${lCls}" viewBox="0 0 110 30" preserveAspectRatio="none">
                <path d="M2,26 C2,10 18,4 38,5 C58,6 75,2 95,6 C103,8 108,14 104,20 C98,25 78,18 60,21 C40,24 22,19 12,26 C6,29 2,28 2,26 Z" fill="#f1f5f9"/>
                <path d="M5,23 C8,11 22,6 40,7 C58,8 75,5 92,8 C99,10 102,14 98,17 C90,21 75,15 58,18 C38,21 20,17 10,24 Z" fill="#ffffff"/>
            </svg>
        `;
        const right = document.createElement('div');
        right.innerHTML = `
            <svg class="xmas-deco ${rCls}" viewBox="0 0 110 30" preserveAspectRatio="none">
                <path d="M108,26 C108,10 92,4 72,5 C52,6 35,2 15,6 C7,8 2,14 6,20 C12,25 32,18 50,21 C70,24 88,19 98,26 C104,29 108,28 108,26 Z" fill="#f1f5f9"/>
                <path d="M105,23 C102,11 88,6 70,7 C52,8 35,5 18,8 C11,10 8,14 12,17 C20,21 35,15 52,18 C72,21 90,17 100,24 Z" fill="#ffffff"/>
            </svg>
        `;
        frag.appendChild(left.firstElementChild);
        frag.appendChild(right.firstElementChild);
        return frag;
    }

    function createLightsGarland() {
        const div = document.createElement('div');
        div.innerHTML = `
            <svg class="xmas-deco xmas-lights-garland" viewBox="0 0 280 22" preserveAspectRatio="none">
                <path d="M0,4 Q35,16 70,6 Q105,14 140,6 Q175,14 210,6 Q245,16 280,4" fill="none" stroke="rgba(10,30,18,0.5)" stroke-width="1.3"/>
                <circle class="xmas-bulb" cx="20" cy="9" r="2.8" fill="#ff2a2a" style="color:#ff2a2a"/>
                <circle class="xmas-bulb d2" cx="62" cy="8" r="2.6" fill="#00f5d4" style="color:#00f5d4"/>
                <circle class="xmas-bulb d3" cx="108" cy="10" r="2.8" fill="#fee440" style="color:#fee440"/>
                <circle class="xmas-bulb" cx="172" cy="10" r="2.8" fill="#fee440" style="color:#fee440"/>
                <circle class="xmas-bulb d2" cx="218" cy="8" r="2.6" fill="#ff2a2a" style="color:#ff2a2a"/>
                <circle class="xmas-bulb d3" cx="260" cy="9" r="2.8" fill="#00e676" style="color:#00e676"/>
            </svg>
        `;
        return div.firstElementChild;
    }

    function decoratePillWithHatAndHolly(pillEl) {
        if (!pillEl || pillEl.dataset.xmasPillDecorated === '1') return;
        pillEl.dataset.xmasPillDecorated = '1';
        pillEl.appendChild(createHatSvg('xmas-hat-pill'));
        const l = document.createElement('div');
        l.innerHTML = `<svg class="xmas-deco xmas-holly-pill-l" viewBox="0 0 24 24"><use href="#xmas-holly-cluster"/></svg>`;
        const r = document.createElement('div');
        r.innerHTML = `<svg class="xmas-deco xmas-holly-pill-r" viewBox="0 0 24 24"><use href="#xmas-holly-cluster"/></svg>`;
        pillEl.appendChild(l.firstElementChild);
        pillEl.appendChild(r.firstElementChild);
    }

    function createPineClusterSvg(baubleType, delayCls) {
        const fillUrl = baubleType === 'gold' ? 'url(#xmasBaubleGold)' : 'url(#xmasBaubleRed)';
        const glowCol = baubleType === 'gold' ? '#ffe066' : '#ff4d4d';
        return `
            <svg class="xmas-pine-cluster" viewBox="0 0 32 48">
                <!-- Ramas de pino oscuras (fondo) -->
                <path d="M16,2 L5,11 L13,12 L3,21 L12,23 L4,33 L13,34 L6,44 L16,40 L26,44 L19,34 L28,33 L20,23 L29,21 L19,12 L27,11 Z" fill="#0b3d1d" stroke="#062511" stroke-width="0.7" stroke-linejoin="round"/>
                <!-- Ramas de pino verdes intermedias -->
                <path d="M16,5 L8,13 L14,14 L6,23 L13,25 L7,34 L15,35 L16,42 L17,35 L25,34 L19,25 L26,23 L18,14 L24,13 Z" fill="#15803d"/>
                <!-- Agujas de pino luminosas (relieve) -->
                <path d="M16,8 L11,15 L15,16 L10,24 L15,26 L11,34 L16,33 L21,34 L17,26 L22,24 L17,16 L21,15 Z" fill="#22c55e" opacity="0.75"/>
                <!-- Esfera navideña 3D -->
                <rect x="13.8" y="16.5" width="4.4" height="2.4" rx="0.8" fill="#e5b842" stroke="#78350f" stroke-width="0.4"/>
                <circle cx="16" cy="24.5" r="6.2" fill="${fillUrl}" stroke="rgba(255,255,255,0.35)" stroke-width="0.6"/>
                <ellipse cx="13.8" cy="22.3" rx="1.8" ry="1.2" fill="#ffffff" opacity="0.75" transform="rotate(-25 13.8 22.3)"/>
                <!-- Bayas rojas y destello cálido -->
                <circle cx="10.5" cy="12" r="1.7" fill="#ef233c"/>
                <circle cx="21.5" cy="36.5" r="1.6" fill="#ef233c"/>
                <circle class="xmas-pine-sparkle ${delayCls}" cx="22.5" cy="11.5" r="2.2" fill="#fff3b0" style="filter:drop-shadow(0 0 4px ${glowCol})"/>
                <circle class="xmas-pine-sparkle ${delayCls}" cx="9.5" cy="36" r="1.9" fill="#ffe066" style="filter:drop-shadow(0 0 4px #ffd700)"/>
            </svg>
        `;
    }

    function createSideRails(sides) {
        const list = sides || ['left', 'right'];
        const frag = document.createDocumentFragment();
        list.forEach((side) => {
            const rail = document.createElement('div');
            rail.className = `xmas-deco xmas-side-rail ${side}`;
            const isLeft = side === 'left';
            const baubles = isLeft ? ['red', 'gold', 'red', 'gold'] : ['gold', 'red', 'gold', 'red'];
            const delays = ['', 'd2', 'd3', 'd2'];
            rail.innerHTML = `
                <svg class="xmas-pine-stem" viewBox="0 0 16 240" preserveAspectRatio="none">
                    <path d="M8,0 C11,30 5,60 8,90 C11,120 5,150 8,180 C11,210 7,225 8,240" fill="none" stroke="#0d4a23" stroke-width="5.5" stroke-linecap="round"/>
                    <path d="M8,0 C11,30 5,60 8,90 C11,120 5,150 8,180 C11,210 7,225 8,240" fill="none" stroke="#16a34a" stroke-width="2" stroke-dasharray="6 5" stroke-linecap="round" opacity="0.85"/>
                </svg>
                ${baubles.map((b, i) => createPineClusterSvg(b, delays[i])).join('')}
            `;
            frag.appendChild(rail);
        });
        return frag;
    }

    function createSnowfallLayer(count, fallHeightPx, isFixed) {
        const layer = document.createElement('div');
        layer.className = 'xmas-deco xmas-snowfall-layer' + (isFixed ? ' xmas-snowfall-fixed' : '');
        const symbols = ['❄', '❅', '❆'];
        for (let i = 0; i < count; i++) {
            const flake = document.createElement('div');
            const isStar = i % 3 === 0;
            flake.className = 'xmas-flake ' + (isStar ? 'star' : 'dot');
            const left = (Math.random() * 96 + 2).toFixed(1);
            const duration = (Math.random() * 4.5 + 4.8).toFixed(2);
            const delay = (Math.random() * -9).toFixed(2);
            const sway = (Math.random() * 26 - 13).toFixed(1) + 'px';
            const opacity = (Math.random() * 0.35 + 0.30).toFixed(2);

            flake.style.left = left + '%';
            flake.style.animationDuration = duration + 's';
            flake.style.animationDelay = delay + 's';
            flake.style.setProperty('--xmas-flake-sway', sway);
            flake.style.setProperty('--xmas-flake-opacity', opacity);
            flake.style.setProperty('--xmas-fall-h', fallHeightPx + 'px');

            if (isStar) {
                flake.textContent = symbols[i % symbols.length];
                flake.style.fontSize = Math.floor(Math.random() * 5 + 8) + 'px';
            } else {
                const size = (Math.random() * 2.8 + 2).toFixed(1);
                flake.style.width = size + 'px';
                flake.style.height = size + 'px';
            }
            layer.appendChild(flake);
        }
        return layer;
    }

    function decorateCardContainer(el, opts) {
        if (!el || el.dataset.xmasDecorated === '1') return;
        el.dataset.xmasDecorated = '1';
        const options = Object.assign({ hat: 'roof', snowCaps: true, lights: true, snow: 16, fallH: 420, sideRails: null }, opts || {});

        if (options.snowCaps) el.appendChild(createSnowCaps());
        if (options.lights) el.appendChild(createLightsGarland());
        if (options.hat === 'roof') el.appendChild(createHatSvg('xmas-hat-roof'));
        else if (options.hat === 'corner') el.appendChild(createHatSvg('xmas-hat-corner'));
        if (options.sideRails) el.appendChild(createSideRails(options.sideRails));
        if (options.snow > 0) el.appendChild(createSnowfallLayer(options.snow, options.fallH, false));
    }

    function decorateOverlay() {
        injectSharedSvgDefs();
        const type = (document.body.dataset.xmasType || '').toLowerCase();

        // 0. Top 5 Tap Tap: sin guirnaldas laterales (mantiene su diseño limpio original)
        if (type === 'top-likes') {
            return;
        }

        // 1. Acumulados / Rankings
        if (type === 'ranking') {
            const box = document.querySelector('#ranking-container, .ranking-card, .ranking-panel-bottom-right, .copa-container, .container');
            if (!box) return;
            const floatingTitle = box.querySelector('.ranking-title');
            if (floatingTitle) {
                // Ranking Podio / Ranking Conociendo: píldora flotante centrada con gorro + acebo + laterales navideños
                decorateCardContainer(box, { hat: 'none', snowCaps: true, lights: true, snow: 16, fallH: 440, sideRails: ['left', 'right'] });
                decoratePillWithHatAndHolly(floatingTitle);
            } else {
                decorateCardContainer(box, { hat: 'roof', snowCaps: true, lights: true, snow: 18, fallH: 460, sideRails: ['left', 'right'] });
            }
            return;
        }

        // 2. Goleadores Clásico (lateral derecho limpio para no chocar con los escudos de posición a la izquierda)
        if (type === 'goleadores') {
            const decorateAllCards = () => {
                document.querySelectorAll('.cgw-card').forEach(card => {
                    decorateCardContainer(card, { hat: 'none', snowCaps: true, lights: true, snow: 10, fallH: 260, sideRails: ['right'] });
                });
            };
            decorateAllCards();
            const root = document.getElementById('goleadores-root') || document.body;
            if (!root.dataset.xmasObserving) {
                root.dataset.xmasObserving = '1';
                new MutationObserver(decorateAllCards).observe(root, { childList: true, subtree: true });
            }
            return;
        }

        // 3. Podio, Conociendo, Timer y Dinámica
        if (type === 'timer-card') {
            const card = document.querySelector('.card-body, .hud-banner, .caja-central, .container');
            if (!card) return;
            const pillHeader = card.querySelector('.queen-name-header, .title-pill');
            if (pillHeader) {
                // Podio / Conociendo: gorro y acebo centrados en la píldora superior; nieve y luces limpias en la tarjeta
                decorateCardContainer(card, { hat: 'none', snowCaps: true, lights: true, snow: 14, fallH: 250 });
                decoratePillWithHatAndHolly(pillHeader);
            } else {
                // Timer / Dinámica: gorro centrado en el techo + copos en las esquinas (sin solapar nada)
                decorateCardContainer(card, { hat: 'roof', snowCaps: true, lights: true, snow: 14, fallH: 240 });
            }
            return;
        }

        // 4. Revivir
        if (type === 'revivir') {
            const panel = document.querySelector('.revivir-top-panel');
            decorateCardContainer(panel, { hat: 'roof', snowCaps: true, lights: true, snow: 14, fallH: 200 });
            return;
        }

        // 5. Batallas y Clásico Fútbol (decoración limpia y centrada, sin luces sobre nombres/relojes)
        if (type === 'batalla') {
            // Reloj píldora centrado (Batalla Normal, Batalla VS, El Clásico)
            const clockPill = document.querySelector('#timer, .timer-header, .battle-timer');
            if (clockPill) {
                decoratePillWithHatAndHolly(clockPill);
            }

            // Copos de nieve discretos solo en contenedores de barra con overflow visible
            const barSnowHost = document.querySelector('.bar-container-wrap, #batalla-activadores-wrap #bar-outer');
            if (barSnowHost && barSnowHost.dataset.xmasBarDecorated !== '1') {
                barSnowHost.dataset.xmasBarDecorated = '1';
                barSnowHost.appendChild(createSnowCaps('xmas-snow-cap-bar-left', 'xmas-snow-cap-bar-right'));
            }

            // En Batalla Normal V2 / Activadores: observar líder para ponerle gorro navideño sutil en la cápsula
            const namesRow = document.getElementById('names-row');
            if (namesRow && document.getElementById('batalla-activadores-wrap')) {
                const syncBattleLeaderHat = () => {
                    namesRow.querySelectorAll('.queen-name-capsule').forEach(cap => {
                        const existing = cap.querySelector('.xmas-hat-mini');
                        if (cap.classList.contains('leader-capsule')) {
                            if (!existing) cap.appendChild(createHatSvg('xmas-hat-mini'));
                        } else if (existing) {
                            existing.remove();
                        }
                    });
                };
                syncBattleLeaderHat();
                if (!namesRow.dataset.xmasObserving) {
                    namesRow.dataset.xmasObserving = '1';
                    new MutationObserver(syncBattleLeaderHat).observe(namesRow, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
                }
            }

            // Nieve ambiente suave sin estorbar la visibilidad del Live
            if (!document.getElementById('xmas-global-snow')) {
                const snow = createSnowfallLayer(14, window.innerHeight || 900, true);
                snow.id = 'xmas-global-snow';
                document.body.appendChild(snow);
            }
            return;
        }

        // 6. HUD Activadores
        if (type === 'activadores') {
            if (!document.getElementById('xmas-global-snow')) {
                const snow = createSnowfallLayer(14, window.innerHeight || 900, true);
                snow.id = 'xmas-global-snow';
                document.body.appendChild(snow);
            }
            const decorateLeader = () => {
                document.querySelectorAll('#activadores-hud .dancer-card').forEach(card => {
                    const existing = card.querySelector('.xmas-hat-mini');
                    if (card.classList.contains('is-leader')) {
                        if (!existing) card.appendChild(createHatSvg('xmas-hat-mini'));
                    } else if (existing) {
                        existing.remove();
                    }
                });
            };
            decorateLeader();
            const hud = document.getElementById('activadores-hud');
            if (hud && !hud.dataset.xmasObserving) {
                hud.dataset.xmasObserving = '1';
                new MutationObserver(decorateLeader).observe(hud, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
            }
            return;
        }

        // 7. Gestor de Regalos
        if (type === 'gestor-regalos') {
            if (!document.getElementById('xmas-global-snow')) {
                const snow = createSnowfallLayer(14, window.innerHeight || 900, true);
                snow.id = 'xmas-global-snow';
                document.body.appendChild(snow);
            }
            return;
        }
    }

    function showToast(enabled) {
        let toast = document.getElementById('xmas-mode-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'xmas-mode-toast';
            toast.className = 'xmas-toast';
            document.body.appendChild(toast);
        }
        toast.textContent = enabled ? '🎄 Tema Navideño: ON (N)' : '✨ Tema Clásico: ON (N)';
        toast.classList.toggle('classic-mode', !enabled);
        toast.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
    }

    function applyState(enabled, options) {
        const opts = options || {};
        isXmasEnabled = !!enabled;
        document.body.classList.toggle('xmas-enabled', isXmasEnabled);
        document.body.classList.toggle('theme-navidad', isXmasEnabled);
        document.body.classList.toggle('theme-clasico', !isXmasEnabled);

        if (opts.persist !== false) {
            try { localStorage.setItem(STORAGE_KEY, isXmasEnabled ? 'navidad' : 'clasico'); } catch (e) { }
        }
        if (opts.toast) {
            showToast(isXmasEnabled);
        }

        window.dispatchEvent(new CustomEvent('xmasThemeChanged', { detail: { enabled: isXmasEnabled } }));
    }

    function toggleXmas(notifyToast = true) {
        applyState(!isXmasEnabled, { persist: true, toast: notifyToast });
        if (window.parent && window.parent !== window) {
            try { window.parent.postMessage({ type: 'XMAS_THEME_SYNC', enabled: isXmasEnabled }, '*'); } catch (e) { }
        }
    }

    // Atajo de teclado 'N' para activar / desactivar Navidad en vivo (como 'H' en Halloween)
    window.addEventListener('keydown', function (e) {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) {
            return;
        }
        if (e.key === 'n' || e.key === 'N') {
            toggleXmas(true);
        }
    });

    window.addEventListener('message', function (e) {
        if (!e.data || typeof e.data !== 'object') return;
        if (e.data.type === 'XMAS_THEME_SET' || e.data.type === 'XMAS_THEME_SYNC') {
            applyState(!!e.data.enabled, { persist: true, toast: !!e.data.toast });
        }
    });

    window.addEventListener('storage', function (e) {
        if (e.key === STORAGE_KEY && (e.newValue === 'navidad' || e.newValue === 'clasico')) {
            applyState(e.newValue === 'navidad', { persist: false, toast: false });
        }
    });

    function init() {
        applyState(isXmasEnabled, { persist: false, toast: false });
        decorateOverlay();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    global.TikDanceChristmas = {
        isEnabled: () => isXmasEnabled,
        setEnabled: (v, toast = false) => applyState(!!v, { persist: true, toast }),
        toggle: () => toggleXmas(true),
        refreshDecorations: decorateOverlay
    };
})(window);
