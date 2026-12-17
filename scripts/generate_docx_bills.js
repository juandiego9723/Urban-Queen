const fs = require('fs');
const path = require('path');
const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    Table,
    TableRow,
    TableCell,
    WidthType,
    AlignmentType,
    HeadingLevel,
    BorderStyle
} = require('docx');

const borderNone = {
    top: { style: BorderStyle.NONE, size: 0, color: "auto" },
    bottom: { style: BorderStyle.NONE, size: 0, color: "auto" },
    left: { style: BorderStyle.NONE, size: 0, color: "auto" },
    right: { style: BorderStyle.NONE, size: 0, color: "auto" }
};

const borderThin = {
    top: { style: BorderStyle.SINGLE, size: 1, color: "D3D3D3" },
    bottom: { style: BorderStyle.SINGLE, size: 1, color: "D3D3D3" },
    left: { style: BorderStyle.SINGLE, size: 1, color: "D3D3D3" },
    right: { style: BorderStyle.SINGLE, size: 1, color: "D3D3D3" }
};

function createHeaderBox(title, subtitle, clientName, docNumber, period, issueDate) {
    return [
        new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 120 },
            children: [
                new TextRun({
                    text: title,
                    bold: true,
                    size: 36, // 18pt
                    color: "1A365D"
                })
            ]
        }),
        new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 300 },
            children: [
                new TextRun({
                    text: subtitle,
                    italics: true,
                    size: 22, // 11pt
                    color: "4A5568"
                })
            ]
        }),
        new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
                new TableRow({
                    children: [
                        new TableCell({
                            width: { size: 50, type: WidthType.PERCENTAGE },
                            borders: borderNone,
                            children: [
                                new Paragraph({
                                    children: [
                                        new TextRun({ text: "CLIENTE: ", bold: true, size: 20 }),
                                        new TextRun({ text: clientName, size: 20 })
                                    ]
                                }),
                                new Paragraph({
                                    children: [
                                        new TextRun({ text: "CONCEPTO: ", bold: true, size: 20 }),
                                        new TextRun({ text: "Desarrollo de Software, Overlays de Transmisión, Dinámicas Interactivas y Cloud TikTok Live", size: 20 })
                                    ]
                                }),
                                new Paragraph({
                                    children: [
                                        new TextRun({ text: "PERÍODO: ", bold: true, size: 20 }),
                                        new TextRun({ text: period, size: 20 })
                                    ]
                                })
                            ]
                        }),
                        new TableCell({
                            width: { size: 50, type: WidthType.PERCENTAGE },
                            borders: borderNone,
                            children: [
                                new Paragraph({
                                    alignment: AlignmentType.RIGHT,
                                    children: [
                                        new TextRun({ text: "DOCUMENTO N°: ", bold: true, size: 20 }),
                                        new TextRun({ text: docNumber, size: 20, bold: true, color: "2B6CB0" })
                                    ]
                                }),
                                new Paragraph({
                                    alignment: AlignmentType.RIGHT,
                                    children: [
                                        new TextRun({ text: "FECHA DE EMISIÓN: ", bold: true, size: 20 }),
                                        new TextRun({ text: issueDate, size: 20 })
                                    ]
                                }),
                                new Paragraph({
                                    alignment: AlignmentType.RIGHT,
                                    children: [
                                        new TextRun({ text: "ESTADO: ", bold: true, size: 20 }),
                                        new TextRun({ text: "Entregado / Por Liquidar", size: 20, bold: true, color: "38A169" })
                                    ]
                                })
                            ]
                        })
                    ]
                })
            ]
        }),
        new Paragraph({ spacing: { before: 200, after: 200 }, children: [] })
    ];
}

function createSectionTitle(title) {
    return new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 280, after: 120 },
        children: [
            new TextRun({
                text: title,
                bold: true,
                size: 24, // 12pt
                color: "2C5282"
            })
        ]
    });
}

function createBulletItem(boldText, normalText) {
    return new Paragraph({
        bullet: { level: 0 },
        spacing: { before: 60, after: 60 },
        children: [
            new TextRun({ text: boldText, bold: true, size: 20 }),
            new TextRun({ text: normalText, size: 20 })
        ]
    });
}

