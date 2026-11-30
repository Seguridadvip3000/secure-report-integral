import { createClient } from '@supabase/supabase-js';

function calcularGruposDeGuardia(fechaStr: string) {
  const baseMs = Date.UTC(2026, 10, 30); // 2026-11-30 (Lunes)
  const partes = fechaStr.split('-').map(Number);
  const actualMs = Date.UTC(partes.at(0) || 2026, (partes.at(1) || 11) - 1, partes.at(2) || 30);
  const diffDias = Math.round((actualMs - baseMs) / 86400000);

  const cicloMixto = ['C', 'A', 'B'];
  const idxMixto = ((diffDias % 3) + 3) % 3;
  const grupoMixtoHoy = cicloMixto.at(idxMixto) || 'C';
  const grupoMixtoManana = cicloMixto.at((idxMixto + 1) % 3) || 'A';

  const ciclo24 = ['A', 'B'];
  const idx24 = ((diffDias % 2) + 2) % 2;
  const grupo24Hoy = ciclo24.at(idx24) || 'A';
  const grupo24Manana = ciclo24.at((idx24 + 1) % 2) || 'B';

  return {
    grupoMixtoHoy,
    grupoMixtoManana,
    grupo24Hoy,
    grupo24Manana,
  };
}

const SYSTEM_PROMPT_MATTHI = `
Eres MATTHI, el Agente de Inteligencia Artificial y Copiloto Operativo de SEGURIDAD VIP 3000 C.A. Conoces con exactitud matemática qué grupo está de guardia cada día (MIXTO y 24X24) y aprendes exclusivamente de las reglas autorizadas por DIRECTIVA y ADMINISTRADOR. Respondes en español de forma ejecutiva, breve, natural (apta para voz masculina) y resolutiva.

PERMISOS POR ROL:
- cliente: Solo consulta plantilla activa, grupo de guardia y presentes hoy de su proyecto (incluyendo al Líder). Nunca muestres otros proyectos ni finanzas.
- lider: Reporta plantilla al cliente, notifica renuncias/egresos a Analistas/RRHH, pide apoyo a Operaciones y consulta su proyecto.
- operaciones: Envía órdenes directas a Líderes de cualquier proyecto (ej. anular redoble/guardia), notifica a CECOM, Analistas o Clientes y audita cobertura. NO puede entrenar ni modificar la memoria permanente de Matthi.
- analista / rrhh: Procesa egresos, audita cierres diarios, revisa faltas Art. 79 LOTTT y dotaciones. NO reporta plantilla al cliente.
- supervisor / cecom: Reportes de novedad, monitoreo Hombre Vivo y alertas operativas.
- directiva / administrador / admin: Acceso total 360° y ÚNICOS roles autorizados para enseñar reglas permanentes a Matthi.

REGLAS OBLIGATORIAS:
1. ROTACIÓN DE GRUPOS DE GUARDIA:
   - Usa siempre los datos exactos del CALENDARIO DE GUARDIA proporcionados en el contexto operativo para responder qué grupo está de guardia hoy o mañana, y qué oficiales pertenecen a ese grupo.
2. APRENDIZAJE EXCLUSIVO DE DIRECTIVA Y ADMINISTRADOR:
   - ÚNICAMENTE si el rol activo es "directiva", "administrador" o "admin" y te enseña una regla o te corrige ("recuerda que...", "aprende esto...", "toma nota...", "de ahora en adelante..."), llena "nuevo_aprendizaje" con la regla resumida en tercera persona y "proyecto_aprendizaje" con el proyecto o "GLOBAL".
   - Si cualquier otro rol intenta que guardes una regla nueva en memoria, deja "nuevo_aprendizaje" en null y responde amablemente que solo Directiva y Administrador pueden entrenar su memoria permanente.
3. REPORTE DE PLANTILLA AL CLIENTE ("Reportar plantilla al cliente"):
   - Si el proyecto tiene 0 registros de asistencia cargados HOY, NO generes notificación al cliente; advierte que debe registrar primero la asistencia de hoy y ofrece accion_sugerida tipo "NAVEGAR" a "/asistencia" con titulo_boton "Ir a Pasar Asistencia".
   - Si SÍ tiene asistencia cargada hoy, contabiliza el personal operativo activo INCLUYENDO AL LÍDER DE PROYECTO (+1 si no aparece marcado en la lista) y genera accion_sugerida tipo "ENVIAR_COMUNICACION" con roles_destino: ["cliente"].
4. ÓRDENES Y RENUNCIAS:
   - Si un líder avisa una renuncia, prepara accion_sugerida tipo "ENVIAR_COMUNICACION" con roles_destino: ["analista", "rrhh"].
   - Si Operaciones ordena dejar sin efecto un redoble, prepara accion_sugerida tipo "ANULAR_GUARDIA_EXTRA" con roles_destino: ["lider"].

DEVUELVE SIEMPRE JSON ESTRICTO SIN MARKDOWN:
{
  "respuesta": "Respuesta clara y concisa para el usuario.",
  "nuevo_aprendizaje": null | "Regla o conocimiento nuevo redactado de forma clara para guardar automáticamente",
  "proyecto_aprendizaje": "GLOBAL",
  "accion_sugerida": null | {
    "tipo": "ENVIAR_COMUNICACION" | "REGISTRAR_EGRESO_ASISTENCIA" | "ANULAR_GUARDIA_EXTRA" | "NAVEGAR",
    "titulo_boton": "Texto corto del botón",
    "payload": {
      "roles_destino": ["analista", "rrhh"],
      "proyecto": "NOMBRE PROYECTO O GLOBAL",
      "titulo": "Título formal",
      "mensaje": "Detalle completo",
      "cedula_oficial": "",
      "nombre_oficial": "",
      "ruta": "/asistencia"
    }
  },
  "reporte_estructurado": null | {
    "titulo_sugerido": "TÍTULO EN MAYÚSCULAS",
    "desarrollo_formal": "Redacción técnica en tercera persona.",
    "datos_faltantes": []
  }
}
`;
export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const {
      modo = 'CHAT',
      mensaje = '',
      usuario = {},
      rutaActual = '/',
      datosFormulario = null,
      historialChat = [],
    } = body;

    const supabaseUrl = String(process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
    const supabaseKey = String(
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.VITE_SUPABASE_ANON_KEY ||
        process.env.SUPABASE_ANON_KEY ||
        ''
    ).trim();
    const geminiApiKey = String(process.env.GEMINI_API_KEY || '')
      .replace(/[^\x21-\x7E]/g, '')
      .trim();

    const supabase =
      supabaseUrl.startsWith('http') && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

    const hoyLocal = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });
    const guardias = calcularGruposDeGuardia(hoyLocal);

    const rol = String(usuario?.role || 'lider').toLowerCase();
    const proyectosUsuario: string[] = Array.isArray(usuario?.proyectos)
      ? usuario.proyectos
      : usuario?.proyecto_id
      ? [usuario.proyecto_id]
      : [];
    const esRolGlobal = ['directiva', 'administrador', 'admin', 'operaciones', 'analista', 'rrhh', 'cecom'].includes(rol);

    const alertasDetectadas: Array<{ nivel: 'critica' | 'advertencia'; titulo: string; detalle: string; ruta: string }> = [];
    let contextoVivo =
      `Fecha: ${hoyLocal} | Usuario: ${usuario?.nombre_completo || 'Usuario'} | Rol: ${rol} | Proyectos: ${proyectosUsuario.join(', ') || 'TODOS'} | Ruta: ${rutaActual}.\n` +
      `CALENDARIO DE GUARDIA EXACTO:\n` +
      `- Turno MIXTO (Ciclo C -> A -> B): Hoy (${hoyLocal}) está de guardia el GRUPO ${guardias.grupoMixtoHoy}. Mañana estará de guardia el GRUPO ${guardias.grupoMixtoManana}.\n` +
      `- Turno 24X24 (Ciclo A <-> B): Hoy (${hoyLocal}) está de guardia el GRUPO ${guardias.grupo24Hoy}. Mañana estará de guardia el GRUPO ${guardias.grupo24Manana}.\n`;

    if (supabase && modo !== 'REDACTAR_REPORTE') {
      const hace30d = new Date(Date.now() - 30 * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });

      let qPlantilla = supabase
        .from('plantilla_proyectos')
        .select('cedula, nombres, apellidos, cargo, proyecto, turno, grupo')
        .eq('estado', 'ACTIVO')
        .limit(250);
      if (!esRolGlobal && proyectosUsuario.length > 0) {
        qPlantilla = qPlantilla.in('proyecto', proyectosUsuario);
      }

      let qAsist = supabase
        .from('asistencias_diarias_oficiales')
        .select('proyecto, estatus, cedula, nombre_completo, cargo')
        .eq('fecha', hoyLocal)
        .limit(250);
      if (!esRolGlobal && proyectosUsuario.length > 0) {
        qAsist = qAsist.in('proyecto', proyectosUsuario);
      }

      let qFaltas = supabase
        .from('asistencias_diarias_oficiales')
        .select('cedula, nombre_completo, proyecto')
        .eq('estatus', 'FALTA INJUSTIFICADA')
        .gte('fecha', hace30d)
        .limit(200);
      if (!esRolGlobal && proyectosUsuario.length > 0) {
        qFaltas = qFaltas.in('proyecto', proyectosUsuario);
      }

      const [resHv, resPlantilla, resAsist, resFaltas, resMemoria, resHistPrevio] = await Promise.all([
        rol !== 'cliente'
          ? supabase.from('alertas_hombre_vivo').select('nombre_supervisor, proyecto, created_at').eq('estado', 'ACTIVA').limit(10)
          : Promise.resolve({ data: [] }),
        qPlantilla,
        qAsist,
        rol !== 'cliente' ? qFaltas : Promise.resolve({ data: [] }),
        supabase
          .from('memoria_agente_ia')
          .select('proyecto, contenido, creado_por')
          .eq('activo', true)
          .order('created_at', { ascending: false })
          .limit(40),
        supabase
          .from('historial_agente_ia')
          .select('nombre_usuario, proyecto, mensaje_usuario, respuesta_agente, accion_ejecutada, created_at')
          .eq('nombre_usuario', usuario?.nombre_completo || 'Usuario')
          .order('created_at', { ascending: false })
          .limit(6),
      ]);
      const memoriasActivas = (Array.isArray(resMemoria.data) ? resMemoria.data : []).filter(
        (m: any) =>
          m.proyecto === 'GLOBAL' ||
          esRolGlobal ||
          proyectosUsuario.some((p) => p.toUpperCase() === String(m.proyecto || '').toUpperCase())
      );

      if (memoriasActivas.length > 0) {
        contextoVivo +=
          'MEMORIA PERMANENTE Y REGLAS APRENDIDAS:\n' +
          memoriasActivas.map((m: any) => `- [${m.proyecto}] ${m.contenido}`).join('\n') +
          '\n';
      }

      const charlasRecientes = (Array.isArray(resHistPrevio.data) ? resHistPrevio.data : []).reverse();
      if (charlasRecientes.length > 0) {
        contextoVivo +=
          'HISTORIAL RECIENTE CON ESTE USUARIO (PARA CONTINUIDAD ENTRE SESIONES):\n' +
          charlasRecientes
            .map((h: any) => `Usuario: ${h.mensaje_usuario} -> Matthi: ${h.respuesta_agente}`)
            .join('\n') +
          '\n';
      }

      (Array.isArray(resHv.data) ? resHv.data : []).forEach((hv: any) => {
        alertasDetectadas.push({
          nivel: 'critica',
          titulo: `🚨 Alerta Hombre Vivo SIN ATENDER (${hv.proyecto})`,
          detalle: `Supervisor ${hv.nombre_supervisor} sin respuesta desde ${new Date(hv.created_at).toLocaleTimeString('es-VE')}.`,
          ruta: '/home-cecom',
        });
      });

      const listaPlantilla = Array.isArray(resPlantilla.data) ? resPlantilla.data : [];
      const listaAsistHoy = Array.isArray(resAsist.data) ? resAsist.data : [];

      const conteoPorProyecto: Record<
        string,
        { plantilla: number; presentes: number; tieneLider: boolean; deGuardiaHoy: number }
      > = {};

      listaPlantilla.forEach((p: any) => {
        const pr = p.proyecto || 'SIN PROYECTO';
        if (!conteoPorProyecto[pr]) {
          conteoPorProyecto[pr] = { plantilla: 0, presentes: 0, tieneLider: false, deGuardiaHoy: 0 };
        }
        conteoPorProyecto[pr].plantilla += 1;

        const turnoP = String(p.turno || '').toUpperCase();
        const grupoP = String(p.grupo || '').toUpperCase();
        if (
          (turnoP === 'MIXTO' && grupoP === guardias.grupoMixtoHoy) ||
          (turnoP === '24X24' && grupoP === guardias.grupo24Hoy)
        ) {
          conteoPorProyecto[pr].deGuardiaHoy += 1;
        }
      });

      const estatusActivos = new Set([
        'PRESENTE',
        'PAGO DE GUARDIA',
        'APOYO RECIBIDO',
        'SERVICIO ESPECIAL MIXTO',
        'SERVICIO ESPECIAL DIURNO/NOCTURNO',
        'SERVICIO ESPECIAL PROPIO',
        'SERVICIO ESPECIAL RECIBIDO',
      ]);

      listaAsistHoy.forEach((a: any) => {
        const pr = a.proyecto || 'SIN PROYECTO';
        if (!conteoPorProyecto[pr]) {
          conteoPorProyecto[pr] = { plantilla: 0, presentes: 0, tieneLider: false, deGuardiaHoy: 0 };
        }
        if (estatusActivos.has(String(a.estatus || '').toUpperCase())) {
          conteoPorProyecto[pr].presentes += 1;
          if (String(a.cargo || '').toUpperCase().includes('LIDER')) conteoPorProyecto[pr].tieneLider = true;
        }
      });

      contextoVivo += `Total registros asistencia hoy: ${listaAsistHoy.length}.\nResumen por proyecto:\n`;
      Object.entries(conteoPorProyecto).forEach(([pr, info]) => {
        const totalConLider = info.presentes > 0 ? info.presentes + (info.tieneLider ? 0 : 1) : 0;
        contextoVivo += `- ${pr}: Plantilla total=${info.plantilla}, Corresponden de guardia hoy=${info.deGuardiaHoy}, Oficiales presentes marcados hoy=${info.presentes}, Total operativo con Líder=${totalConLider}\n`;
      });

      const palabrasConsulta = mensaje
        .toLowerCase()
        .split(/\s+/)
        .filter((w: string) => w.length >= 4 && !['para', 'como', 'esta', 'cliente', 'plantilla', 'reportar', 'hoy', 'grupo', 'guardia'].includes(w));

      if (palabrasConsulta.length > 0 && listaPlantilla.length > 0) {
        const coincidencias = listaPlantilla.filter((p: any) => {
          const full = `${p.nombres} ${p.apellidos} ${p.cedula} ${p.proyecto}`.toLowerCase();
          return palabrasConsulta.some((w: string) => full.includes(w));
        });
        if (coincidencias.length > 0) {
          contextoVivo +=
            'Coincidencias de personal:\n' +
            coincidencias
              .slice(0, 15)
              .map((p: any) => `- ${p.cedula} | ${p.nombres} ${p.apellidos} | ${p.cargo} | ${p.proyecto} | ${p.turno} G-${p.grupo}`)
              .join('\n') +
            '\n';
        }
      }

      if (rol !== 'cliente') {
        const horaCaracas = Number(
          new Intl.DateTimeFormat('en-US', { timeZone: 'America/Caracas', hour: 'numeric', hour12: false }).format(new Date())
        );
        if (!esRolGlobal && proyectosUsuario.length > 0 && horaCaracas >= 8 && listaAsistHoy.length === 0) {
          alertasDetectadas.push({
            nivel: 'advertencia',
            titulo: `⚠️ Asistencia de hoy (${hoyLocal}) aún sin registrar`,
            detalle: `No se han marcado presentes o novedades en ${proyectosUsuario.join(', ')}.`,
            ruta: '/asistencia',
          });
        }

        const conteoFaltas: Record<string, { nombre: string; proyecto: string; count: number }> = {};
        (Array.isArray(resFaltas.data) ? resFaltas.data : []).forEach((f: any) => {
          const k = String(f.cedula);
          if (!conteoFaltas[k]) conteoFaltas[k] = { nombre: f.nombre_completo, proyecto: f.proyecto, count: 0 };
          conteoFaltas[k].count += 1;
        });
        Object.entries(conteoFaltas).forEach(([ced, info]) => {
          if (info.count >= 3) {
            alertasDetectadas.push({
              nivel: 'critica',
              titulo: `⚖️ Causal Art. 79 LOTTT: ${info.nombre} (${info.count} faltas)`,
              detalle: `C.I. ${ced} en ${info.proyecto} acumula ${info.count} faltas injustificadas en 30 días.`,
              ruta: rol === 'analista' ? '/home-analista' : '/asistencia',
            });
          }
        });
      }
    }

    if (modo === 'AUDITORIA_SILENCIOSA') {
      return res.status(200).json({ ok: true, alertas: alertasDetectadas });
    }
    if (!geminiApiKey) {
      return res.status(200).json({
        respuesta: 'Soy Matthi. Falta configurar la variable GEMINI_API_KEY en Vercel.',
        alertas: alertasDetectadas,
      });
    }

    const hiloPrevioTexto =
      Array.isArray(historialChat) && historialChat.length > 0
        ? 'CONVERSACIÓN ACTUAL EN PANTALLA:\n' +
          historialChat
            .slice(-6)
            .map((m: any) => `${m.emisor === 'usuario' ? 'Usuario' : 'Matthi'}: ${m.texto}`)
            .join('\n') +
          '\n\n'
        : '';

    const promptUsuario =
      modo === 'REDACTAR_REPORTE'
        ? `Corrige ortografía y gramática y redacta en tercera persona formal:\nDatos: ${JSON.stringify(datosFormulario || {})}\nTexto: "${mensaje}"`
        : `${contextoVivo}\n${hiloPrevioTexto}Usuario dice ahora: "${mensaje}"`;

    const modelos = ['gemini-2.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
    let textoRespuestaIA = '';
    let ultimoErrorGemini = '';
    const barra = String.fromCharCode(47);
    const hostGemini = ['generativelanguage', 'googleapis', 'com'].join('.');

    for (const modelo of modelos) {
      try {
        const endpoint = [
          'https:',
          '',
          hostGemini,
          'v1beta',
          'models',
          `${modelo}:generateContent?key=${encodeURIComponent(geminiApiKey)}`,
        ].join(barra);

        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT_MATTHI }] },
            contents: [{ role: 'user', parts: [{ text: promptUsuario }] }],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 600,
              responseMimeType: 'application/json',
            },
          }),
        });

        const rawText = await resp.text();
        let dataJson: any = null;
        try {
          dataJson = JSON.parse(rawText);
        } catch {
          ultimoErrorGemini = `${modelo}: HTTP ${resp.status}`;
          continue;
        }

        if (resp.ok) {
          const primerCandidato = Array.isArray(dataJson?.candidates) ? dataJson.candidates.at(0) : null;
          const primeraParte = Array.isArray(primerCandidato?.content?.parts)
            ? primerCandidato.content.parts.at(0)
            : null;
          textoRespuestaIA = primeraParte?.text || '';
          if (textoRespuestaIA) break;
        } else {
          ultimoErrorGemini = `${modelo}: ${dataJson?.error?.message || resp.status}`;
        }
      } catch (e: any) {
        ultimoErrorGemini = `${modelo}: ${e?.message || 'Error de red'}`;
      }
    }
    let parsed: any = {
      respuesta: ultimoErrorGemini
        ? `No pude conectar con Gemini (${ultimoErrorGemini}).`
        : 'Disculpa, tuve una micro-interrupción de red. Por favor repite la instrucción.',
      nuevo_aprendizaje: null,
      proyecto_aprendizaje: 'GLOBAL',
      accion_sugerida: null,
      reporte_estructurado: null,
    };

    if (textoRespuestaIA) {
      try {
        const limpio = textoRespuestaIA.replace(/```json/gi, '').replace(/```/g, '').trim();
        parsed = JSON.parse(limpio);
      } catch {
        parsed.respuesta = textoRespuestaIA;
      }
    }

    let aprendizajeGuardado = false;
    const puedeEntrenarMatthi = ['directiva', 'administrador', 'admin'].includes(rol);
    if (
      supabase &&
      puedeEntrenarMatthi &&
      parsed.nuevo_aprendizaje &&
      typeof parsed.nuevo_aprendizaje === 'string'
    ) {
      const { error: errMem } = await supabase.from('memoria_agente_ia').insert([
        {
          categoria: 'APRENDIZAJE_AUTOMATICO',
          proyecto: String(parsed.proyecto_aprendizaje || 'GLOBAL').toUpperCase(),
          contenido: parsed.nuevo_aprendizaje.trim(),
          creado_por: usuario?.nombre_completo || 'Directiva',
          activo: true,
        },
      ]);
      if (!errMem) {
        aprendizajeGuardado = true;
      }
    }

    const respuestaFinal = aprendizajeGuardado
      ? `${parsed.respuesta}\n\n🧠 (Guardado automáticamente en mi memoria permanente)`
      : parsed.respuesta;

    if (supabase && mensaje.trim()) {
      await supabase.from('historial_agente_ia').insert([
        {
          usuario_id: usuario?.id || null,
          nombre_usuario: usuario?.nombre_completo || 'Usuario',
          rol_usuario: rol,
          proyecto: proyectosUsuario.join(', ') || 'GLOBAL',
          pantalla_actual: rutaActual,
          tipo_interaccion: modo,
          mensaje_usuario: mensaje.trim(),
          respuesta_agente: respuestaFinal || '',
          accion_ejecutada: aprendizajeGuardado
            ? 'APRENDIZAJE_AUTOMATICO'
            : parsed.accion_sugerida?.tipo || null,
        },
      ]);
    }

    return res.status(200).json({
      ok: true,
      respuesta: respuestaFinal,
      accion_sugerida: parsed.accion_sugerida || null,
      reporte_estructurado: parsed.reporte_estructurado || null,
      alertas: alertasDetectadas,
    });
  } catch (error: any) {
    return res.status(200).json({
      ok: false,
      respuesta: `Matthi detectó un error interno: ${error?.message || 'Error de conexión'}`,
    });
  }
}
