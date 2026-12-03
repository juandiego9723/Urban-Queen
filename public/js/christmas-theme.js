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
                    <!-- Adornos mini exclusivos para Batalla Normal V2 -->
                    <g id="xmas-v2-stocking">
                        <path d="M9,3 L19,3 L19,16 C19,21 15,24 10,24 C6,24 4,21.5 4,18.5 C4,15.5 7,14.5 9,14 Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.9"/>
                        <path d="M4,18.5 C4,16 6.5,14.5 8.8,14.5 L8.8,23.6 C5.8,23.2 4,21 4,18.5 Z" fill="#15803d"/>
                        <rect x="7.5" y="1.5" width="13" height="5" rx="2.2" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.7"/>
                    </g>
                    <g id="xmas-v2-star">
                        <polygon points="16,1.5 20,10.5 30,11.5 22.5,18 24.8,28 16,22.8 7.2,28 9.5,18 2,11.5 12,10.5" fill="url(#xmasBaubleGold)" stroke="#fff8c5" stroke-width="1.1" stroke-linejoin="round"/>
                        <polygon points="16,5 18.5,11.2 25,11.8 20,16.2 21.5,22.5 16,19 10.5,22.5 12,16.2 7,11.8 13.5,11.2" fill="#fff8c5" opacity="0.55"/>
                    </g>
                    <g id="xmas-v2-gingerbread">
                        <circle cx="12" cy="6.2" r="4.5" fill="#b45309" stroke="#78350f" stroke-width="0.8"/>
                        <path d="M4.5,12.5 C4.5,11 6,10.5 8.5,10.5 L15.5,10.5 C18,10.5 19.5,11 19.5,12.5 C19.5,14 18,14.2 16,14.2 L16.2,17.5 L18,22.5 C18.4,23.8 17.2,24.5 15.8,24.2 L13.5,23 L12,19.2 L10.5,23 L8.2,24.2 C6.8,24.5 5.6,23.8 6,22.5 L7.8,17.5 L8,14.2 C6,14.2 4.5,14 4.5,12.5 Z" fill="#b45309" stroke="#78350f" stroke-width="0.8"/>
                        <circle cx="10.4" cy="5.5" r="0.8" fill="#ffffff"/>
                        <circle cx="13.6" cy="5.5" r="0.8" fill="#ffffff"/>
                        <path d="M10,7.5 Q12,9.2 14,7.5" fill="none" stroke="#ffffff" stroke-width="0.9" stroke-linecap="round"/>
                        <circle cx="12" cy="13.5" r="1.1" fill="#ef233c"/>
                        <circle cx="12" cy="16.5" r="1.1" fill="#22c55e"/>
                    </g>
                    <g id="xmas-v2-bell">
                        <path d="M12,3 C8,3 6,6.5 6,12 L4,17 L20,17 L18,12 C18,6.5 16,3 12,3 Z" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="0.8"/>
                        <circle cx="12" cy="18.5" r="2.2" fill="#d97706"/>
                        <path d="M8,4.5 Q12,2 16,4.5" fill="none" stroke="#dc2626" stroke-width="2" stroke-linecap="round"/>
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

        // Helper compartido para guirnalda orgánica de pino + nieve 3D + esquinas inferiores en Acumulados
        function buildOrganicRoofGarland(boughCount) {
            const buildBough = (idx) => {
                let needles = '';
                const pts = [[10, 44], [26, 33], [44, 26], [64, 24], [84, 28], [104, 34], [124, 30], [144, 26]];
                pts.forEach(([x, y], i) => {
                    const ang = (i % 2 === 0) ? -1 : 1;
                    needles += `<g stroke="#0a381a" stroke-width="2.2" stroke-linecap="round">
                        <line x1="${x}" y1="${y}" x2="${x - 14}" y2="${y - 18}"/><line x1="${x}" y1="${y}" x2="${x - 4}" y2="${y - 22}"/>
                        <line x1="${x}" y1="${y}" x2="${x + 10}" y2="${y - 19}"/><line x1="${x}" y1="${y}" x2="${x - 11}" y2="${y + 18}"/>
                        <line x1="${x}" y1="${y}" x2="${x + 9}" y2="${y + 18}"/>
                    </g>`;
                    needles += `<g stroke="#15803d" stroke-width="1.6" stroke-linecap="round">
                        <line x1="${x}" y1="${y}" x2="${x - 11}" y2="${y - 15}"/><line x1="${x}" y1="${y}" x2="${x + 2 * ang}" y2="${y - 19}"/>
                        <line x1="${x}" y1="${y}" x2="${x + 13}" y2="${y - 14}"/><line x1="${x}" y1="${y}" x2="${x - 8}" y2="${y + 15}"/>
                    </g>`;
                    needles += `<g stroke="#22c55e" stroke-width="1.15" stroke-linecap="round" opacity="0.9">
                        <line x1="${x}" y1="${y}" x2="${x - 7}" y2="${y - 12}"/><line x1="${x}" y1="${y}" x2="${x + 7}" y2="${y - 11}"/>
                    </g>`;
                    if (i % 2 === 0) {
                        needles += `<line x1="${x - 4}" y1="${y - 14}" x2="${x - 8}" y2="${y - 18}" stroke="#f1f5f9" stroke-width="1.1" stroke-linecap="round" opacity="0.72"/>`;
                    }
                });
                const b1 = idx % 2 === 0 ? 'url(#xmasBaubleRed)' : 'url(#xmasBaubleGold)';
                const b2 = idx % 2 === 0 ? 'url(#xmasBaubleGold)' : 'url(#xmasBaubleRed)';
                const d1 = idx % 2 === 0 ? '' : 'd2';
                const d2 = idx % 2 === 0 ? 'd2' : 'd3';
                return `
                    <svg class="xmas-act-bough" viewBox="0 0 156 76" preserveAspectRatio="xMidYMid meet">
                        <path d="M4,46 Q42,20 78,26 Q114,40 152,26" fill="none" stroke="#082e13" stroke-width="4" stroke-linecap="round"/>
                        ${needles}
                        <circle cx="48" cy="34" r="6.8" fill="${b1}" stroke="rgba(255,255,255,0.45)" stroke-width="0.6"/>
                        <ellipse cx="45.8" cy="31.8" rx="1.8" ry="1.1" fill="#ffffff" opacity="0.7" transform="rotate(-25 45.8 31.8)"/>
                        <circle cx="116" cy="34" r="6.2" fill="${b2}" stroke="rgba(255,255,255,0.45)" stroke-width="0.6"/>
                        <circle class="xmas-pine-sparkle ${d1}" cx="24" cy="34" r="3.6" fill="#fff3b0" style="filter:drop-shadow(0 0 6px #ffd700)"/>
                        <circle class="xmas-pine-sparkle ${d2}" cx="78" cy="24" r="3.8" fill="#ff4d4d" style="filter:drop-shadow(0 0 6px #ef233c)"/>
                        <circle class="xmas-pine-sparkle ${d1}" cx="138" cy="26" r="3.6" fill="#ffe066" style="filter:drop-shadow(0 0 6px #ffd700)"/>
                    </svg>
                `;
            };
            const endSprig = (cls) => `
                <svg class="xmas-act-bough ${cls}" viewBox="0 0 92 76" preserveAspectRatio="xMidYMid meet">
                    <path d="M88,36 Q52,32 14,44" fill="none" stroke="#082e13" stroke-width="3.6" stroke-linecap="round"/>
                    <g stroke="#0a381a" stroke-width="2.1" stroke-linecap="round">
                        <line x1="72" y1="35" x2="54" y2="14"/><line x1="72" y1="35" x2="50" y2="54"/>
                        <line x1="52" y1="36" x2="32" y2="16"/><line x1="52" y1="36" x2="28" y2="56"/>
                        <line x1="32" y1="40" x2="10" y2="24"/><line x1="32" y1="40" x2="8" y2="58"/>
                    </g>
                    <g stroke="#15803d" stroke-width="1.5" stroke-linecap="round">
                        <line x1="72" y1="35" x2="58" y2="18"/><line x1="52" y1="36" x2="36" y2="20"/>
                        <line x1="32" y1="40" x2="15" y2="28"/><line x1="32" y1="40" x2="14" y2="54"/>
                    </g>
                    <circle cx="38" cy="44" r="6.4" fill="url(#xmasBaubleGold)" stroke="rgba(255,255,255,0.45)" stroke-width="0.6"/>
                    <circle class="xmas-pine-sparkle d2" cx="22" cy="36" r="3.4" fill="#ff4d4d" style="filter:drop-shadow(0 0 6px #ef233c)"/>
                    <circle class="xmas-pine-sparkle" cx="62" cy="28" r="3.4" fill="#fff3b0" style="filter:drop-shadow(0 0 6px #ffd700)"/>
                </svg>
            `;
            const wrap = document.createElement('div');
            wrap.className = 'xmas-deco xmas-rank-garland';
            let inner = endSprig('end-left');
            for (let i = 0; i < (boughCount || 2); i++) inner += buildBough(i);
            inner += endSprig('end-right');
            wrap.innerHTML = inner;
            return wrap;
        }

        function decorateAcumuladoCard(box, opts) {
            if (!box || box.dataset.xmasRankDecorated === '1') return;
            box.dataset.xmasRankDecorated = '1';
            const cfg = Object.assign({ boughs: 2, showLeftBow: true, showRoofHatStar: true, snowCount: 16, fallH: 450 }, opts || {});

            box.prepend(buildOrganicRoofGarland(cfg.boughs));

            const d = document.createElement('div');
            d.innerHTML = `
                <svg class="xmas-deco xmas-rank-snow" viewBox="0 0 340 34" preserveAspectRatio="none">
                    <defs>
                        <linearGradient id="xmasRankSnowGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stop-color="#ffffff"/>
                            <stop offset="68%" stop-color="#f1f5f9"/>
                            <stop offset="100%" stop-color="#bfdbfe"/>
                        </linearGradient>
                        <linearGradient id="xmasRankIceGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
                            <stop offset="55%" stop-color="#dbeafe" stop-opacity="0.82"/>
                            <stop offset="100%" stop-color="#93c5fd" stop-opacity="0.55"/>
                        </linearGradient>
                    </defs>
                    <path d="M16,15 L19.5,31 L23,15 L28,24 L31,15 Z M308,15 L311.5,24 L315,15 L319,31 L323,15 Z" fill="url(#xmasRankIceGrad)"/>
                    <path d="M4,15 C16,4 58,2 104,6 C140,9 156,5 170,7 C184,5 200,9 236,6 C282,2 324,4 336,15 C330,20 314,17 298,19 C274,21 252,16 226,18 C196,20 176,16 170,17 C164,16 144,20 114,18 C88,16 66,21 42,19 C26,17 10,20 4,15 Z" fill="url(#xmasRankSnowGrad)"/>
                </svg>
                ${cfg.showRoofHatStar ? `
                    <svg class="xmas-deco xmas-rank-hat" viewBox="0 0 120 75">
                        <path d="M24,52 C28,20 54,5 80,10 C100,14 110,30 112,48 C98,38 82,36 68,46 Z" fill="url(#xmasHatRed)"/>
                        <circle cx="109" cy="49" r="11" fill="url(#xmasFurWhite)"/>
                        <path d="M16,52 C16,42 34,39 58,40 C80,41 95,46 96,55 C96,63 78,66 56,65 C32,64 16,60 16,52 Z" fill="url(#xmasFurWhite)"/>
                    </svg>
                    <svg class="xmas-deco xmas-rank-star" viewBox="0 0 32 30"><use href="#xmas-v2-star"/></svg>
                ` : ''}
                ${cfg.showLeftBow ? `
                    <svg class="xmas-deco xmas-rank-bottom-bow" viewBox="0 0 44 36">
                        <path d="M12,14 C5,10 2,14 5,19 C11,19 16,18 20,16 Z M32,14 C39,10 42,14 39,19 C33,19 28,18 24,16 Z" fill="#15803d"/>
                        <g transform="translate(8,12) rotate(-14)">
                            <path d="M9,2 C5,2 3,6 2,12 L0,16 L18,16 L16,12 C15,6 13,2 9,2 Z" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="0.9"/>
                            <circle cx="9" cy="17.5" r="2.2" fill="#d97706"/>
                        </g>
                        <g transform="translate(20,13) rotate(14)">
                            <path d="M9,2 C5,2 3,6 2,12 L0,16 L18,16 L16,12 C15,6 13,2 9,2 Z" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="0.9"/>
                            <circle cx="9" cy="17.5" r="2.2" fill="#d97706"/>
                        </g>
                        <circle cx="22" cy="14" r="3.6" fill="#dc2626" stroke="#fecaca" stroke-width="0.7"/>
                    </svg>
                ` : ''}
                <svg class="xmas-deco xmas-rank-bottom-gifts" viewBox="0 0 42 30">
                    <rect x="2" y="14" width="14" height="13" rx="2" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.9"/>
                    <rect x="7.5" y="14" width="3" height="13" fill="#d97706"/>
                    <rect x="2" y="19" width="14" height="2.8" fill="#d97706"/>
                    <rect x="17" y="7" width="21" height="20" rx="2.4" fill="#dc2626" stroke="#7f1d1d" stroke-width="1"/>
                    <rect x="16" y="4.5" width="23" height="5" rx="1.5" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.9"/>
                    <rect x="25.5" y="4.5" width="4.2" height="22.5" fill="#ffd700"/>
                    <path d="M27.6,4.5 C22.5,0 18,2.5 22,4.5 Z M27.6,4.5 C32.7,0 37.2,2.5 33.2,4.5 Z" fill="#ffd700"/>
                </svg>
            `;
            while (d.firstElementChild) box.appendChild(d.firstElementChild);

            if (cfg.snowCount > 0) {
                box.appendChild(createSnowfallLayer(cfg.snowCount, cfg.fallH, false));
            }
        }

        // 1. Acumulados / Rankings (Guirnalda orgánica superior + nieve 3D + campanas/regalitos en esquinas)
        if (type === 'ranking') {
            const box = document.querySelector('#ranking-container, .ranking-card, .ranking-panel-bottom-right, .copa-container, .container');
            if (!box) return;
            const floatingTitle = box.querySelector('.ranking-title');
            if (floatingTitle) {
                decorateAcumuladoCard(box, { boughs: 2, showLeftBow: true, showRoofHatStar: false, snowCount: 16, fallH: 440 });
                if (floatingTitle.dataset.xmasPillClean !== '1') {
                    floatingTitle.dataset.xmasPillClean = '1';
                    const pDiv = document.createElement('div');
                    pDiv.innerHTML = `
                        <svg class="xmas-deco xmas-rank-pill-hat" viewBox="0 0 120 75">
                            <path d="M24,52 C28,20 54,5 80,10 C100,14 110,30 112,48 C98,38 82,36 68,46 Z" fill="url(#xmasHatRed)"/>
                            <circle cx="109" cy="49" r="11" fill="url(#xmasFurWhite)"/>
                            <path d="M16,52 C16,42 34,39 58,40 C80,41 95,46 96,55 C96,63 78,66 56,65 C32,64 16,60 16,52 Z" fill="url(#xmasFurWhite)"/>
                        </svg>
                        <svg class="xmas-deco xmas-rank-pill-star" viewBox="0 0 32 30"><use href="#xmas-v2-star"/></svg>
                    `;
                    while (pDiv.firstElementChild) floatingTitle.appendChild(pDiv.firstElementChild);
                }
            } else {
                decorateAcumuladoCard(box, { boughs: 2, showLeftBow: true, showRoofHatStar: true, snowCount: 16, fallH: 460 });
            }
            return;
        }

        // 2. Goleadores Clásico (mantiene colores de equipos; sin campana izquierda para no chocar con los escudos)
        if (type === 'goleadores') {
            const decorateAllCards = () => {
                document.querySelectorAll('.cgw-card').forEach(card => {
                    decorateAcumuladoCard(card, { boughs: 2, showLeftBow: false, showRoofHatStar: false, snowCount: 10, fallH: 260 });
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

        // 5c. Batalla VS 1 vs 1 (Diseño Navideño completo estilo corona de pino, nieve y carámbanos)
        if (type === 'batalla-vs') {
            // 1. Reloj superior: gorro Santa + acebo + campanitas doradas
            const timerWrap = document.querySelector('.battle-timer-wrap');
            if (timerWrap && timerWrap.dataset.xmasVsTimer !== '1') {
                timerWrap.dataset.xmasVsTimer = '1';
                const tDiv = document.createElement('div');
                tDiv.innerHTML = `
                    <svg class="xmas-deco xmas-vs-timer-hat" viewBox="0 0 120 75">
                        <path d="M24,52 C28,20 54,5 80,10 C100,14 110,30 112,48 C98,38 82,36 68,46 Z" fill="url(#xmasHatRed)"/>
                        <circle cx="109" cy="49" r="11" fill="url(#xmasFurWhite)"/>
                        <path d="M16,52 C16,42 34,39 58,40 C80,41 95,46 96,55 C96,63 78,66 56,65 C32,64 16,60 16,52 Z" fill="url(#xmasFurWhite)"/>
                    </svg>
                    <svg class="xmas-deco xmas-vs-timer-garland" viewBox="0 0 260 84">
                        <!-- Ramas de acebo izquierda -->
                        <path d="M98,44 C72,30 42,20 14,22 C28,34 22,44 6,52 C34,58 58,54 88,54 Z" fill="#166534" stroke="#082e13" stroke-width="1.2"/>
                        <path d="M90,46 C64,46 38,52 18,66 C42,68 68,64 96,56 Z" fill="#15803d" stroke="#082e13" stroke-width="1.1"/>
                        <!-- Ramas de acebo derecha -->
                        <path d="M162,44 C188,30 218,20 246,22 C232,34 238,44 254,52 C226,58 202,54 172,54 Z" fill="#166534" stroke="#082e13" stroke-width="1.2"/>
                        <path d="M170,46 C196,46 222,52 242,66 C218,68 192,64 164,56 Z" fill="#15803d" stroke="#082e13" stroke-width="1.1"/>
                        <!-- Hojas superiores a los lados del reloj -->
                        <path d="M36,36 C24,20 26,8 36,2 C44,14 50,24 54,36 Z" fill="#22c55e" stroke="#0b3d1d" stroke-width="1"/>
                        <path d="M224,36 C236,20 234,8 224,2 C216,14 210,24 206,36 Z" fill="#22c55e" stroke="#0b3d1d" stroke-width="1"/>
                        <!-- Bayas rojas -->
                        <circle cx="52" cy="40" r="5" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.7"/>
                        <circle cx="63" cy="44" r="4.5" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.7"/>
                        <circle cx="56" cy="50" r="4.2" fill="#b91c1c"/>
                        <circle cx="208" cy="40" r="5" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.7"/>
                        <circle cx="197" cy="44" r="4.5" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.7"/>
                        <circle cx="204" cy="50" r="4.2" fill="#b91c1c"/>
                        <!-- Dos campanitas doradas colgando al centro -->
                        <g transform="translate(106,42) rotate(-14)">
                            <path d="M14,4 C7,4 4,10 3,19 L0,25 L28,25 L25,19 C24,10 21,4 14,4 Z" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="1.1"/>
                            <circle cx="14" cy="27" r="3.4" fill="#d97706"/>
                        </g>
                        <g transform="translate(126,44) rotate(14)">
                            <path d="M14,4 C7,4 4,10 3,19 L0,25 L28,25 L25,19 C24,10 21,4 14,4 Z" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="1.1"/>
                            <circle cx="14" cy="27" r="3.4" fill="#d97706"/>
                        </g>
                        <!-- Moño rojo sobre las campanas -->
                        <path d="M130,47 C120,38 110,41 112,49 C116,52 124,50 130,49 Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.8"/>
                        <path d="M130,47 C140,38 150,41 148,49 C144,52 136,50 130,49 Z" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.8"/>
                        <circle cx="130" cy="48" r="3.8" fill="#b91c1c" stroke="#fecaca" stroke-width="0.7"/>
                    </svg>
                `;
                while (tDiv.firstElementChild) timerWrap.appendChild(tDiv.firstElementChild);
            }

            // 2. Coronas de pino navideño en ambos avatares
            const buildWreathSvg = (side) => {
                // Corona de pino circular hecha con 18 ramilletes radiales alrededor de (110,110)
                let needles = '';
                for (let i = 0; i < 18; i++) {
                    const deg = i * 20;
                    needles += `<g transform="rotate(${deg} 110 110)">
                        <path d="M110,8 L96,24 L106,25 L94,38 L110,36 L126,38 L114,25 L124,24 Z" fill="#0d4a23" stroke="#062511" stroke-width="0.6"/>
                        <path d="M110,13 L100,25 L108,26 L100,36 L110,35 L120,36 L112,26 L120,25 Z" fill="#15803d"/>
                        <path d="M110,16 L104,26 L110,33 L116,26 Z" fill="#22c55e" opacity="0.75"/>
                    </g>`;
                }
                const baubles = side === 'left'
                    ? `
                        <circle cx="26" cy="112" r="10.5" fill="url(#xmasBaubleGold)" stroke="rgba(255,255,255,0.45)" stroke-width="0.8"/>
                        <circle cx="38" cy="158" r="12" fill="url(#xmasBaubleRed)" stroke="rgba(255,255,255,0.45)" stroke-width="0.8"/>
                        <circle cx="184" cy="154" r="11" fill="url(#xmasBaubleGold)" stroke="rgba(255,255,255,0.45)" stroke-width="0.8"/>
                        <circle cx="192" cy="88" r="11.5" fill="url(#xmasBaubleRed)" stroke="rgba(255,255,255,0.45)" stroke-width="0.8"/>
                      `
                    : `
                        <circle cx="32" cy="64" r="11" fill="url(#xmasBaubleRed)" stroke="rgba(255,255,255,0.45)" stroke-width="0.8"/>
                        <circle cx="194" cy="116" r="10.5" fill="url(#xmasBaubleGold)" stroke="rgba(255,255,255,0.45)" stroke-width="0.8"/>
                        <circle cx="182" cy="160" r="12" fill="url(#xmasBaubleRed)" stroke="rgba(255,255,255,0.45)" stroke-width="0.8"/>
                        <circle cx="36" cy="152" r="10" fill="url(#xmasBaubleGold)" stroke="rgba(255,255,255,0.45)" stroke-width="0.8"/>
                      `;
                const lights = `
                    <circle class="xmas-pine-sparkle" cx="56" cy="36" r="3.4" fill="#fff3b0" style="filter:drop-shadow(0 0 5px #ffd700)"/>
                    <circle class="xmas-pine-sparkle d2" cx="164" cy="36" r="3.4" fill="#ffe066" style="filter:drop-shadow(0 0 5px #ffd700)"/>
                    <circle class="xmas-pine-sparkle d3" cx="24" cy="84" r="3.2" fill="#ff4d4d" style="filter:drop-shadow(0 0 5px #ef233c)"/>
                    <circle class="xmas-pine-sparkle" cx="196" cy="138" r="3.2" fill="#fff3b0" style="filter:drop-shadow(0 0 5px #ffd700)"/>
                    <circle class="xmas-pine-sparkle d2" cx="62" cy="186" r="3.2" fill="#ffe066" style="filter:drop-shadow(0 0 5px #ffd700)"/>
                    <circle class="xmas-pine-sparkle d3" cx="158" cy="186" r="3.2" fill="#ff4d4d" style="filter:drop-shadow(0 0 5px #ef233c)"/>
                `;
                return {
                    back: `<svg class="xmas-deco xmas-vs-wreath-back" viewBox="0 0 220 220">${needles}</svg>`,
                    front: `<svg class="xmas-deco xmas-vs-wreath-front" viewBox="0 0 220 220">${baubles}${lights}</svg>`
                };
            };

            const circleLeft = document.getElementById('circle-left');
            if (circleLeft && circleLeft.dataset.xmasWreath !== '1') {
                circleLeft.dataset.xmasWreath = '1';
                const w = buildWreathSvg('left');
                const holder = document.createElement('div');
                holder.innerHTML = w.back + w.front + `
                    <svg class="xmas-deco xmas-vs-avatar-hat-left" viewBox="0 0 120 75">
                        <path d="M24,52 C28,20 54,5 80,10 C100,14 110,30 112,48 C98,38 82,36 68,46 Z" fill="url(#xmasHatRed)"/>
                        <circle cx="109" cy="49" r="11" fill="url(#xmasFurWhite)"/>
                        <path d="M16,52 C16,42 34,39 58,40 C80,41 95,46 96,55 C96,63 78,66 56,65 C32,64 16,60 16,52 Z" fill="url(#xmasFurWhite)"/>
                    </svg>
                `;
                while (holder.firstElementChild) circleLeft.appendChild(holder.firstElementChild);
            }

            const circleRight = document.getElementById('circle-right');
            if (circleRight && circleRight.dataset.xmasWreath !== '1') {
                circleRight.dataset.xmasWreath = '1';
                const w = buildWreathSvg('right');
                const holder = document.createElement('div');
                holder.innerHTML = w.back + w.front + `
                    <svg class="xmas-deco xmas-vs-avatar-stocking-right" viewBox="0 0 56 68">
                        <!-- Regalito asomando de la bota -->
                        <rect x="24" y="4" width="20" height="16" rx="2.5" fill="#f59e0b" stroke="#92400e" stroke-width="1.2"/>
                        <rect x="32" y="4" width="4" height="16" fill="#dc2626"/>
                        <rect x="24" y="10" width="20" height="3.5" fill="#dc2626"/>
                        <!-- Bota navideña roja -->
                        <path d="M22,18 L44,18 L44,44 C44,55 34,62 21,62 C11,62 6,56 6,49 C6,42 13,38 22,37 Z" fill="url(#xmasHatRed)" stroke="#64050c" stroke-width="1.4"/>
                        <path d="M6,49 C6,43 12,38 19,37.5 L19,61.5 C10.5,60.5 6,55.5 6,49 Z" fill="#f8fafc" opacity="0.92"/>
                        <rect x="18" y="14" width="30" height="11" rx="5.5" fill="url(#xmasFurWhite)" stroke="#cbd5e1" stroke-width="1"/>
                    </svg>
                `;
                while (holder.firstElementChild) circleRight.appendChild(holder.firstElementChild);
            }

            // 3. Capa de nieve + carámbanos de hielo sobre la barra Tug-of-War
            const barContainer = document.querySelector('.pk-bar-container');
            if (barContainer && barContainer.dataset.xmasSnow !== '1') {
                barContainer.dataset.xmasSnow = '1';
                const bDiv = document.createElement('div');
                bDiv.innerHTML = `
                    <svg class="xmas-deco xmas-vs-bar-snow" viewBox="0 0 600 76" preserveAspectRatio="none">
                        <defs>
                            <linearGradient id="xmasIcicleGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stop-color="#ffffff"/>
                                <stop offset="55%" stop-color="#dbeafe"/>
                                <stop offset="100%" stop-color="#93c5fd" stop-opacity="0.82"/>
                            </linearGradient>
                        </defs>
                        <!-- Nieve esponjosa acumulada encima de la barra -->
                        <path d="M4,18 C22,6 68,4 115,9 C165,14 210,5 268,9 L332,9 C390,5 435,14 485,9 C532,4 578,6 596,18 C584,24 552,18 525,22 C495,25 462,18 426,21 C390,24 360,17 332,20 L268,20 C240,17 210,24 174,21 C138,18 105,25 75,22 C48,18 16,24 4,18 Z" fill="#ffffff"/>
                        <!-- Carámbanos cayendo desde el borde superior -->
                        <path d="M158,18 L163,34 L167,19 Z" fill="url(#xmasIcicleGrad)"/>
                        <path d="M442,18 L447,35 L451,19 Z" fill="url(#xmasIcicleGrad)"/>
                        <!-- Carámbanos colgando desde la parte inferior de la barra -->
                        <path d="M18,56 L22,74 L26,56 L31,68 L35,56 L42,64 L46,56 Z" fill="url(#xmasIcicleGrad)"/>
                        <path d="M196,56 L201,72 L205,56 L211,76 L216,56 L222,66 L226,56 Z" fill="url(#xmasIcicleGrad)"/>
                        <path d="M366,56 L371,72 L376,56 L383,68 L387,56 L392,75 L397,56 Z" fill="url(#xmasIcicleGrad)"/>
                        <path d="M554,56 L559,74 L564,56 L570,69 L575,56 L580,64 L584,56 Z" fill="url(#xmasIcicleGrad)"/>
                    </svg>
                `;
                barContainer.appendChild(bDiv.firstElementChild);
            }

            // 4. Hojas de acebo + bayas + moño rojo anclados al divisor central VS (se mueve con la barra!)
            const vsDivider = document.getElementById('vs-divider');
            if (vsDivider && vsDivider.dataset.xmasVs !== '1') {
                vsDivider.dataset.xmasVs = '1';
                const vDiv = document.createElement('div');
                vDiv.innerHTML = `
                    <svg class="xmas-deco xmas-vs-center-holly" viewBox="0 0 110 86">
                        <!-- Hojas izquierda -->
                        <path d="M48,38 C32,20 18,12 8,16 C16,28 10,36 2,42 C18,46 32,44 46,42 Z" fill="#15803d" stroke="#082e13" stroke-width="1.2"/>
                        <path d="M48,46 C30,50 18,62 12,74 C28,72 40,62 50,52 Z" fill="#166534" stroke="#082e13" stroke-width="1.2"/>
                        <!-- Hojas derecha -->
                        <path d="M62,38 C78,20 92,12 102,16 C94,28 100,36 108,42 C92,46 78,44 64,42 Z" fill="#15803d" stroke="#082e13" stroke-width="1.2"/>
                        <path d="M62,46 C80,50 92,62 98,74 C82,72 70,62 60,52 Z" fill="#166534" stroke="#082e13" stroke-width="1.2"/>
                        <!-- Bayas rojas -->
                        <circle cx="34" cy="52" r="4.5" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.7"/>
                        <circle cx="76" cy="52" r="4.5" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.7"/>
                        <circle cx="39" cy="28" r="3.6" fill="#ef4444"/>
                        <circle cx="71" cy="28" r="3.6" fill="#ef4444"/>
                    </svg>
                    <svg class="xmas-deco xmas-vs-center-bow" viewBox="0 0 48 34">
                        <path d="M24,12 L14,32 L21,28 L24,18 L27,28 L34,32 Z" fill="#b91c1c" stroke="#64050c" stroke-width="0.9"/>
                        <path d="M24,13 C14,2 3,6 5,15 C8,20 18,17 24,15 Z" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.9"/>
                        <path d="M24,13 C34,2 45,6 43,15 C40,20 30,17 24,15 Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.9"/>
                        <circle cx="24" cy="14" r="4.2" fill="#991b1b" stroke="#fecaca" stroke-width="0.8"/>
                    </svg>
                `;
                while (vDiv.firstElementChild) vsDivider.appendChild(vDiv.firstElementChild);
            }

            // 5. Tarjetas Bonus 2X Puntos: nieve arriba + adornos en esquinas
            const bonusLeft = document.getElementById('bonus-card-left');
            if (bonusLeft && bonusLeft.dataset.xmas2x !== '1') {
                bonusLeft.dataset.xmas2x = '1';
                const d = document.createElement('div');
                d.innerHTML = `
                    <svg class="xmas-deco xmas-vs-2x-snow" viewBox="0 0 140 20" preserveAspectRatio="none">
                        <path d="M2,16 C8,5 30,2 56,5 C82,8 106,2 130,6 C137,8 140,12 136,16 C122,19 102,12 76,15 C48,18 22,12 6,18 Z" fill="#ffffff"/>
                    </svg>
                    <svg class="xmas-deco xmas-vs-2x-orn-l" viewBox="0 0 28 28">
                        <rect x="3" y="9" width="22" height="16" rx="2.5" fill="#dc2626" stroke="#7f1d1d" stroke-width="1"/>
                        <rect x="2" y="6" width="24" height="5" rx="1.5" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.9"/>
                        <rect x="12" y="6" width="4" height="19" fill="#ffd700"/>
                        <path d="M14,6 C10,1 6,3 9,6 Z M14,6 C18,1 22,3 19,6 Z" fill="#ffd700"/>
                    </svg>
                    <svg class="xmas-deco xmas-vs-2x-orn-r" viewBox="0 0 26 38"><use href="#xmas-candy-cane"/></svg>
                `;
                while (d.firstElementChild) bonusLeft.appendChild(d.firstElementChild);
            }

            const bonusRight = document.getElementById('bonus-card-right');
            if (bonusRight && bonusRight.dataset.xmas2x !== '1') {
                bonusRight.dataset.xmas2x = '1';
                const d = document.createElement('div');
                d.innerHTML = `
                    <svg class="xmas-deco xmas-vs-2x-snow" viewBox="0 0 140 20" preserveAspectRatio="none">
                        <path d="M2,16 C8,5 30,2 56,5 C82,8 106,2 130,6 C137,8 140,12 136,16 C122,19 102,12 76,15 C48,18 22,12 6,18 Z" fill="#ffffff"/>
                    </svg>
                    <svg class="xmas-deco xmas-vs-2x-orn-l" viewBox="0 0 28 28">
                        <rect x="11.5" y="2" width="5" height="3.2" rx="1" fill="#e5b842"/>
                        <circle cx="14" cy="15.5" r="9.5" fill="url(#xmasBaubleRed)" stroke="rgba(255,255,255,0.4)" stroke-width="0.8"/>
                        <ellipse cx="11" cy="12" rx="2.4" ry="1.5" fill="#ffffff" opacity="0.7" transform="rotate(-25 11 12)"/>
                    </svg>
                    <svg class="xmas-deco xmas-vs-2x-orn-r" viewBox="0 0 24 24"><use href="#xmas-gold-snowflake"/></svg>
                `;
                while (d.firstElementChild) bonusRight.appendChild(d.firstElementChild);
            }
            return;
        }

        // 5b. Batalla Normal V2 (Nieve en cápsulas, guirnalda pino con luces + carámbanos en barra, campanas en reloj)
        if (type === 'batalla-v2') {
            // 1. Decorar dinámicamente las cápsulas de nombres (nieve arriba + gorro en #1 + estrella en líder/centro)
            const decorateNames = () => {
                const slots = document.querySelectorAll('#names-row .queen-name-slot');
                const midIdx = Math.floor(slots.length / 2);
                const anyLeader = !!document.querySelector('#names-row .queen-name-capsule.leader-capsule');

                slots.forEach((slot, idx) => {
                    const cap = slot.querySelector('.queen-name-capsule');
                    if (!cap) return;

                    // Nieve esponjosa encima de cada cápsula
                    if (!cap.querySelector('.xmas-v2-cap-snow')) {
                        const sDiv = document.createElement('div');
                        sDiv.innerHTML = `
                            <svg class="xmas-deco xmas-v2-cap-snow" viewBox="0 0 120 20" preserveAspectRatio="none">
                                <path d="M4,17 C8,5 28,2 56,4 C84,6 106,2 115,9 C119,13 116,17 110,16 C92,13 74,17 56,14 C36,17 18,13 6,18 Z" fill="#e2e8f0"/>
                                <path d="M8,14 C12,5 30,3 56,5 C82,7 102,4 111,9 C114,12 111,14 106,13 C88,11 72,14 56,12 C38,14 20,11 10,15 Z" fill="#ffffff"/>
                            </svg>
                        `;
                        cap.appendChild(sDiv.firstElementChild);
                    }

                    // Gorro de Santa en la primera cápsula izquierda
                    const existingHat = cap.querySelector('.xmas-v2-cap-hat');
                    if (idx === 0 && !existingHat) {
                        const hDiv = document.createElement('div');
                        hDiv.innerHTML = `
                            <svg class="xmas-deco xmas-v2-cap-hat" viewBox="0 0 120 75">
                                <path d="M24,52 C28,20 54,5 80,10 C100,14 110,30 112,48 C98,38 82,36 68,46 Z" fill="url(#xmasHatRed)"/>
                                <circle cx="109" cy="49" r="11" fill="url(#xmasFurWhite)"/>
                                <path d="M16,52 C16,42 34,39 58,40 C80,41 95,46 96,55 C96,63 78,66 56,65 C32,64 16,60 16,52 Z" fill="url(#xmasFurWhite)"/>
                            </svg>
                        `;
                        cap.appendChild(hDiv.firstElementChild);
                    } else if (idx !== 0 && existingHat) {
                        existingHat.remove();
                    }

                    // Estrella dorada brillante junto a la líder (o en el centro si van empatadas en 0)
                    const wantStar = cap.classList.contains('leader-capsule') || (!anyLeader && idx === midIdx);
                    const existingStar = cap.querySelector('.xmas-v2-cap-star');
                    if (wantStar && !existingStar) {
                        const stDiv = document.createElement('div');
                        stDiv.innerHTML = `<svg class="xmas-deco xmas-v2-cap-star" viewBox="0 0 32 30"><use href="#xmas-v2-star"/></svg>`;
                        cap.appendChild(stDiv.firstElementChild);
                    } else if (!wantStar && existingStar) {
                        existingStar.remove();
                    }
                });
            };

            // 2. Decorar la barra segmentada (#bar-outer): nieve + carámbanos + guirnalda de pino con luces + gorro derecho + moños en divisiones
            const decorateBar = () => {
                const barOuter = document.getElementById('bar-outer');
                if (!barOuter) return;

                if (!barOuter.querySelector('.xmas-v2-bar-overlay')) {
                    const oDiv = document.createElement('div');
                    // Generar ramilletes de guirnalda de pino en el tramo central (x=190 a x=790)
                    let pineSprigs = '';
                    for (let x = 200; x <= 780; x += 26) {
                        pineSprigs += `<path d="M${x},12 L${x - 12},4 L${x - 6},15 L${x - 16},20 L${x},22 L${x + 16},20 L${x + 6},15 L${x + 12},4 Z" fill="#0d4a23"/>`;
                        pineSprigs += `<path d="M${x},10 L${x - 8},5 L${x - 4},14 L${x - 11},18 L${x},20 L${x + 11},18 L${x + 4},14 L${x + 8},5 Z" fill="#15803d"/>`;
                        pineSprigs += `<path d="M${x},11 L${x - 5},7 L${x},17 L${x + 5},7 Z" fill="#22c55e" opacity="0.75"/>`;
                    }
                    const bulbCols = ['#ffe066', '#ff3b3b', '#38f2d8', '#4ade80', '#ffd700', '#ff4d4d'];
                    let lights = '';
                    for (let i = 0, x = 212; x <= 770; x += 36, i++) {
                        const col = bulbCols[i % bulbCols.length];
                        const dCls = i % 3 === 1 ? 'd2' : (i % 3 === 2 ? 'd3' : '');
                        const y = (i % 2 === 0) ? 14 : 18;
                        lights += `<circle class="xmas-pine-sparkle ${dCls}" cx="${x}" cy="${y}" r="3.8" fill="${col}" style="filter:drop-shadow(0 0 5px ${col})"/>`;
                    }

                    oDiv.innerHTML = `
                        <svg class="xmas-deco xmas-v2-bar-overlay" viewBox="0 0 980 86" preserveAspectRatio="none">
                            <defs>
                                <linearGradient id="xmasV2Ice" x1="0%" y1="0%" x2="0%" y2="100%">
                                    <stop offset="0%" stop-color="#ffffff"/>
                                    <stop offset="55%" stop-color="#dbeafe"/>
                                    <stop offset="100%" stop-color="#93c5fd" stop-opacity="0.82"/>
                                </linearGradient>
                            </defs>
                            <!-- Nieve acumulada en el extremo izquierdo y derecho superior de la barra -->
                            <path d="M6,24 C22,8 82,6 155,11 C182,13 200,18 205,23 C175,27 145,20 112,24 C78,27 42,20 12,28 Z" fill="#ffffff"/>
                            <path d="M775,23 C792,13 845,6 912,10 C948,12 968,17 974,24 C956,28 925,21 892,24 C854,27 812,21 775,23 Z" fill="#ffffff"/>
                            <!-- Carámbanos cayendo desde arriba en los extremos -->
                            <path d="M36,23 L40,42 L45,23 Z M942,23 L946,40 L951,23 Z" fill="url(#xmasV2Ice)"/>
                            <!-- Guirnalda de pino verde con luces multicolores sobre la zona central -->
                            <g>${pineSprigs}</g>
                            <g>${lights}</g>
                            <!-- Borde inferior nevado con carámbanos colgando -->
                            <path d="M12,62 C44,58 76,65 112,61 C146,57 176,64 205,61 L205,68 L178,66 L173,80 L168,67 L116,67 L111,76 L106,66 L54,67 L48,82 L42,67 L22,84 L16,68 Z" fill="url(#xmasV2Ice)"/>
                            <path d="M300,62 C335,58 370,64 405,61 L405,67 L382,67 L377,78 L372,66 L338,67 L332,79 L327,66 Z" fill="url(#xmasV2Ice)"/>
                            <path d="M510,62 C545,58 580,64 615,61 L615,67 L590,67 L585,78 L580,66 L542,67 L537,80 L531,66 Z" fill="url(#xmasV2Ice)"/>
                            <path d="M760,62 C805,58 855,65 905,60 C936,57 958,61 970,63 L965,83 L958,68 L924,67 L919,79 L913,67 L848,67 L843,77 L838,66 L782,67 Z" fill="url(#xmasV2Ice)"/>
                        </svg>
                        <svg class="xmas-deco xmas-v2-bar-right-hat" viewBox="0 0 120 75">
                            <path d="M24,52 C28,20 54,5 80,10 C100,14 110,30 112,48 C98,38 82,36 68,46 Z" fill="url(#xmasHatRed)"/>
                            <circle cx="109" cy="49" r="11" fill="url(#xmasFurWhite)"/>
                            <path d="M16,52 C16,42 34,39 58,40 C80,41 95,46 96,55 C96,63 78,66 56,65 C32,64 16,60 16,52 Z" fill="url(#xmasFurWhite)"/>
                        </svg>
                    `;
                    while (oDiv.firstElementChild) barOuter.appendChild(oDiv.firstElementChild);
                }

                // Moño rojo con campanitas doradas en el borde inferior derecho de cada segmento (excepto el último)
                const segs = barOuter.querySelectorAll('.queen-segment');
                segs.forEach((seg, idx) => {
                    const existingBow = seg.querySelector('.xmas-v2-seg-bow');
                    if (idx < segs.length - 1) {
                        if (!existingBow) {
                            const bDiv = document.createElement('div');
                            bDiv.innerHTML = `
                                <svg class="xmas-deco xmas-v2-seg-bow" viewBox="0 0 36 30">
                                    <path d="M18,10 L10,26 L16,22 L18,15 L20,22 L26,26 Z" fill="#b91c1c"/>
                                    <path d="M18,10 C10,2 3,6 5,13 C8,17 14,14 18,12 Z" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.7"/>
                                    <path d="M18,10 C26,2 33,6 31,13 C28,17 22,14 18,12 Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.7"/>
                                    <circle cx="18" cy="11" r="3" fill="#991b1b" stroke="#fecaca" stroke-width="0.6"/>
                                    <circle cx="14" cy="22" r="3.4" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="0.6"/>
                                    <circle cx="22" cy="22" r="3.4" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="0.6"/>
                                </svg>
                            `;
                            seg.appendChild(bDiv.firstElementChild);
                        }
                    } else if (existingBow) {
                        existingBow.remove();
                    }
                });
            };

            // 3. Pequeño detallito navideño al lado de cada regalo activador (sin mover posición)
            const giftCharms = [
                `<svg class="xmas-deco xmas-v2-gift-charm" viewBox="0 0 28 28"><rect x="3" y="9" width="22" height="16" rx="2.5" fill="#dc2626" stroke="#7f1d1d" stroke-width="1"/><rect x="2" y="6" width="24" height="5" rx="1.5" fill="#ef4444"/><rect x="12" y="6" width="4" height="19" fill="#ffd700"/><path d="M14,6 C10,1 6,3 9,6 Z M14,6 C18,1 22,3 19,6 Z" fill="#ffd700"/></svg>`,
                `<svg class="xmas-deco xmas-v2-gift-charm" viewBox="0 0 26 38"><use href="#xmas-candy-cane"/></svg>`,
                `<svg class="xmas-deco xmas-v2-gift-charm" viewBox="0 0 24 24"><use href="#xmas-holly-cluster"/></svg>`,
                `<svg class="xmas-deco xmas-v2-gift-charm" viewBox="0 0 24 24"><use href="#xmas-gold-snowflake"/></svg>`,
                `<svg class="xmas-deco xmas-v2-gift-charm" viewBox="0 0 28 28"><rect x="3" y="9" width="22" height="16" rx="2.5" fill="#dc2626" stroke="#7f1d1d" stroke-width="1"/><rect x="2" y="6" width="24" height="5" rx="1.5" fill="#ef4444"/><rect x="12" y="6" width="4" height="19" fill="#ffd700"/></svg>`
            ];
            const decorateGifts = () => {
                document.querySelectorAll('#gifts-row .gift-activator-box').forEach((box, idx) => {
                    if (box.querySelector('.xmas-v2-gift-charm')) return;
                    const cDiv = document.createElement('div');
                    cDiv.innerHTML = giftCharms[idx % giftCharms.length];
                    box.appendChild(cDiv.firstElementChild);
                });
            };

            // 4. Reloj inferior: nieve arriba + ramas de pino con bayas y campanitas doradas a izquierda y derecha
            const timerPill = document.getElementById('timer-pill');
            if (timerPill && timerPill.dataset.xmasV2Timer !== '1') {
                timerPill.dataset.xmasV2Timer = '1';
                const frame = document.createElement('div');
                frame.className = 'xmas-v2-timer-frame';
                timerPill.parentNode.insertBefore(frame, timerPill);
                frame.appendChild(timerPill);

                const sideBranchSVG = (cls) => `
                    <svg class="xmas-deco ${cls}" viewBox="0 0 92 48">
                        <!-- Rama de pino extendida -->
                        <path d="M84,26 C64,22 44,14 22,12 C32,20 26,26 8,28 C28,34 48,34 84,32 Z" fill="#14532d" stroke="#082e13" stroke-width="1"/>
                        <path d="M82,28 C60,26 42,20 24,18 C34,24 26,28 16,30 C36,34 56,33 82,32 Z" fill="#15803d"/>
                        <path d="M80,28 C64,28 48,34 32,42 C50,42 66,37 82,34 Z" fill="#16a34a" opacity="0.85"/>
                        <!-- Bayas rojas -->
                        <circle cx="34" cy="24" r="3.4" fill="#dc2626"/>
                        <circle cx="42" cy="27" r="3" fill="#ef4444"/>
                        <circle cx="62" cy="22" r="3.4" fill="#dc2626"/>
                        <circle cx="69" cy="19" r="3" fill="#ef4444"/>
                        <!-- Dos campanitas doradas -->
                        <g transform="translate(52,22) rotate(-14)">
                            <path d="M9,2 C5,2 3,6 2,12 L0,16 L18,16 L16,12 C15,6 13,2 9,2 Z" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="0.9"/>
                            <circle cx="9" cy="17.5" r="2.2" fill="#d97706"/>
                        </g>
                        <g transform="translate(65,24) rotate(12)">
                            <path d="M9,2 C5,2 3,6 2,12 L0,16 L18,16 L16,12 C15,6 13,2 9,2 Z" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="0.9"/>
                            <circle cx="9" cy="17.5" r="2.2" fill="#d97706"/>
                        </g>
                    </svg>
                `;

                const tFrag = document.createElement('div');
                tFrag.innerHTML = `
                    <svg class="xmas-deco xmas-v2-timer-snow" viewBox="0 0 130 18" preserveAspectRatio="none">
                        <path d="M4,15 C14,4 40,2 65,5 C90,2 116,4 126,15 C106,11 86,14 65,12 C44,14 24,11 4,15 Z" fill="#ffffff"/>
                    </svg>
                    ${sideBranchSVG('xmas-v2-timer-side-l')}
                    ${sideBranchSVG('xmas-v2-timer-side-r')}
                `;
                while (tFrag.firstElementChild) frame.appendChild(tFrag.firstElementChild);
            }

            decorateNames();
            decorateBar();
            decorateGifts();

            const namesRowEl = document.getElementById('names-row');
            if (namesRowEl && !namesRowEl.dataset.xmasV2Obs) {
                namesRowEl.dataset.xmasV2Obs = '1';
                new MutationObserver(decorateNames).observe(namesRowEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
            }
            const barOuterEl = document.getElementById('bar-outer');
            if (barOuterEl && !barOuterEl.dataset.xmasV2Obs) {
                barOuterEl.dataset.xmasV2Obs = '1';
                new MutationObserver(decorateBar).observe(barOuterEl, { childList: true });
            }
            const giftsRowEl = document.getElementById('gifts-row');
            if (giftsRowEl && !giftsRowEl.dataset.xmasV2Obs) {
                giftsRowEl.dataset.xmasV2Obs = '1';
                new MutationObserver(decorateGifts).observe(giftsRowEl, { childList: true, subtree: true });
            }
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

        // 6b. HUD Activadores Urban Queens (Guirnalda de pino trasera + nieve/carámbanos + adornos + regalitos)
        if (type === 'activadores-urban') {
            const hud = document.getElementById('activadores-hud');
            if (!hud) return;

            // Guirnalda orgánica modular con agujas finas de pino y esferas 100% redondas (sin deformación)
            const buildOrganicBoughSvg = (cls, variantIdx) => {
                let needles = '';
                // Curva orgánica en arco suave
                const pts = [
                    [10, 44], [24, 34], [40, 27], [58, 24], [76, 26], [94, 32], [112, 38], [130, 32], [146, 27]
                ];
                pts.forEach(([x, y], i) => {
                    const ang = (i % 2 === 0) ? -1 : 1;
                    // Agujas oscuras de fondo en abanico
                    needles += `<g stroke="#0a381a" stroke-width="2.2" stroke-linecap="round">
                        <line x1="${x}" y1="${y}" x2="${x - 14}" y2="${y - 18}"/>
                        <line x1="${x}" y1="${y}" x2="${x - 4}" y2="${y - 22}"/>
                        <line x1="${x}" y1="${y}" x2="${x + 10}" y2="${y - 19}"/>
                        <line x1="${x}" y1="${y}" x2="${x - 12}" y2="${y + 18}"/>
                        <line x1="${x}" y1="${y}" x2="${x + 8}" y2="${y + 19}"/>
                    </g>`;
                    // Agujas verdes medias
                    needles += `<g stroke="#15803d" stroke-width="1.6" stroke-linecap="round">
                        <line x1="${x}" y1="${y}" x2="${x - 11}" y2="${y - 15}"/>
                        <line x1="${x}" y1="${y}" x2="${x + 2 * ang}" y2="${y - 19}"/>
                        <line x1="${x}" y1="${y}" x2="${x + 13}" y2="${y - 14}"/>
                        <line x1="${x}" y1="${y}" x2="${x - 9}" y2="${y + 15}"/>
                        <line x1="${x}" y1="${y}" x2="${x + 11}" y2="${y + 15}"/>
                    </g>`;
                    // Puntas luminosas y leve escarcha blanca
                    needles += `<g stroke="#22c55e" stroke-width="1.15" stroke-linecap="round" opacity="0.9">
                        <line x1="${x}" y1="${y}" x2="${x - 7}" y2="${y - 12}"/>
                        <line x1="${x}" y1="${y}" x2="${x + 7}" y2="${y - 11}"/>
                        <line x1="${x}" y1="${y}" x2="${x + 5}" y2="${y + 11}"/>
                    </g>`;
                    if (i % 2 === 0) {
                        needles += `<line x1="${x - 4}" y1="${y - 14}" x2="${x - 8}" y2="${y - 18}" stroke="#f1f5f9" stroke-width="1.1" stroke-linecap="round" opacity="0.72"/>`;
                    }
                });

                const baubleCol = variantIdx % 2 === 0 ? 'url(#xmasBaubleRed)' : 'url(#xmasBaubleGold)';
                const baubleCol2 = variantIdx % 2 === 0 ? 'url(#xmasBaubleGold)' : 'url(#xmasBaubleRed)';
                const d1 = variantIdx % 3 === 1 ? 'd2' : (variantIdx % 3 === 2 ? 'd3' : '');
                const d2 = variantIdx % 2 === 0 ? 'd2' : 'd3';

                return `
                    <svg class="xmas-act-bough ${cls}" viewBox="0 0 156 76" preserveAspectRatio="xMidYMid meet">
                        <path d="M4,46 Q42,20 78,26 Q114,42 152,26" fill="none" stroke="#082e13" stroke-width="4" stroke-linecap="round"/>
                        ${needles}
                        <!-- Cable suave de luces cálidas -->
                        <path d="M6,42 Q44,18 80,32 Q116,44 150,24" fill="none" stroke="rgba(15,23,42,0.5)" stroke-width="1"/>
                        <!-- Esferas 100% redondas -->
                        <circle cx="46" cy="34" r="6.8" fill="${baubleCol}" stroke="rgba(255,255,255,0.45)" stroke-width="0.6"/>
                        <ellipse cx="43.8" cy="31.8" rx="1.8" ry="1.1" fill="#ffffff" opacity="0.7" transform="rotate(-25 43.8 31.8)"/>
                        <circle cx="118" cy="34" r="6.2" fill="${baubleCol2}" stroke="rgba(255,255,255,0.45)" stroke-width="0.6"/>
                        <ellipse cx="116" cy="32" rx="1.6" ry="1" fill="#ffffff" opacity="0.7" transform="rotate(-25 116 32)"/>
                        <!-- Luces cálidas con halo -->
                        <circle class="xmas-pine-sparkle ${d1}" cx="24" cy="34" r="3.6" fill="#fff3b0" style="filter:drop-shadow(0 0 6px #ffd700)"/>
                        <circle class="xmas-pine-sparkle ${d2}" cx="78" cy="24" r="3.8" fill="#ff4d4d" style="filter:drop-shadow(0 0 6px #ef233c)"/>
                        <circle class="xmas-pine-sparkle ${d1}" cx="96" cy="38" r="3.4" fill="#4ade80" style="filter:drop-shadow(0 0 6px #22c55e)"/>
                        <circle class="xmas-pine-sparkle ${d2}" cx="140" cy="26" r="3.6" fill="#ffe066" style="filter:drop-shadow(0 0 6px #ffd700)"/>
                    </svg>
                `;
            };

            const buildEndSprigSvg = (cls) => `
                <svg class="xmas-act-bough ${cls}" viewBox="0 0 92 76" preserveAspectRatio="xMidYMid meet">
                    <path d="M88,36 Q52,32 14,44" fill="none" stroke="#082e13" stroke-width="3.6" stroke-linecap="round"/>
                    <g stroke="#0a381a" stroke-width="2.1" stroke-linecap="round">
                        <line x1="72" y1="35" x2="54" y2="14"/><line x1="72" y1="35" x2="50" y2="54"/>
                        <line x1="52" y1="36" x2="32" y2="16"/><line x1="52" y1="36" x2="28" y2="56"/>
                        <line x1="32" y1="40" x2="10" y2="24"/><line x1="32" y1="40" x2="8" y2="58"/>
                        <line x1="18" y1="43" x2="4" y2="42"/>
                    </g>
                    <g stroke="#15803d" stroke-width="1.5" stroke-linecap="round">
                        <line x1="72" y1="35" x2="58" y2="18"/><line x1="72" y1="35" x2="56" y2="50"/>
                        <line x1="52" y1="36" x2="36" y2="20"/><line x1="52" y1="36" x2="34" y2="52"/>
                        <line x1="32" y1="40" x2="15" y2="28"/><line x1="32" y1="40" x2="14" y2="54"/>
                    </g>
                    <g stroke="#22c55e" stroke-width="1.1" stroke-linecap="round" opacity="0.9">
                        <line x1="52" y1="36" x2="40" y2="24"/><line x1="32" y1="40" x2="20" y2="32"/>
                    </g>
                    <line x1="36" y1="24" x2="30" y2="18" stroke="#f1f5f9" stroke-width="1.1" stroke-linecap="round" opacity="0.75"/>
                    <circle cx="38" cy="44" r="6.4" fill="url(#xmasBaubleGold)" stroke="rgba(255,255,255,0.45)" stroke-width="0.6"/>
                    <ellipse cx="36" cy="42" rx="1.6" ry="1" fill="#ffffff" opacity="0.72" transform="rotate(-25 36 42)"/>
                    <circle class="xmas-pine-sparkle d2" cx="22" cy="36" r="3.4" fill="#ff4d4d" style="filter:drop-shadow(0 0 6px #ef233c)"/>
                    <circle class="xmas-pine-sparkle" cx="62" cy="28" r="3.4" fill="#fff3b0" style="filter:drop-shadow(0 0 6px #ffd700)"/>
                </svg>
            `;

            const buildBackdropGarland = (cardCount) => {
                const track = document.createElement('div');
                track.className = 'xmas-deco xmas-act-garland-track';
                const count = Math.max(2, cardCount);
                let html = buildEndSprigSvg('end-left');
                for (let i = 0; i < count; i++) {
                    html += buildOrganicBoughSvg('', i);
                }
                html += buildEndSprigSvg('end-right');
                track.innerHTML = html;
                return track;
            };

            const cardSnowSVG = (idx) => {
                const gradId = idx % 2 === 0 ? 'xmasActSnowA' : 'xmasActSnowB';
                const iceId = idx % 2 === 0 ? 'xmasActIceA' : 'xmasActIceB';
                const topCurve = idx % 2 === 0
                    ? 'M2,16 C8,4 28,2 48,6 C62,9 70,8 84,5 C104,2 122,5 128,16 C125,21 118,19 111,21 C102,23 95,18 85,20 C70,22 52,21 38,19 C28,17 22,22 14,20 C8,19 4,21 2,16 Z'
                    : 'M2,16 C9,5 24,3 44,5 C60,7 74,9 92,5 C108,2 122,4 128,16 C124,20 116,22 108,20 C98,18 88,22 76,20 C62,18 46,23 32,20 C22,18 14,21 6,19 Z';
                const icicles = idx % 2 === 0
                    ? 'M10,18 L12.5,33 L15,18 L18.5,26 L21,18 Z M107,18 L109.5,27 L112,18 L115,34 L118,18 Z'
                    : 'M12,18 L14.5,29 L17,18 L21,24 L23,18 Z M104,18 L107,33 L110,18 L114,26 L117,18 Z';
                return `
                    <svg class="xmas-deco xmas-act-card-snow" viewBox="0 0 130 38" preserveAspectRatio="none">
                        <defs>
                            <linearGradient id="${gradId}" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stop-color="#ffffff"/>
                                <stop offset="68%" stop-color="#f1f5f9"/>
                                <stop offset="100%" stop-color="#bfdbfe"/>
                            </linearGradient>
                            <linearGradient id="${iceId}" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
                                <stop offset="55%" stop-color="#dbeafe" stop-opacity="0.82"/>
                                <stop offset="100%" stop-color="#93c5fd" stop-opacity="0.55"/>
                            </linearGradient>
                        </defs>
                        <path d="${icicles}" fill="url(#${iceId})"/>
                        <path d="${topCurve}" fill="url(#${gradId})"/>
                    </svg>
                `;
            };

            const leaderStarSVG = `<svg class="xmas-deco xmas-act-leader-star" viewBox="0 0 32 30"><use href="#xmas-v2-star"/></svg>`;

            const cardSparklesSVG = `
                <svg class="xmas-deco xmas-act-card-sparkles" viewBox="0 0 126 110" preserveAspectRatio="none">
                    <g fill="#ffffff" opacity="0.65">
                        <circle cx="14" cy="56" r="1.4"/>
                        <circle cx="24" cy="96" r="1.6"/>
                        <circle cx="112" cy="58" r="1.4"/>
                        <circle cx="96" cy="98" r="1.3"/>
                        <path d="M16,74 L17.4,77.6 L21,79 L17.4,80.4 L16,84 L14.6,80.4 L11,79 L14.6,77.6 Z"/>
                        <path d="M108,78 L109.2,81 L112.2,82.2 L109.2,83.4 L108,86.4 L106.8,83.4 L103.8,82.2 L106.8,81 Z" fill="#fff3b0"/>
                    </g>
                    <g stroke="#e2e8f0" stroke-width="1" stroke-linecap="round" opacity="0.55">
                        <line x1="12" y1="64" x2="20" y2="64"/>
                        <line x1="16" y1="60" x2="16" y2="68"/>
                        <line x1="13" y1="61" x2="19" y2="67"/>
                        <line x1="19" y1="61" x2="13" y2="67"/>
                    </g>
                </svg>
            `;

            const bottomGiftsSVG = (variant) => variant === 'double'
                ? `
                    <svg class="xmas-deco xmas-act-bottom-gifts" viewBox="0 0 38 28">
                        <rect x="2" y="13" width="13" height="12" rx="1.8" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.8"/>
                        <rect x="7" y="13" width="3" height="12" fill="#d97706"/>
                        <rect x="2" y="17.5" width="13" height="2.6" fill="#d97706"/>
                        <rect x="16" y="7" width="19" height="18" rx="2.2" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.9"/>
                        <rect x="15" y="4.5" width="21" height="4.5" rx="1.4" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.8"/>
                        <rect x="23.5" y="4.5" width="4" height="20.5" fill="#ffd700"/>
                        <path d="M25.5,4.5 C21,0 17,2.5 20.5,4.5 Z M25.5,4.5 C30,0 34,2.5 30.5,4.5 Z" fill="#ffd700"/>
                    </svg>
                  `
                : `
                    <svg class="xmas-deco xmas-act-bottom-gifts" viewBox="0 0 38 28">
                        <rect x="15" y="7" width="19" height="18" rx="2.2" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.9"/>
                        <rect x="14" y="4.5" width="21" height="4.5" rx="1.4" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.8"/>
                        <rect x="22.5" y="4.5" width="4" height="20.5" fill="#ffd700"/>
                        <path d="M24.5,4.5 C20,0 16,2.5 19.5,4.5 Z M24.5,4.5 C29,0 33,2.5 29.5,4.5 Z" fill="#ffd700"/>
                    </svg>
                  `;

            const decorateUrbanCards = () => {
                const cards = hud.querySelectorAll('.dancer-card');
                const existingBg = hud.querySelector('.xmas-act-garland-track');
                if (cards.length > 0 && (!existingBg || Number(existingBg.dataset.cardCount) !== cards.length)) {
                    if (existingBg) existingBg.remove();
                    const g = buildBackdropGarland(cards.length);
                    g.dataset.cardCount = String(cards.length);
                    hud.prepend(g);
                } else if (cards.length === 0 && existingBg) {
                    existingBg.remove();
                }

                cards.forEach((card, idx) => {
                    if (card.dataset.xmasActDecorated === '1') return;
                    card.dataset.xmasActDecorated = '1';

                    const fragDiv = document.createElement('div');
                    fragDiv.innerHTML = cardSnowSVG(idx) + cardSparklesSVG + '<div class="xmas-deco xmas-act-leader-sheen"></div>' + leaderStarSVG + bottomGiftsSVG(idx % 2 === 0 ? 'double' : 'single');
                    while (fragDiv.firstElementChild) card.appendChild(fragDiv.firstElementChild);

                    const giftBox = card.querySelector('.gift-floating-box');
                    if (giftBox) {
                        const mod = idx % 5;
                        const ornDiv = document.createElement('div');
                        if (mod === 0) {
                            // Gorro de Santa inclinado encima del regalo
                            ornDiv.innerHTML = `
                                <svg class="xmas-deco xmas-act-gift-hat" viewBox="0 0 120 75">
                                    <path d="M24,52 C28,20 54,5 80,10 C100,14 110,30 112,48 C98,38 82,36 68,46 Z" fill="url(#xmasHatRed)"/>
                                    <circle cx="109" cy="49" r="11" fill="url(#xmasFurWhite)"/>
                                    <path d="M16,52 C16,42 34,39 58,40 C80,41 95,46 96,55 C96,63 78,66 56,65 C32,64 16,60 16,52 Z" fill="url(#xmasFurWhite)"/>
                                </svg>
                            `;
                        } else if (mod === 1) {
                            // Moño rojo con acebo + bastón de caramelo
                            ornDiv.innerHTML = `
                                <svg class="xmas-deco xmas-act-gift-base-orn" viewBox="0 0 60 32">
                                    <path d="M16,14 C8,8 4,12 6,18 C12,18 16,17 22,16 Z M44,14 C52,8 56,12 54,18 C48,18 44,17 38,16 Z" fill="#15803d"/>
                                    <path d="M30,13 L22,29 L28,25 L30,18 L32,25 L38,29 Z" fill="#b91c1c"/>
                                    <path d="M30,13 C22,5 14,8 16,15 C19,19 26,16 30,14 Z" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.7"/>
                                    <path d="M30,13 C38,5 46,8 44,15 C41,19 34,16 30,14 Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.7"/>
                                    <circle cx="30" cy="14" r="3.4" fill="#991b1b"/>
                                </svg>
                                <svg class="xmas-deco xmas-act-gift-side-orn" viewBox="0 0 26 38"><use href="#xmas-candy-cane"/></svg>
                            `;
                        } else if (mod === 2) {
                            // Esferas rojas y doradas abrazando el regalo
                            ornDiv.innerHTML = `
                                <svg class="xmas-deco xmas-act-gift-base-orn" viewBox="0 0 60 30">
                                    <circle cx="14" cy="14" r="6.5" fill="url(#xmasBaubleRed)" stroke="rgba(255,255,255,0.4)" stroke-width="0.6"/>
                                    <circle cx="46" cy="15" r="7" fill="url(#xmasBaubleGold)" stroke="rgba(255,255,255,0.4)" stroke-width="0.6"/>
                                    <circle cx="23" cy="21" r="4.5" fill="url(#xmasBaubleRed)"/>
                                    <circle cx="38" cy="21" r="4" fill="url(#xmasBaubleGold)"/>
                                </svg>
                            `;
                        } else if (mod === 3) {
                            // Gorro de Santa centrado + regalito al costado
                            ornDiv.innerHTML = `
                                <svg class="xmas-deco xmas-act-gift-hat centered" viewBox="0 0 120 75">
                                    <path d="M24,52 C28,20 54,5 80,10 C100,14 110,30 112,48 C98,38 82,36 68,46 Z" fill="url(#xmasHatRed)"/>
                                    <circle cx="109" cy="49" r="11" fill="url(#xmasFurWhite)"/>
                                    <path d="M16,52 C16,42 34,39 58,40 C80,41 95,46 96,55 C96,63 78,66 56,65 C32,64 16,60 16,52 Z" fill="url(#xmasFurWhite)"/>
                                </svg>
                                <svg class="xmas-deco xmas-act-gift-side-orn" viewBox="0 0 28 28">
                                    <rect x="3" y="9" width="22" height="16" rx="2.5" fill="#dc2626" stroke="#7f1d1d" stroke-width="1"/>
                                    <rect x="2" y="6" width="24" height="5" rx="1.5" fill="#ef4444"/>
                                    <rect x="12" y="6" width="4" height="19" fill="#ffd700"/>
                                </svg>
                            `;
                        } else {
                            // Par de campanitas doradas con moño y hojas de acebo
                            ornDiv.innerHTML = `
                                <svg class="xmas-deco xmas-act-gift-base-orn" viewBox="0 0 60 34">
                                    <path d="M14,14 C6,10 3,15 6,20 C12,20 18,18 24,16 Z M46,14 C54,10 57,15 54,20 C48,20 42,18 36,16 Z" fill="#15803d"/>
                                    <g transform="translate(15,10) rotate(-14)">
                                        <path d="M9,2 C5,2 3,6 2,12 L0,16 L18,16 L16,12 C15,6 13,2 9,2 Z" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="0.9"/>
                                        <circle cx="9" cy="17.5" r="2.2" fill="#d97706"/>
                                    </g>
                                    <g transform="translate(27,11) rotate(14)">
                                        <path d="M9,2 C5,2 3,6 2,12 L0,16 L18,16 L16,12 C15,6 13,2 9,2 Z" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="0.9"/>
                                        <circle cx="9" cy="17.5" r="2.2" fill="#d97706"/>
                                    </g>
                                    <circle cx="30" cy="12" r="3.5" fill="#dc2626" stroke="#fecaca" stroke-width="0.6"/>
                                </svg>
                            `;
                        }
                        while (ornDiv.firstElementChild) giftBox.appendChild(ornDiv.firstElementChild);
                    }
                });
            };

            decorateUrbanCards();
            if (!hud.dataset.xmasUrbanObs) {
                hud.dataset.xmasUrbanObs = '1';
                new MutationObserver(decorateUrbanCards).observe(hud, { childList: true });
            }
            return;
        }

        // 6c. Podio (Cristal translúcido + guirnalda orgánica de pino + nieve 3D + brillo dorado al llegar a meta)
        if (type === 'podio') {
            const widget = document.querySelector('.conociendo-widget');
            const card = document.querySelector('.card-body');
            if (!widget || !card || card.dataset.xmasPodio === '1') return;
            card.dataset.xmasPodio = '1';

            // 1. Guirnalda orgánica de pino con esferas 100% redondas detrás del techo
            const buildPodioBough = (idx) => {
                let needles = '';
                const pts = [[10, 44], [26, 33], [44, 26], [64, 24], [84, 28], [104, 34], [124, 30], [144, 26]];
                pts.forEach(([x, y], i) => {
                    const ang = (i % 2 === 0) ? -1 : 1;
                    needles += `<g stroke="#0a381a" stroke-width="2.2" stroke-linecap="round">
                        <line x1="${x}" y1="${y}" x2="${x - 14}" y2="${y - 18}"/><line x1="${x}" y1="${y}" x2="${x - 4}" y2="${y - 22}"/>
                        <line x1="${x}" y1="${y}" x2="${x + 10}" y2="${y - 19}"/><line x1="${x}" y1="${y}" x2="${x - 11}" y2="${y + 18}"/>
                        <line x1="${x}" y1="${y}" x2="${x + 9}" y2="${y + 18}"/>
                    </g>`;
                    needles += `<g stroke="#15803d" stroke-width="1.6" stroke-linecap="round">
                        <line x1="${x}" y1="${y}" x2="${x - 11}" y2="${y - 15}"/><line x1="${x}" y1="${y}" x2="${x + 2 * ang}" y2="${y - 19}"/>
                        <line x1="${x}" y1="${y}" x2="${x + 13}" y2="${y - 14}"/><line x1="${x}" y1="${y}" x2="${x - 8}" y2="${y + 15}"/>
                    </g>`;
                    needles += `<g stroke="#22c55e" stroke-width="1.15" stroke-linecap="round" opacity="0.9">
                        <line x1="${x}" y1="${y}" x2="${x - 7}" y2="${y - 12}"/><line x1="${x}" y1="${y}" x2="${x + 7}" y2="${y - 11}"/>
                    </g>`;
                    if (i % 2 === 0) {
                        needles += `<line x1="${x - 4}" y1="${y - 14}" x2="${x - 8}" y2="${y - 18}" stroke="#f1f5f9" stroke-width="1.1" stroke-linecap="round" opacity="0.72"/>`;
                    }
                });
                const b1 = idx % 2 === 0 ? 'url(#xmasBaubleRed)' : 'url(#xmasBaubleGold)';
                const b2 = idx % 2 === 0 ? 'url(#xmasBaubleGold)' : 'url(#xmasBaubleRed)';
                const d1 = idx % 2 === 0 ? '' : 'd2';
                const d2 = idx % 2 === 0 ? 'd2' : 'd3';
                return `
                    <svg class="xmas-act-bough" viewBox="0 0 156 76" preserveAspectRatio="xMidYMid meet">
                        <path d="M4,46 Q42,20 78,26 Q114,40 152,26" fill="none" stroke="#082e13" stroke-width="4" stroke-linecap="round"/>
                        ${needles}
                        <circle cx="48" cy="34" r="6.8" fill="${b1}" stroke="rgba(255,255,255,0.45)" stroke-width="0.6"/>
                        <ellipse cx="45.8" cy="31.8" rx="1.8" ry="1.1" fill="#ffffff" opacity="0.7" transform="rotate(-25 45.8 31.8)"/>
                        <circle cx="116" cy="34" r="6.2" fill="${b2}" stroke="rgba(255,255,255,0.45)" stroke-width="0.6"/>
                        <ellipse cx="114" cy="32" rx="1.6" ry="1" fill="#ffffff" opacity="0.7" transform="rotate(-25 114 32)"/>
                        <circle class="xmas-pine-sparkle ${d1}" cx="24" cy="34" r="3.6" fill="#fff3b0" style="filter:drop-shadow(0 0 6px #ffd700)"/>
                        <circle class="xmas-pine-sparkle ${d2}" cx="78" cy="24" r="3.8" fill="#ff4d4d" style="filter:drop-shadow(0 0 6px #ef233c)"/>
                        <circle class="xmas-pine-sparkle ${d1}" cx="138" cy="26" r="3.6" fill="#ffe066" style="filter:drop-shadow(0 0 6px #ffd700)"/>
                    </svg>
                `;
            };
            const endSprig = (cls) => `
                <svg class="xmas-act-bough ${cls}" viewBox="0 0 92 76" preserveAspectRatio="xMidYMid meet">
                    <path d="M88,36 Q52,32 14,44" fill="none" stroke="#082e13" stroke-width="3.6" stroke-linecap="round"/>
                    <g stroke="#0a381a" stroke-width="2.1" stroke-linecap="round">
                        <line x1="72" y1="35" x2="54" y2="14"/><line x1="72" y1="35" x2="50" y2="54"/>
                        <line x1="52" y1="36" x2="32" y2="16"/><line x1="52" y1="36" x2="28" y2="56"/>
                        <line x1="32" y1="40" x2="10" y2="24"/><line x1="32" y1="40" x2="8" y2="58"/>
                    </g>
                    <g stroke="#15803d" stroke-width="1.5" stroke-linecap="round">
                        <line x1="72" y1="35" x2="58" y2="18"/><line x1="52" y1="36" x2="36" y2="20"/>
                        <line x1="32" y1="40" x2="15" y2="28"/><line x1="32" y1="40" x2="14" y2="54"/>
                    </g>
                    <circle cx="38" cy="44" r="6.4" fill="url(#xmasBaubleGold)" stroke="rgba(255,255,255,0.45)" stroke-width="0.6"/>
                    <circle class="xmas-pine-sparkle d2" cx="22" cy="36" r="3.4" fill="#ff4d4d" style="filter:drop-shadow(0 0 6px #ef233c)"/>
                    <circle class="xmas-pine-sparkle" cx="62" cy="28" r="3.4" fill="#fff3b0" style="filter:drop-shadow(0 0 6px #ffd700)"/>
                </svg>
            `;
            const garland = document.createElement('div');
            garland.className = 'xmas-deco xmas-podio-garland';
            garland.innerHTML = endSprig('end-left') + buildPodioBough(0) + buildPodioBough(1) + buildPodioBough(2) + endSprig('end-right');
            widget.prepend(garland);

            // 2. Nieve 3D + destellos internos + destello dorado de meta + regalitos y campanitas inferiores
            const cardDeco = document.createElement('div');
            cardDeco.innerHTML = `
                <svg class="xmas-deco xmas-podio-snow" viewBox="0 0 480 38" preserveAspectRatio="none">
                    <defs>
                        <linearGradient id="xmasPodioSnowGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stop-color="#ffffff"/>
                            <stop offset="68%" stop-color="#f1f5f9"/>
                            <stop offset="100%" stop-color="#bfdbfe"/>
                        </linearGradient>
                        <linearGradient id="xmasPodioIceGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
                            <stop offset="55%" stop-color="#dbeafe" stop-opacity="0.82"/>
                            <stop offset="100%" stop-color="#93c5fd" stop-opacity="0.55"/>
                        </linearGradient>
                    </defs>
                    <path d="M18,17 L22,34 L26,17 L32,27 L36,17 Z M132,17 L135,28 L139,17 Z M342,17 L346,29 L350,17 Z M442,17 L446,27 L450,17 L455,35 L460,17 Z" fill="url(#xmasPodioIceGrad)"/>
                    <path d="M4,16 C16,4 64,2 118,6 C172,10 212,4 240,7 C268,4 308,10 362,6 C416,2 464,4 476,16 C470,22 452,18 434,21 C410,23 386,16 356,19 C322,22 282,17 240,19 C198,17 158,22 124,19 C94,16 70,23 46,21 C28,18 10,22 4,16 Z" fill="url(#xmasPodioSnowGrad)"/>
                </svg>
                <svg class="xmas-deco xmas-podio-sparkles" viewBox="0 0 480 190" preserveAspectRatio="none">
                    <g fill="#ffffff" opacity="0.55">
                        <circle cx="28" cy="68" r="1.6"/>
                        <circle cx="46" cy="118" r="1.4"/>
                        <circle cx="448" cy="72" r="1.6"/>
                        <circle cx="430" cy="120" r="1.5"/>
                        <path d="M36,92 L37.8,96.2 L42,98 L37.8,99.8 L36,104 L34.2,99.8 L30,98 L34.2,96.2 Z"/>
                        <path d="M442,96 L443.8,100.2 L448,102 L443.8,103.8 L442,108 L440.2,103.8 L436,102 L440.2,100.2 Z" fill="#fff3b0"/>
                    </g>
                    <g stroke="#e2e8f0" stroke-width="1" stroke-linecap="round" opacity="0.5">
                        <line x1="22" y1="80" x2="30" y2="80"/><line x1="26" y1="76" x2="26" y2="84"/>
                        <line x1="450" y1="84" x2="458" y2="84"/><line x1="454" y1="80" x2="454" y2="88"/>
                    </g>
                </svg>
                <div class="xmas-deco xmas-podio-sheen"></div>
                <svg class="xmas-deco xmas-podio-bottom-gifts" viewBox="0 0 42 30">
                    <rect x="2" y="14" width="14" height="13" rx="2" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.9"/>
                    <rect x="7.5" y="14" width="3" height="13" fill="#d97706"/>
                    <rect x="2" y="19" width="14" height="2.8" fill="#d97706"/>
                    <rect x="17" y="7" width="21" height="20" rx="2.4" fill="#dc2626" stroke="#7f1d1d" stroke-width="1"/>
                    <rect x="16" y="4.5" width="23" height="5" rx="1.5" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.9"/>
                    <rect x="25.5" y="4.5" width="4.2" height="22.5" fill="#ffd700"/>
                    <path d="M27.6,4.5 C22.5,0 18,2.5 22,4.5 Z M27.6,4.5 C32.7,0 37.2,2.5 33.2,4.5 Z" fill="#ffd700"/>
                </svg>
                <svg class="xmas-deco xmas-podio-bottom-bow" viewBox="0 0 44 36">
                    <path d="M12,14 C5,10 2,14 5,19 C11,19 16,18 20,16 Z M32,14 C39,10 42,14 39,19 C33,19 28,18 24,16 Z" fill="#15803d"/>
                    <g transform="translate(8,12) rotate(-14)">
                        <path d="M9,2 C5,2 3,6 2,12 L0,16 L18,16 L16,12 C15,6 13,2 9,2 Z" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="0.9"/>
                        <circle cx="9" cy="17.5" r="2.2" fill="#d97706"/>
                    </g>
                    <g transform="translate(20,13) rotate(14)">
                        <path d="M9,2 C5,2 3,6 2,12 L0,16 L18,16 L16,12 C15,6 13,2 9,2 Z" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="0.9"/>
                        <circle cx="9" cy="17.5" r="2.2" fill="#d97706"/>
                    </g>
                    <circle cx="22" cy="14" r="3.6" fill="#dc2626" stroke="#fecaca" stroke-width="0.7"/>
                </svg>
            `;
            while (cardDeco.firstElementChild) card.appendChild(cardDeco.firstElementChild);

            // 3. Gorro de Santa + estrella dorada en el encabezado del nombre de la Queen
            const nameHeader = card.querySelector('.queen-name-header');
            if (nameHeader) {
                const nDeco = document.createElement('div');
                nDeco.innerHTML = `
                    <svg class="xmas-deco xmas-podio-hat" viewBox="0 0 120 75">
                        <path d="M24,52 C28,20 54,5 80,10 C100,14 110,30 112,48 C98,38 82,36 68,46 Z" fill="url(#xmasHatRed)"/>
                        <circle cx="109" cy="49" r="11" fill="url(#xmasFurWhite)"/>
                        <path d="M16,52 C16,42 34,39 58,40 C80,41 95,46 96,55 C96,63 78,66 56,65 C32,64 16,60 16,52 Z" fill="url(#xmasFurWhite)"/>
                    </svg>
                    <svg class="xmas-deco xmas-podio-star" viewBox="0 0 32 30"><use href="#xmas-v2-star"/></svg>
                `;
                while (nDeco.firstElementChild) nameHeader.appendChild(nDeco.firstElementChild);
            }
            return;
        }

        // 6d. HUD Activadores Cosmic (Guirnalda orgánica + nieve fina 3D + adornos en regalos + cristal dorado en líder)
        if (type === 'activadores-cosmic') {
            const hud = document.getElementById('activadores-hud');
            if (!hud) return;

            const buildCosmicBough = (idx) => {
                let needles = '';
                const pts = [[10, 44], [26, 33], [44, 26], [64, 24], [84, 28], [104, 34], [124, 30], [144, 26]];
                pts.forEach(([x, y], i) => {
                    const ang = (i % 2 === 0) ? -1 : 1;
                    needles += `<g stroke="#0a381a" stroke-width="2.2" stroke-linecap="round">
                        <line x1="${x}" y1="${y}" x2="${x - 14}" y2="${y - 18}"/><line x1="${x}" y1="${y}" x2="${x - 4}" y2="${y - 22}"/>
                        <line x1="${x}" y1="${y}" x2="${x + 10}" y2="${y - 19}"/><line x1="${x}" y1="${y}" x2="${x - 11}" y2="${y + 18}"/>
                        <line x1="${x}" y1="${y}" x2="${x + 9}" y2="${y + 18}"/>
                    </g>`;
                    needles += `<g stroke="#15803d" stroke-width="1.6" stroke-linecap="round">
                        <line x1="${x}" y1="${y}" x2="${x - 11}" y2="${y - 15}"/><line x1="${x}" y1="${y}" x2="${x + 2 * ang}" y2="${y - 19}"/>
                        <line x1="${x}" y1="${y}" x2="${x + 13}" y2="${y - 14}"/><line x1="${x}" y1="${y}" x2="${x - 8}" y2="${y + 15}"/>
                    </g>`;
                    needles += `<g stroke="#22c55e" stroke-width="1.15" stroke-linecap="round" opacity="0.9">
                        <line x1="${x}" y1="${y}" x2="${x - 7}" y2="${y - 12}"/><line x1="${x}" y1="${y}" x2="${x + 7}" y2="${y - 11}"/>
                    </g>`;
                    if (i % 2 === 0) {
                        needles += `<line x1="${x - 4}" y1="${y - 14}" x2="${x - 8}" y2="${y - 18}" stroke="#f1f5f9" stroke-width="1.1" stroke-linecap="round" opacity="0.72"/>`;
                    }
                });
                const b1 = idx % 2 === 0 ? 'url(#xmasBaubleRed)' : 'url(#xmasBaubleGold)';
                const b2 = idx % 2 === 0 ? 'url(#xmasBaubleGold)' : 'url(#xmasBaubleRed)';
                const d1 = idx % 3 === 1 ? 'd2' : (idx % 3 === 2 ? 'd3' : '');
                const d2 = idx % 2 === 0 ? 'd2' : 'd3';
                return `
                    <svg class="xmas-act-bough" viewBox="0 0 156 76" preserveAspectRatio="xMidYMid meet">
                        <path d="M4,46 Q42,20 78,26 Q114,42 152,26" fill="none" stroke="#082e13" stroke-width="4" stroke-linecap="round"/>
                        ${needles}
                        <circle cx="46" cy="34" r="6.8" fill="${b1}" stroke="rgba(255,255,255,0.45)" stroke-width="0.6"/>
                        <ellipse cx="43.8" cy="31.8" rx="1.8" ry="1.1" fill="#ffffff" opacity="0.7" transform="rotate(-25 43.8 31.8)"/>
                        <circle cx="118" cy="34" r="6.2" fill="${b2}" stroke="rgba(255,255,255,0.45)" stroke-width="0.6"/>
                        <circle class="xmas-pine-sparkle ${d1}" cx="24" cy="34" r="3.6" fill="#fff3b0" style="filter:drop-shadow(0 0 6px #ffd700)"/>
                        <circle class="xmas-pine-sparkle ${d2}" cx="78" cy="24" r="3.8" fill="#ff4d4d" style="filter:drop-shadow(0 0 6px #ef233c)"/>
                        <circle class="xmas-pine-sparkle ${d1}" cx="140" cy="26" r="3.6" fill="#ffe066" style="filter:drop-shadow(0 0 6px #ffd700)"/>
                    </svg>
                `;
            };

            const endSprig = (cls) => `
                <svg class="xmas-act-bough ${cls}" viewBox="0 0 92 76" preserveAspectRatio="xMidYMid meet">
                    <path d="M88,36 Q52,32 14,44" fill="none" stroke="#082e13" stroke-width="3.6" stroke-linecap="round"/>
                    <g stroke="#0a381a" stroke-width="2.1" stroke-linecap="round">
                        <line x1="72" y1="35" x2="54" y2="14"/><line x1="72" y1="35" x2="50" y2="54"/>
                        <line x1="52" y1="36" x2="32" y2="16"/><line x1="52" y1="36" x2="28" y2="56"/>
                        <line x1="32" y1="40" x2="10" y2="24"/><line x1="32" y1="40" x2="8" y2="58"/>
                    </g>
                    <g stroke="#15803d" stroke-width="1.5" stroke-linecap="round">
                        <line x1="72" y1="35" x2="58" y2="18"/><line x1="52" y1="36" x2="36" y2="20"/>
                        <line x1="32" y1="40" x2="15" y2="28"/><line x1="32" y1="40" x2="14" y2="54"/>
                    </g>
                    <circle cx="38" cy="44" r="6.4" fill="url(#xmasBaubleGold)" stroke="rgba(255,255,255,0.45)" stroke-width="0.6"/>
                    <circle class="xmas-pine-sparkle d2" cx="22" cy="36" r="3.4" fill="#ff4d4d" style="filter:drop-shadow(0 0 6px #ef233c)"/>
                    <circle class="xmas-pine-sparkle" cx="62" cy="28" r="3.4" fill="#fff3b0" style="filter:drop-shadow(0 0 6px #ffd700)"/>
                </svg>
            `;

            const cosmicSnowSVG = (idx) => {
                const gId = idx % 2 === 0 ? 'xmasCosSnowA' : 'xmasCosSnowB';
                const iId = idx % 2 === 0 ? 'xmasCosIceA' : 'xmasCosIceB';
                return `
                    <svg class="xmas-deco xmas-cosmic-snow" viewBox="0 0 120 26" preserveAspectRatio="none">
                        <defs>
                            <linearGradient id="${gId}" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stop-color="#ffffff"/>
                                <stop offset="70%" stop-color="#f1f5f9"/>
                                <stop offset="100%" stop-color="#bfdbfe"/>
                            </linearGradient>
                            <linearGradient id="${iId}" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stop-color="#ffffff" stop-opacity="0.92"/>
                                <stop offset="100%" stop-color="#93c5fd" stop-opacity="0.55"/>
                            </linearGradient>
                        </defs>
                        <path d="M8,12 L10.5,24 L13,12 Z M106,12 L108.5,24 L111,12 Z" fill="url(#${iId})"/>
                        <path d="M2,11 C8,3 26,2 44,5 C56,7 64,7 76,5 C94,2 112,3 118,11 C114,15 104,13 94,14 C80,15 68,12 60,13 C52,12 40,15 26,14 C16,13 6,15 2,11 Z" fill="url(#${gId})"/>
                    </svg>
                `;
            };

            const cosmicGiftMiniSVG = `
                <svg class="xmas-deco xmas-cosmic-bottom-gifts" viewBox="0 0 28 24">
                    <rect x="4" y="6" width="19" height="16" rx="2.2" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.9"/>
                    <rect x="3" y="4" width="21" height="4.2" rx="1.2" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.8"/>
                    <rect x="11.5" y="4" width="4" height="18" fill="#ffd700"/>
                    <path d="M13.5,4 C9.5,0 6,2 9.5,4 Z M13.5,4 C17.5,0 21,2 17.5,4 Z" fill="#ffd700"/>
                </svg>
            `;

            const leaderStarSVG = `<svg class="xmas-deco xmas-cosmic-leader-star" viewBox="0 0 32 30"><use href="#xmas-v2-star"/></svg>`;

            const decorateCosmicCards = () => {
                const cards = hud.querySelectorAll('.dancer-card');
                const existingBg = hud.querySelector('.xmas-act-garland-track');
                if (cards.length > 0 && (!existingBg || Number(existingBg.dataset.cardCount) !== cards.length)) {
                    if (existingBg) existingBg.remove();
                    const track = document.createElement('div');
                    track.className = 'xmas-deco xmas-act-garland-track';
                    track.dataset.cardCount = String(cards.length);
                    let html = endSprig('end-left');
                    for (let i = 0; i < Math.max(2, cards.length); i++) html += buildCosmicBough(i);
                    html += endSprig('end-right');
                    track.innerHTML = html;
                    hud.prepend(track);
                } else if (cards.length === 0 && existingBg) {
                    existingBg.remove();
                }

                cards.forEach((card, idx) => {
                    if (card.dataset.xmasCosmicDecorated === '1') return;
                    card.dataset.xmasCosmicDecorated = '1';

                    const frag = document.createElement('div');
                    frag.innerHTML = cosmicSnowSVG(idx) + leaderStarSVG + cosmicGiftMiniSVG;
                    while (frag.firstElementChild) card.appendChild(frag.firstElementChild);

                    const giftBox = card.querySelector('.gift-floating-box');
                    if (giftBox) {
                        const mod = idx % 5;
                        const ornDiv = document.createElement('div');
                        if (mod === 0 || mod === 3) {
                            ornDiv.innerHTML = `
                                <svg class="xmas-deco xmas-act-gift-hat" viewBox="0 0 120 75">
                                    <path d="M24,52 C28,20 54,5 80,10 C100,14 110,30 112,48 C98,38 82,36 68,46 Z" fill="url(#xmasHatRed)"/>
                                    <circle cx="109" cy="49" r="11" fill="url(#xmasFurWhite)"/>
                                    <path d="M16,52 C16,42 34,39 58,40 C80,41 95,46 96,55 C96,63 78,66 56,65 C32,64 16,60 16,52 Z" fill="url(#xmasFurWhite)"/>
                                </svg>
                            `;
                        } else if (mod === 1) {
                            ornDiv.innerHTML = `<svg class="xmas-deco xmas-act-gift-side-orn" viewBox="0 0 26 38"><use href="#xmas-candy-cane"/></svg>`;
                        } else if (mod === 2) {
                            ornDiv.innerHTML = `
                                <svg class="xmas-deco xmas-act-gift-base-orn" viewBox="0 0 60 30">
                                    <circle cx="14" cy="14" r="5.5" fill="url(#xmasBaubleRed)" stroke="rgba(255,255,255,0.4)" stroke-width="0.6"/>
                                    <circle cx="46" cy="14" r="6" fill="url(#xmasBaubleGold)" stroke="rgba(255,255,255,0.4)" stroke-width="0.6"/>
                                </svg>
                            `;
                        } else {
                            ornDiv.innerHTML = `
                                <svg class="xmas-deco xmas-act-gift-base-orn" viewBox="0 0 60 34">
                                    <g transform="translate(16,10) rotate(-14)">
                                        <path d="M9,2 C5,2 3,6 2,12 L0,16 L18,16 L16,12 C15,6 13,2 9,2 Z" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="0.9"/>
                                        <circle cx="9" cy="17.5" r="2.2" fill="#d97706"/>
                                    </g>
                                    <g transform="translate(26,11) rotate(14)">
                                        <path d="M9,2 C5,2 3,6 2,12 L0,16 L18,16 L16,12 C15,6 13,2 9,2 Z" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="0.9"/>
                                        <circle cx="9" cy="17.5" r="2.2" fill="#d97706"/>
                                    </g>
                                    <circle cx="30" cy="12" r="3.2" fill="#dc2626"/>
                                </svg>
                            `;
                        }
                        while (ornDiv.firstElementChild) giftBox.appendChild(ornDiv.firstElementChild);
                    }
                });
            };

            decorateCosmicCards();
            if (!hud.dataset.xmasCosmicObs) {
                hud.dataset.xmasCosmicObs = '1';
                new MutationObserver(decorateCosmicCards).observe(hud, { childList: true });
            }
            return;
        }

        // 6e. El Clásico (batalla-futbol.html — Guirnalda orgánica en reloj + nieve 3D en tarjetas + campanas/regalitos)
        if (type === 'clasico') {
            const header = document.getElementById('header') || document.querySelector('.timer-header');
            if (header && header.dataset.xmasClasico !== '1') {
                header.dataset.xmasClasico = '1';
                const g = buildOrganicRoofGarland(2);
                g.className = 'xmas-deco xmas-clasico-header-garland';
                header.prepend(g);
                const hDeco = document.createElement('div');
                hDeco.innerHTML = `
                    <svg class="xmas-deco xmas-clasico-header-snow" viewBox="0 0 340 30" preserveAspectRatio="none">
                        <defs>
                            <linearGradient id="xmasClaSnow" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stop-color="#ffffff"/>
                                <stop offset="70%" stop-color="#f1f5f9"/>
                                <stop offset="100%" stop-color="#bfdbfe"/>
                            </linearGradient>
                            <linearGradient id="xmasClaIce" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
                                <stop offset="100%" stop-color="#93c5fd" stop-opacity="0.55"/>
                            </linearGradient>
                        </defs>
                        <path d="M18,14 L21,28 L24,14 Z M314,14 L317,28 L320,14 Z" fill="url(#xmasClaIce)"/>
                        <path d="M4,14 C16,4 62,2 112,6 C150,9 190,9 228,6 C278,2 324,4 336,14 C328,19 306,16 286,18 C246,20 206,16 170,17 C134,16 94,20 54,18 C34,16 12,19 4,14 Z" fill="url(#xmasClaSnow)"/>
                    </svg>
                    <svg class="xmas-deco xmas-rank-hat" viewBox="0 0 120 75">
                        <path d="M24,52 C28,20 54,5 80,10 C100,14 110,30 112,48 C98,38 82,36 68,46 Z" fill="url(#xmasHatRed)"/>
                        <circle cx="109" cy="49" r="11" fill="url(#xmasFurWhite)"/>
                        <path d="M16,52 C16,42 34,39 58,40 C80,41 95,46 96,55 C96,63 78,66 56,65 C32,64 16,60 16,52 Z" fill="url(#xmasFurWhite)"/>
                    </svg>
                    <svg class="xmas-deco xmas-rank-star" viewBox="0 0 32 30"><use href="#xmas-v2-star"/></svg>
                `;
                while (hDeco.firstElementChild) header.appendChild(hDeco.firstElementChild);
            }

            const cardSnow = (idSuffix) => `
                <svg class="xmas-deco xmas-clasico-card-snow" viewBox="0 0 300 32" preserveAspectRatio="none">
                    <defs>
                        <linearGradient id="xmasTeamSnow${idSuffix}" x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stop-color="#ffffff"/>
                            <stop offset="70%" stop-color="#f1f5f9"/>
                            <stop offset="100%" stop-color="#bfdbfe"/>
                        </linearGradient>
                        <linearGradient id="xmasTeamIce${idSuffix}" x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
                            <stop offset="100%" stop-color="#93c5fd" stop-opacity="0.55"/>
                        </linearGradient>
                    </defs>
                    <path d="M16,15 L19.5,30 L23,15 L28,24 L31,15 Z M268,15 L271.5,24 L275,15 L279,30 L283,15 Z" fill="url(#xmasTeamIce${idSuffix})"/>
                    <path d="M4,15 C16,4 58,2 104,6 C134,8 166,8 196,6 C242,2 284,4 296,15 C288,20 268,17 248,19 C216,21 182,16 150,18 C118,16 84,21 52,19 C32,17 12,20 4,15 Z" fill="url(#xmasTeamSnow${idSuffix})"/>
                </svg>
            `;

            const card1 = document.getElementById('card-eq1');
            if (card1 && card1.dataset.xmasClasico !== '1') {
                card1.dataset.xmasClasico = '1';
                const d = document.createElement('div');
                d.innerHTML = cardSnow('1') + `
                    <svg class="xmas-deco xmas-rank-bottom-bow" viewBox="0 0 44 36">
                        <path d="M12,14 C5,10 2,14 5,19 C11,19 16,18 20,16 Z M32,14 C39,10 42,14 39,19 C33,19 28,18 24,16 Z" fill="#15803d"/>
                        <g transform="translate(8,12) rotate(-14)">
                            <path d="M9,2 C5,2 3,6 2,12 L0,16 L18,16 L16,12 C15,6 13,2 9,2 Z" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="0.9"/>
                            <circle cx="9" cy="17.5" r="2.2" fill="#d97706"/>
                        </g>
                        <g transform="translate(20,13) rotate(14)">
                            <path d="M9,2 C5,2 3,6 2,12 L0,16 L18,16 L16,12 C15,6 13,2 9,2 Z" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="0.9"/>
                            <circle cx="9" cy="17.5" r="2.2" fill="#d97706"/>
                        </g>
                        <circle cx="22" cy="14" r="3.6" fill="#dc2626" stroke="#fecaca" stroke-width="0.7"/>
                    </svg>
                `;
                while (d.firstElementChild) card1.appendChild(d.firstElementChild);
            }

            const card2 = document.getElementById('card-eq2');
            if (card2 && card2.dataset.xmasClasico !== '1') {
                card2.dataset.xmasClasico = '1';
                const d = document.createElement('div');
                d.innerHTML = cardSnow('2') + `
                    <svg class="xmas-deco xmas-rank-bottom-gifts" viewBox="0 0 42 30">
                        <rect x="2" y="14" width="14" height="13" rx="2" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.9"/>
                        <rect x="7.5" y="14" width="3" height="13" fill="#d97706"/>
                        <rect x="2" y="19" width="14" height="2.8" fill="#d97706"/>
                        <rect x="17" y="7" width="21" height="20" rx="2.4" fill="#dc2626" stroke="#7f1d1d" stroke-width="1"/>
                        <rect x="16" y="4.5" width="23" height="5" rx="1.5" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.9"/>
                        <rect x="25.5" y="4.5" width="4.2" height="22.5" fill="#ffd700"/>
                        <path d="M27.6,4.5 C22.5,0 18,2.5 22,4.5 Z M27.6,4.5 C32.7,0 37.2,2.5 33.2,4.5 Z" fill="#ffd700"/>
                    </svg>
                `;
                while (d.firstElementChild) card2.appendChild(d.firstElementChild);
            }
            return;
        }

        // 6f. HUD Clásico (batalla-futbol-hud.html — Estilo 1 vs 1: reloj con gorro/campanas + coronas de pino + nieve/carámbanos)
        if (type === 'clasico-hud') {
            // 1. Reloj superior
            const timerHost = document.querySelector('.hud-top-display, .center-top-wrapper');
            if (timerHost && timerHost.dataset.xmasHudTimer !== '1') {
                timerHost.dataset.xmasHudTimer = '1';
                const tDiv = document.createElement('div');
                tDiv.innerHTML = `
                    <svg class="xmas-deco xmas-hud-timer-hat" viewBox="0 0 120 75">
                        <path d="M24,52 C28,20 54,5 80,10 C100,14 110,30 112,48 C98,38 82,36 68,46 Z" fill="url(#xmasHatRed)"/>
                        <circle cx="109" cy="49" r="11" fill="url(#xmasFurWhite)"/>
                        <path d="M16,52 C16,42 34,39 58,40 C80,41 95,46 96,55 C96,63 78,66 56,65 C32,64 16,60 16,52 Z" fill="url(#xmasFurWhite)"/>
                    </svg>
                    <svg class="xmas-deco xmas-hud-timer-garland" viewBox="0 0 260 84">
                        <path d="M98,44 C72,30 42,20 14,22 C28,34 22,44 6,52 C34,58 58,54 88,54 Z" fill="#166534" stroke="#082e13" stroke-width="1.2"/>
                        <path d="M90,46 C64,46 38,52 18,66 C42,68 68,64 96,56 Z" fill="#15803d" stroke="#082e13" stroke-width="1.1"/>
                        <path d="M162,44 C188,30 218,20 246,22 C232,34 238,44 254,52 C226,58 202,54 172,54 Z" fill="#166534" stroke="#082e13" stroke-width="1.2"/>
                        <path d="M170,46 C196,46 222,52 242,66 C218,68 192,64 164,56 Z" fill="#15803d" stroke="#082e13" stroke-width="1.1"/>
                        <circle cx="54" cy="42" r="4.5" fill="#dc2626"/>
                        <circle cx="64" cy="46" r="4" fill="#ef4444"/>
                        <circle cx="206" cy="42" r="4.5" fill="#dc2626"/>
                        <circle cx="196" cy="46" r="4" fill="#ef4444"/>
                        <g transform="translate(106,42) rotate(-14)">
                            <path d="M14,4 C7,4 4,10 3,19 L0,25 L28,25 L25,19 C24,10 21,4 14,4 Z" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="1.1"/>
                            <circle cx="14" cy="27" r="3.4" fill="#d97706"/>
                        </g>
                        <g transform="translate(126,44) rotate(14)">
                            <path d="M14,4 C7,4 4,10 3,19 L0,25 L28,25 L25,19 C24,10 21,4 14,4 Z" fill="url(#xmasBaubleGold)" stroke="#78350f" stroke-width="1.1"/>
                            <circle cx="14" cy="27" r="3.4" fill="#d97706"/>
                        </g>
                        <path d="M130,47 C120,38 110,41 112,49 C116,52 124,50 130,49 Z M130,47 C140,38 150,41 148,49 C144,52 136,50 130,49 Z" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.8"/>
                        <circle cx="130" cy="48" r="3.6" fill="#b91c1c"/>
                    </svg>
                `;
                while (tDiv.firstElementChild) timerHost.appendChild(tDiv.firstElementChild);
            }

            // 2. Coronas de pino circulares alrededor de ambos avatares de equipo
            const buildHudWreath = (side) => {
                let needles = '';
                for (let i = 0; i < 18; i++) {
                    const deg = i * 20;
                    needles += `<g transform="rotate(${deg} 110 110)">
                        <path d="M110,8 L96,24 L106,25 L94,38 L110,36 L126,38 L114,25 L124,24 Z" fill="#0d4a23" stroke="#062511" stroke-width="0.6"/>
                        <path d="M110,13 L100,25 L108,26 L100,36 L110,35 L120,36 L112,26 L120,25 Z" fill="#15803d"/>
                        <path d="M110,16 L104,26 L110,33 L116,26 Z" fill="#22c55e" opacity="0.75"/>
                    </g>`;
                }
                const baubles = side === 'left'
                    ? `<circle cx="24" cy="112" r="10" fill="url(#xmasBaubleGold)" stroke="rgba(255,255,255,0.45)" stroke-width="0.8"/>
                       <circle cx="38" cy="160" r="11" fill="url(#xmasBaubleRed)" stroke="rgba(255,255,255,0.45)" stroke-width="0.8"/>
                       <circle cx="186" cy="154" r="10.5" fill="url(#xmasBaubleGold)" stroke="rgba(255,255,255,0.45)" stroke-width="0.8"/>`
                    : `<circle cx="196" cy="114" r="10" fill="url(#xmasBaubleGold)" stroke="rgba(255,255,255,0.45)" stroke-width="0.8"/>
                       <circle cx="182" cy="160" r="11" fill="url(#xmasBaubleRed)" stroke="rgba(255,255,255,0.45)" stroke-width="0.8"/>
                       <circle cx="34" cy="154" r="10.5" fill="url(#xmasBaubleGold)" stroke="rgba(255,255,255,0.45)" stroke-width="0.8"/>`;
                const lights = `
                    <circle class="xmas-pine-sparkle" cx="56" cy="34" r="3.4" fill="#fff3b0" style="filter:drop-shadow(0 0 5px #ffd700)"/>
                    <circle class="xmas-pine-sparkle d2" cx="164" cy="34" r="3.4" fill="#ffe066" style="filter:drop-shadow(0 0 5px #ffd700)"/>
                    <circle class="xmas-pine-sparkle d3" cx="24" cy="84" r="3.2" fill="#ff4d4d" style="filter:drop-shadow(0 0 5px #ef233c)"/>
                    <circle class="xmas-pine-sparkle" cx="196" cy="138" r="3.2" fill="#fff3b0" style="filter:drop-shadow(0 0 5px #ffd700)"/>
                `;
                return `<svg class="xmas-deco xmas-hud-wreath-back" viewBox="0 0 220 220">${needles}</svg>
                        <svg class="xmas-deco xmas-hud-wreath-front" viewBox="0 0 220 220">${baubles}${lights}</svg>`;
            };

            const av1 = document.getElementById('wrap-avatar-eq1');
            if (av1 && av1.dataset.xmasHudWreath !== '1') {
                av1.dataset.xmasHudWreath = '1';
                const d = document.createElement('div');
                d.innerHTML = buildHudWreath('left');
                while (d.firstElementChild) av1.appendChild(d.firstElementChild);
            }

            const av2 = document.getElementById('wrap-avatar-eq2');
            if (av2 && av2.dataset.xmasHudWreath !== '1') {
                av2.dataset.xmasHudWreath = '1';
                const d = document.createElement('div');
                d.innerHTML = buildHudWreath('right');
                while (d.firstElementChild) av2.appendChild(d.firstElementChild);
            }

            // 3. Nieve 3D + carámbanos sobre la barra central Tug-of-War (en Cosmic .tug-track; en Urban sobre .hud-center-content)
            const tugTrack = document.querySelector('.tug-track');
            if (tugTrack && tugTrack.dataset.xmasHudSnow !== '1') {
                tugTrack.dataset.xmasHudSnow = '1';
                const sDiv = document.createElement('div');
                sDiv.innerHTML = `
                    <svg class="xmas-deco xmas-hud-bar-snow" viewBox="0 0 600 72" preserveAspectRatio="none">
                        <defs>
                            <linearGradient id="xmasHudIce" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stop-color="#ffffff"/>
                                <stop offset="55%" stop-color="#dbeafe"/>
                                <stop offset="100%" stop-color="#93c5fd" stop-opacity="0.8"/>
                            </linearGradient>
                        </defs>
                        <path d="M6,16 C24,5 76,3 132,8 C184,12 232,5 300,8 C368,5 416,12 468,8 C524,3 576,5 594,16 C580,22 544,17 510,20 C474,23 434,17 392,20 C354,22 324,16 300,18 C276,16 246,22 208,20 C166,17 126,23 90,20 C56,17 20,22 6,16 Z" fill="#ffffff"/>
                        <path d="M26,54 L30,70 L34,54 L39,65 L43,54 Z M208,54 L213,69 L217,54 L222,71 L226,54 Z M374,54 L379,70 L384,54 L390,66 L394,54 Z M554,54 L559,70 L564,54 L570,65 L574,54 Z" fill="url(#xmasHudIce)"/>
                    </svg>
                `;
                tugTrack.appendChild(sDiv.firstElementChild);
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

        // 7. Gestor de Regalos Custom (Nieve 3D + adornos variados + mini regalitos por tarjeta)
        if (type === 'gestor-regalos') {
            const grid = document.getElementById('grid');
            if (!grid) return;

            const gestorSnowSVG = (idx) => {
                const gId = idx % 2 === 0 ? 'xmasGesSnowA' : 'xmasGesSnowB';
                const iId = idx % 2 === 0 ? 'xmasGesIceA' : 'xmasGesIceB';
                return `
                    <svg class="xmas-deco xmas-gestor-snow" viewBox="0 0 124 32" preserveAspectRatio="none">
                        <defs>
                            <linearGradient id="${gId}" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stop-color="#ffffff"/>
                                <stop offset="68%" stop-color="#f1f5f9"/>
                                <stop offset="100%" stop-color="#bfdbfe"/>
                            </linearGradient>
                            <linearGradient id="${iId}" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
                                <stop offset="100%" stop-color="#93c5fd" stop-opacity="0.55"/>
                            </linearGradient>
                        </defs>
                        <path d="M10,15 L12.5,29 L15,15 L18.5,22 L21,15 Z M102,15 L105,23 L108,15 L111,29 L114,15 Z" fill="url(#${iId})"/>
                        <path d="M2,14 C8,3 28,2 48,5 C60,7 66,7 78,5 C98,2 116,3 122,14 C118,19 108,16 98,18 C82,20 70,15 62,17 C54,15 42,20 26,18 C16,16 6,19 2,14 Z" fill="url(#${gId})"/>
                    </svg>
                `;
            };

            const gestorSparklesSVG = `
                <svg class="xmas-deco xmas-gestor-sparkles" viewBox="0 0 120 140" preserveAspectRatio="none">
                    <g fill="#ffffff" opacity="0.55">
                        <circle cx="14" cy="96" r="1.4"/>
                        <circle cx="22" cy="126" r="1.3"/>
                        <circle cx="106" cy="98" r="1.4"/>
                        <path d="M14,108 L15.3,111.2 L18.5,112.5 L15.3,113.8 L14,117 L12.7,113.8 L9.5,112.5 L12.7,111.2 Z" fill="#fff3b0"/>
                    </g>
                </svg>
            `;

            const topOrnaments = [
                `<svg class="xmas-deco xmas-gestor-top-orn is-hat" viewBox="0 0 120 75"><path d="M24,52 C28,20 54,5 80,10 C100,14 110,30 112,48 C98,38 82,36 68,46 Z" fill="url(#xmasHatRed)"/><circle cx="109" cy="49" r="11" fill="url(#xmasFurWhite)"/><path d="M16,52 C16,42 34,39 58,40 C80,41 95,46 96,55 C96,63 78,66 56,65 C32,64 16,60 16,52 Z" fill="url(#xmasFurWhite)"/></svg>`,
                `<svg class="xmas-deco xmas-gestor-top-orn is-holly" viewBox="0 0 24 24"><use href="#xmas-holly-cluster"/></svg>`,
                `<svg class="xmas-deco xmas-gestor-top-orn is-star" viewBox="0 0 32 30"><use href="#xmas-v2-star"/></svg>`,
                `<svg class="xmas-deco xmas-gestor-top-orn is-cane" viewBox="0 0 26 38"><use href="#xmas-candy-cane"/></svg>`
            ];

            const bottomGiftSVG = `
                <svg class="xmas-deco xmas-gestor-bottom-gift" viewBox="0 0 28 24">
                    <rect x="4" y="6" width="19" height="16" rx="2.2" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.9"/>
                    <rect x="3" y="4" width="21" height="4.2" rx="1.2" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.8"/>
                    <rect x="11.5" y="4" width="4" height="18" fill="#ffd700"/>
                    <path d="M13.5,4 C9.5,0 6,2 9.5,4 Z M13.5,4 C17.5,0 21,2 17.5,4 Z" fill="#ffd700"/>
                </svg>
            `;

            const decorateGiftCards = () => {
                grid.querySelectorAll('.card').forEach((card, idx) => {
                    if (card.dataset.xmasGestor === '1') return;
                    card.dataset.xmasGestor = '1';
                    const d = document.createElement('div');
                    d.innerHTML = gestorSnowSVG(idx) + gestorSparklesSVG + topOrnaments[idx % topOrnaments.length] + bottomGiftSVG;
                    while (d.firstElementChild) card.appendChild(d.firstElementChild);
                });
            };

            decorateGiftCards();
            if (!grid.dataset.xmasGestorObs) {
                grid.dataset.xmasGestorObs = '1';
                new MutationObserver(decorateGiftCards).observe(grid, { childList: true });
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