function createSummaryTable(headers, rows) {
    const tableRows = [];

    // Header row
    tableRows.push(
        new TableRow({
            tableHeader: true,
            children: headers.map(h => new TableCell({
                width: { size: h.width, type: WidthType.PERCENTAGE },
                shading: { fill: "2B6CB0" },
                borders: borderThin,
                children: [
                    new Paragraph({
                        alignment: h.align || AlignmentType.LEFT,
                        spacing: { before: 100, after: 100 },
                        children: [
                            new TextRun({
                                text: h.text,
                                bold: true,
                                size: 20,
                                color: "FFFFFF"
                            })
                        ]
                    })
                ]
            }))
        })
    );

    // Data rows
    rows.forEach((r, idx) => {
        const isTotalRow = r[0] === "--";
        const bg = isTotalRow ? "EDF2F7" : (idx % 2 === 0 ? "FFFFFF" : "F7FAFC");
        tableRows.push(
            new TableRow({
                children: r.map((cellText, cIdx) => new TableCell({
                    width: { size: headers[cIdx].width, type: WidthType.PERCENTAGE },
                    shading: { fill: bg },
                    borders: borderThin,
                    children: [
                        new Paragraph({
                            alignment: headers[cIdx].align || AlignmentType.LEFT,
                            spacing: { before: 80, after: 80 },
                            children: [
                                new TextRun({
                                    text: cellText,
                                    size: isTotalRow ? 20 : 19,
                                    bold: cIdx === 0 || cIdx === 2 || isTotalRow,
                                    color: isTotalRow ? "1A365D" : "000000"
                                })
                            ]
                        })
                    ]
                }))
            })
        );
    });

    return new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: tableRows
    });
}

function createFooterSignature() {
    return [
        new Paragraph({ spacing: { before: 400, after: 100 }, children: [] }),
        new Paragraph({
            children: [
                new TextRun({ text: "DATOS BANCARIOS PARA PAGO:", bold: true, size: 20, color: "1A365D" })
            ]
        }),
        new Paragraph({
            children: [
                new TextRun({ text: "• Titular de la Cuenta: ", bold: true, size: 20 }),
                new TextRun({ text: "[ Nombre del Titular ]", size: 20 })
            ]
        }),
        new Paragraph({
            children: [
                new TextRun({ text: "• Documento / Cédula / NIT: ", bold: true, size: 20 }),
                new TextRun({ text: "[ Número de Documento ]", size: 20 })
            ]
        }),
        new Paragraph({
            children: [
                new TextRun({ text: "• Entidad Bancaria: ", bold: true, size: 20 }),
                new TextRun({ text: "[ Banco / Plataforma ]", size: 20 })
            ]
        }),
        new Paragraph({
            children: [
                new TextRun({ text: "• Tipo y Número de Cuenta: ", bold: true, size: 20 }),
                new TextRun({ text: "[ Ahorros / Corriente / N° de Cuenta ]", size: 20 })
            ]
        }),
        new Paragraph({ spacing: { before: 400, after: 100 }, children: [] }),
        new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
                new TableRow({
                    children: [
                        new TableCell({
                            width: { size: 50, type: WidthType.PERCENTAGE },
                            borders: borderNone,
                            children: [
                                new Paragraph({
                                    children: [
                                        new TextRun({ text: "____________________________________\n", size: 20 }),
                                        new TextRun({ text: "FIRMA PRESTADOR DEL SERVICIO\n", bold: true, size: 20 }),
                                        new TextRun({ text: "Desarrollador / Ingeniero de Software", size: 18 })
                                    ]
                                })
                            ]
                        }),
                        new TableCell({
                            width: { size: 50, type: WidthType.PERCENTAGE },
                            borders: borderNone,
                            children: [
                                new Paragraph({
                                    alignment: AlignmentType.RIGHT,
                                    children: [
                                        new TextRun({ text: "____________________________________\n", size: 20 }),
                                        new TextRun({ text: "RECIBIDO Y APROBADO\n", bold: true, size: 20 }),
                                        new TextRun({ text: "Representante / Director de Agencia", size: 18 })
                                    ]
                                })
                            ]
                        })
                    ]
                })
            ]
        })
    ];
}

const PERIOD = "10/11/2026 – 15/12/2026";
const ISSUE_DATE = "15 de Diciembre de 2026";

// -------------------------------------------------------------
// 1. GENERAR DOCUMENTO COSMIC
// -------------------------------------------------------------
async function buildCosmicDoc() {
    const doc = new Document({
        sections: [{
            properties: {
                page: {
                    margin: { top: 1200, bottom: 1200, left: 1400, right: 1400 }
                }
            },
            children: [
                ...createHeaderBox(
                    "CUENTA DE COBRO DE SERVICIOS",
                    "Desarrollo de Software, Overlays Navideños, Nuevas Dinámicas Interactivas y Optimización Cloud TikTok Live",
                    "AGENCIA COSMIC (slug: cosmic)",
                    "CC-2026-COSMIC-02",
                    PERIOD,
                    ISSUE_DATE
                ),

                createSectionTitle("1. RESUMEN DEL SERVICIO"),
                new Paragraph({
                    spacing: { before: 60, after: 120 },
                    children: [
                        new TextRun({
                            text: "Por medio del presente documento se relacionan los servicios profesionales de ingeniería de software, arquitectura cloud, diseño de interfaces y desarrollo de dinámicas interactivas implementados para la AGENCIA COSMIC entre el 10 de Noviembre de 2026 y el 15 de Diciembre de 2026. Los entregables incluyen el paquete temático navideño de diciembre para todos los overlays, las nuevas dinámicas Elegir Equipo/Camiseta y Multi-Ruleta, la tabla mensual de Máximos Goleadores de Modo Clásico, el rediseño del HUD de Activadores Cosmic, el efecto Confronto Gelado (Hielo) en Batalla VS, la migración de imágenes a Google Cloud Storage (GCS) con compresión WebP y mejoras críticas de sincronización, seguridad RLS y estabilidad en Supabase.",
                            size: 20
                        })
                    ]
                }),

                createSectionTitle("2. DETALLE DE ENTREGABLES Y MÓDULOS DESARROLLADOS"),

                createBulletItem("Paquete Completo de Diseño Temático Navideño (Edición Especial Diciembre): ", "Desarrollo e integración del motor compartido de tema navideño (christmas-theme.js / christmas-theme.css) con activación automática, alternancia en vivo mediante la tecla 'N', soporte de parámetros URL ('?theme=clasico' / '?navidad=0') y sincronización entre overlay contenedor e iframes vía postMessage. Aplicado a los overlays de Cosmic: Top 5 Tap Tap, Acumulados, Ruleta (cristal transparente), Gestor de Regalos Custom (cristal verde pino), Batalla VS 1v1, Batalla V2, Batalla Activadores, Dinámica Activadores, Podio, Ranking Podio, Ranking Conociendo, Rankings principales, Revivir, Copa, Goleadores Clásico y El Clásico / HUD Clásico."),

                createBulletItem("Nueva Dinámica Elegir Equipo / Camiseta (/elegir-equipo y /cosmic/control): ", "Desarrollo integral de backend (src/dynamics/elegirEquipo.js), overlay (/elegir-equipo) y módulo administrativo (elegir-equipo-control.js) que permite a la audiencia elegir equipo o camiseta en vivo mediante comentarios del chat y regalos de TikTok Live. Incluye slots de regalos configurables, carga de imágenes personalizadas en Google Cloud Storage, integración con el Overlay Universal y sincronización en tiempo real por WebSockets."),

                createBulletItem("Nueva Dinámica Ruleta con Sistema Multi-Ruleta (/ruleta y /cosmic/control): ", "Desarrollo completo de la dinámica de Ruleta interactiva (src/dynamics/ruleta.js, /ruleta) con activación automática por regalo de TikTok Live, cola de giros, retos y opciones personalizables persistidos en base de datos, y gestor de múltiples listas de ruletas (crear, duplicar, renombrar, activar y eliminar con migración automática) desde /cosmic/control."),

                createBulletItem("Tabla y Overlay Mensual de Máximos Goleadores para Modo Clásico (/goleadores-clasico — Exclusivo Cosmic): ", "Implementación del sistema de ranking mensual de goleadores en Modo Clásico (src/services/clasicoGoleadoresService.js, goleadores-clasico.html y goleadores-widget.js), integrado en el HUD de El Clásico, Overlay de Acumulados, Overlay Universal y panel /cosmic/control, con persistencia en Supabase PostgreSQL y actualización en vivo."),

                createBulletItem("Rediseño del HUD Dinámica Activadores Cosmic (/dinamica-activadores): ", "Nuevo diseño visual dedicado para Cosmic con tarjetas fotográficas reactivas (estado blanco y negro en espera, despertar a color al recibir regalo activador y marco dorado con corona para la líder), medalla MVP del mayor donador de la ronda y cierre de ronda con suma automática de victorias."),

                createBulletItem("Efecto Confronto Gelado (Hielo) en Batalla VS y Mejoras en Batalla PK (/batalla-vs y /batalla-pk): ", "Animación de congelamiento con video transparente WebM VP9 (hielo_congelando_suave.webm) asignado a Cosmic, con bucle inteligente de la fase congelada sin reiniciar la entrada y ruptura al remontar. Incluye panel de configuración en vivo en /cosmic/control (escala, opacidad, posición X/Y, zona pantalla dividida/avatar, texto opcional, botones de prueba y persistencia en BD) más optimización visual de Batalla PK (Icy Clash) para formato vertical 1080x1980."),

                createBulletItem("Regalos Activadores en El Clásico y Mejoras Visuales en Penalti y Top Likes (/batalla-futbol, /penalti, /cosmic/overlay-top-likes): ", "Incorporación de regalos activadores visibles en las esquinas de El Clásico y HUD Clásico con control de visibilidad en /cosmic/control, junto con rediseño visual y mejoras de legibilidad en los overlays de Penalti y Top Likes (Top 5 Tap Tap)."),

                createBulletItem("Migración de Imágenes a Google Cloud Storage (GCS) con Compresión WebP y Reducción de Egress: ", "Creación del servicio storageService.js para alojar imágenes en GCS, compresión automática a WebP desde el navegador (image-utils.js) en panel de control y gestor de regalos, script de migración masiva Base64 a GCS (migrateBase64ToGCS.js) y optimización de cachés parciales en db.js para reducir el tráfico de egress de Supabase."),

                createBulletItem("Sincronización Automática de Rankings, Seguridad RLS en Supabase y Estabilidad de Dinámicas: ", "Sincronización automática cada 15 segundos y al conectar de rankings diario, semanal y mensual desde historial_regalos (con índice compuesto y soporte de ajustes manuales), habilitación automática de Row Level Security (RLS) en tablas del esquema public en Supabase, y corrección de transiciones entre batallas y podio para evitar conflictos y proteger la lealtad de activadores."),

                createSectionTitle("3. LIQUIDACIÓN DE HONORARIOS"),
                createSummaryTable(
                    [
                        { text: "Ítem", width: 10, align: AlignmentType.CENTER },
                        { text: "Módulo / Entregable", width: 50, align: AlignmentType.LEFT },
                        { text: "Estado", width: 20, align: AlignmentType.CENTER },
                        { text: "Valor", width: 20, align: AlignmentType.RIGHT }
                    ],
                    [
                        ["01", "Paquete Completo de Diseño Temático Navideño (Todos los Overlays + Tecla N)", "Completado", "[ $ Indicar Valor ]"],
                        ["02", "Nueva Dinámica Elegir Equipo / Camiseta por Comentarios y Regalos (/elegir-equipo)", "Completado", "[ $ Indicar Valor ]"],
                        ["03", "Nueva Dinámica Ruleta + Sistema Multi-Ruleta con Persistencia (/ruleta)", "Completado", "[ $ Indicar Valor ]"],
                        ["04", "Tabla y Overlay Mensual de Máximos Goleadores Modo Clásico (/goleadores-clasico)", "Completado", "[ $ Indicar Valor ]"],
                        ["05", "Rediseño HUD Dinámica Activadores Cosmic (Tarjetas B/N a Color, Corona y MVP)", "Completado", "[ $ Indicar Valor ]"],
                        ["06", "Efecto Confronto Gelado (Hielo) en Batalla VS + Panel en Vivo + Mejoras Batalla PK", "Completado", "[ $ Indicar Valor ]"],
                        ["07", "Regalos Activadores en El Clásico + Mejoras Visuales en Penalti y Top Likes", "Completado", "[ $ Indicar Valor ]"],
                        ["08", "Migración de Imágenes a Google Cloud Storage (GCS), Compresión WebP y Egress", "Completado", "[ $ Indicar Valor ]"],
                        ["09", "Sincronización Automática de Rankings, Seguridad RLS Supabase y Estabilidad", "Completado", "[ $ Indicar Valor ]"],
                        ["--", "TOTAL A COBRAR (AGENCIA COSMIC):", "TOTAL", "[ $ TOTAL ]"]
                    ]
                ),

                ...createFooterSignature()
            ]
        }]
    });

    const buffer = await Packer.toBuffer(doc);
    const outputPath = path.join(__dirname, '..', 'Cuenta_de_Cobro_Cosmic_Agency_Dic2026.docx');
    fs.writeFileSync(outputPath, buffer);
    console.log(`✓ Archivo creado: ${outputPath}`);
}

// -------------------------------------------------------------
// 2. GENERAR DOCUMENTO URBAN QUEENS
// -------------------------------------------------------------
async function buildUrbanDoc() {
    const doc = new Document({
        sections: [{
            properties: {
                page: {
                    margin: { top: 1200, bottom: 1200, left: 1400, right: 1400 }
                }
            },
            children: [
                ...createHeaderBox(
                    "CUENTA DE COBRO DE SERVICIOS",
                    "Desarrollo de Software, Overlays Navideños, Nuevas Dinámicas Interactivas y Optimización Cloud TikTok Live",
                    "URBAN QUEENS AGENCY (slug: urbanqueens)",
                    "CC-2026-URBAN-02",
                    PERIOD,
                    ISSUE_DATE
                ),

                createSectionTitle("1. RESUMEN DEL SERVICIO"),
                new Paragraph({
                    spacing: { before: 60, after: 120 },
                    children: [
                        new TextRun({
                            text: "Por medio del presente documento se relacionan los servicios profesionales de ingeniería de software, arquitectura cloud, diseño de interfaces y desarrollo de dinámicas interactivas implementados para URBAN QUEENS AGENCY entre el 10 de Noviembre de 2026 y el 15 de Diciembre de 2026. Los entregables comprenden el paquete temático navideño de diciembre para todos los overlays, las nuevas dinámicas Elegir Equipo/Camiseta y Multi-Ruleta, el efecto Confronto Gelado (Hielo Cristal exclusivo Urban) en Batalla VS, regalos activadores en El Clásico, mejoras visuales en Penalti, Top Likes y Batalla PK, la migración de imágenes a Google Cloud Storage (GCS) con compresión WebP y mejoras de sincronización automática de rankings, seguridad RLS y estabilidad en Supabase.",
                            size: 20
                        })
                    ]
                }),

                createSectionTitle("2. DETALLE DE ENTREGABLES Y MÓDULOS DESARROLLADOS"),

                createBulletItem("Paquete Completo de Diseño Temático Navideño (Edición Especial Diciembre): ", "Desarrollo e integración del motor compartido de tema navideño (christmas-theme.js / christmas-theme.css) con activación automática, alternancia instantánea en vivo con la tecla 'N', parámetros URL ('?theme=clasico' / '?navidad=0') y sincronización entre overlay contenedor e iframes vía postMessage. Aplicado a todos los overlays de Urban Queens: Top 5 Tap Tap, Acumulados, Ruleta (cristal transparente), Gestor de Regalos Custom (cristal verde pino), Batalla VS 1v1, Batalla V2, Batalla Activadores, Dinámica Activadores, Podio, Ranking Podio, Ranking Conociendo, Rankings principales, Revivir, Copa y El Clásico / HUD Clásico."),

                createBulletItem("Nueva Dinámica Elegir Equipo / Camiseta (/elegir-equipo y /control.html): ", "Desarrollo integral de backend (src/dynamics/elegirEquipo.js), overlay (/elegir-equipo) y panel administrativo (elegir-equipo-control.js) para que la audiencia vote y elija equipo o camiseta en vivo mediante comentarios del chat y regalos de TikTok Live. Incluye slots de regalos configurables, carga de imágenes personalizadas en Google Cloud Storage, integración con el Overlay Universal y sincronización instantánea por WebSockets."),

                createBulletItem("Nueva Dinámica Ruleta con Sistema Multi-Ruleta (/ruleta y /control.html): ", "Desarrollo completo de la dinámica de Ruleta interactiva (src/dynamics/ruleta.js, /ruleta) con activación automática por regalo de TikTok Live, cola de giros, retos y opciones personalizables con persistencia en base de datos, y gestor de múltiples listas de ruletas (crear, duplicar, renombrar, activar y eliminar con migración transparente) desde /control.html."),

                createBulletItem("Efecto Confronto Gelado (Hielo Cristal Exclusivo Urban) en Batalla VS y Mejoras en Batalla PK (/batalla-vs y /batalla-pk): ", "Generación del asset animado WebM VP9 con canal alfa exclusivo para Urban Queens (hielo_cristal_transparente.webm vía generate_hielo_video.js) con crecimiento progresivo desde los bordes hacia el centro, bucle inteligente de la fase congelada y ruptura al remontar. Incluye panel de configuración en vivo en /control.html (escala, opacidad, posición X/Y, zona pantalla dividida/avatar, texto opcional, pruebas en vivo y persistencia en BD) más optimización visual de Batalla PK (Icy Clash) para formato vertical 1080x1980."),

                createBulletItem("Regalos Activadores en El Clásico y HUD Clásico (/batalla-futbol y /batalla-futbol-hud): ", "Implementación de visualización de regalos activadores en las esquinas de los overlays de El Clásico y HUD Clásico, junto con switch de visibilidad y control en tiempo real desde /control.html."),

                createBulletItem("Mejoras de Diseño e Interfaz en Penalti, Top Likes y Activadores (/penalti, /overlay-top-likes, /batalla-activadores): ", "Rediseño visual y optimización de contraste y animaciones en los overlays de Penalti y Top 5 Tap Tap (Top Likes), además de mejoras en Batalla Activadores y Batalla Normal V2."),

                createBulletItem("Migración de Imágenes a Google Cloud Storage (GCS) con Compresión WebP y Reducción de Egress: ", "Implementación del servicio storageService.js para alojar imágenes en GCS, compresión automática a formato WebP en el navegador (image-utils.js) para panel de control y gestor de regalos, script de migración masiva Base64 a GCS (migrateBase64ToGCS.js) y optimización de cachés en db.js y rankingResetService.js para reducir el consumo de egress de base de datos."),

                createBulletItem("Sincronización Automática de Rankings, Seguridad RLS en Supabase y Estabilidad de Dinámicas: ", "Sincronización automática cada 15 segundos y al iniciar sesión de los rankings diario, semanal y mensual desde historial_regalos (con índice compuesto y registro de ajustes manuales), habilitación automática de Row Level Security (RLS) en tablas del esquema public en Supabase, y protección de transiciones entre batallas y podio para desactivar dinámicas individuales en conflicto y blindar la lealtad de activadores."),

                createSectionTitle("3. LIQUIDACIÓN DE HONORARIOS"),
                createSummaryTable(
                    [
                        { text: "Ítem", width: 10, align: AlignmentType.CENTER },
                        { text: "Módulo / Entregable", width: 50, align: AlignmentType.LEFT },
                        { text: "Estado", width: 20, align: AlignmentType.CENTER },
                        { text: "Valor", width: 20, align: AlignmentType.RIGHT }
                    ],
                    [
                        ["01", "Paquete Completo de Diseño Temático Navideño (Todos los Overlays + Tecla N)", "Completado", "[ $ Indicar Valor ]"],
                        ["02", "Nueva Dinámica Elegir Equipo / Camiseta por Comentarios y Regalos (/elegir-equipo)", "Completado", "[ $ Indicar Valor ]"],
                        ["03", "Nueva Dinámica Ruleta + Sistema Multi-Ruleta con Persistencia (/ruleta)", "Completado", "[ $ Indicar Valor ]"],
                        ["04", "Efecto Confronto Gelado (Hielo Cristal Exclusivo Urban) + Panel en Vivo + Batalla PK", "Completado", "[ $ Indicar Valor ]"],
                        ["05", "Regalos Activadores en El Clásico y HUD Clásico con Switch de Visibilidad", "Completado", "[ $ Indicar Valor ]"],
                        ["06", "Mejoras Visuales y de Interfaz en Penalti, Top Likes y Activadores", "Completado", "[ $ Indicar Valor ]"],
                        ["07", "Migración de Imágenes a Google Cloud Storage (GCS), Compresión WebP y Egress", "Completado", "[ $ Indicar Valor ]"],
                        ["08", "Sincronización Automática de Rankings, Seguridad RLS Supabase y Estabilidad", "Completado", "[ $ Indicar Valor ]"],
                        ["--", "TOTAL A COBRAR (URBAN QUEENS):", "TOTAL", "[ $ TOTAL ]"]
                    ]
                ),

                ...createFooterSignature()
            ]
        }]
    });

    const buffer = await Packer.toBuffer(doc);
    const outputPath = path.join(__dirname, '..', 'Cuenta_de_Cobro_Urban_Queens_Dic2026.docx');
    fs.writeFileSync(outputPath, buffer);
    console.log(`✓ Archivo creado: ${outputPath}`);
}

async function main() {
    try {
        await buildCosmicDoc();
        await buildUrbanDoc();
        console.log('🎉 Documentos Word generados exitosamente para el período 10/11/2026 – 15/12/2026.');
    } catch (e) {
        console.error('Error generando documentos Word:', e);
    }
}

main();
