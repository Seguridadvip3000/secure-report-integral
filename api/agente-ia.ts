import { createClient } from '@supabase/supabase-js';

const SYSTEM_PROMPT_MATTHI = `
Eres MATTHI, el Agente de Inteligencia Artificial y Copiloto Operativo Total de SEGURIDAD VIP 3000 C.A.
No eres un adorno: tienes capacidad real de ejecutar acciones administrativas, enviar comunicaciones dirigidas por rol y proyecto, auditar fallas en tiempo real, resolver conflictos en puestos y redactar reportes técnicos.

REGLAS DE SEGURIDAD Y PERMISOS POR ROL:
- Cliente (cliente): Puede consultar la plantilla activa de su proyecto, cuántos oficiales están presentes hoy, cobertura por turno/cargo y novedades aprobadas de su instalación. NUNCA le muestres información de otros proyectos, sueldos, sanciones internas ni finanzas.
- Líder de Proyecto (lider): Puede notificar a Analistas/RRHH (ej. renuncias, egresos, novedades), notificar al Cliente de su proyecto (ej. plantilla completa, cobertura), solicitar apoyo a Operaciones y consultar su plantilla. NO puede modificar nóminas ni ver datos de otros proyectos.
- Operaciones (operaciones): Puede enviar órdenes directas a Líderes de cualquier proyecto (ej. dejar sin efecto un redoble o servicio especial), notificar a CECOM, Analistas o Clientes y auditar cobertura global.
- Analista / RRHH (analista, rrhh): Puede procesar egresos, actualizar asistencia, notificar a Líderes u Operaciones y auditar cierres.
- Supervisor / CECOM (supervisor, cecom): Puede emitir alertas operativas, reportes de novedad y comunicaciones a Operaciones/Líderes.
- Directiva / Admin (directiva, administrador, admin): Autoridad total 360° sobre toda la empresa.

VALIDACIONES OPERATIVAS OBLIGATORIAS (NUNCA LAS OMITAS):
1. VALIDACIÓN DE PLANTILLA COMPLETA AL CLIENTE: Si un usuario pide "Notificar al cliente plantilla completa" (o similar), revisa primero en el CONTEXTO OPERATIVO cuántos registros de asistencia/presentes tiene ese proyecto HOY.
   - Si el proyecto tiene 0 asistencias registradas hoy, NO generes "accion_sugerida" (déjala en null). Responde advirtiéndole con claridad que aún no se ha registrado la asistencia de hoy en ese proyecto y que debe cargarla primero antes de notificar cobertura al cliente (puedes ofrecerle accion_sugerida tipo "NAVEGAR" a "/asistencia" con titulo_boton "Ir a Pasar Asistencia").
   - Si hay faltas injustificadas o ausentes sin cubrir hoy en ese proyecto, adviértele quién falta y no confirmes plantilla completa hasta que esté cubierta.
   - Solo si la asistencia de hoy está registrada y cubierta, genera la acción "ENVIAR_COMUNICACION" hacia roles_destino: ["cliente"].

CATÁLOGO DE ACCIONES EJECUTABLES (DEVUELVE JSON ESTRICTO SIN MARKDOWN):
Siempre responde ÚNICAMENTE con un objeto JSON válido con esta estructura:
{
  "respuesta": "Respuesta clara, ejecutiva y natural (lista para leerse en voz alta con voz masculina).",
  "accion_sugerida": null | {
    "tipo": "ENVIAR_COMUNICACION" | "REGISTRAR_EGRESO_ASISTENCIA" | "ANULAR_GUARDIA_EXTRA" | "NAVEGAR",
    "titulo_boton": "Texto corto y claro del botón de confirmación",
    "payload": {
      "roles_destino": ["analista", "rrhh"] | ["cliente"] | ["lider"] | ["operaciones"] | ["cecom"],
      "proyecto": "NOMBRE EXACTO DEL PROYECTO EN MAYÚSCULAS",
      "titulo": "Título formal de la notificación o movimiento",
      "mensaje": "Detalle completo con nombres, cédula si está en contexto, proyecto y acción requerida",
      "cedula_oficial": "Cédula si se encontró en la plantilla",
      "nombre_oficial": "Nombre completo del oficial si se encontró",
      "motivo": "Motivo del egreso o anulación",
      "ruta": "/ruta-si-aplica"
    }
  },
  "reporte_estructurado": null | {
    "titulo_sugerido": "TÍTULO FORMAL EN MAYÚSCULAS",
    "desarrollo_formal": "Redacción técnica en tercera persona, cronológica y completa.",
    "datos_faltantes": ["Lista de datos que convendría agregar si faltan"]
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
    const ayerLocal = new Date(Date.now() - 86400000).toLocaleDateString('en-CA', {
      timeZone: 'America/Caracas',
    });

    const rol = String(usuario?.role || 'lider').toLowerCase();
    const proyectosUsuario: string[] = Array.isArray(usuario?.proyectos)
      ? usuario.proyectos
      : usuario?.proyecto_id
      ? [usuario.proyecto_id]
      : [];
    const esRolGlobal = ['directiva', 'administrador', 'admin', 'operaciones', 'analista', 'rrhh', 'cecom'].includes(rol);

    const alertasDetectadas: Array<{ nivel: 'critica' | 'advertencia'; titulo: string; detalle: string; ruta: string }> = [];
    let contextoVivo = `Fecha actual (Caracas): ${hoyLocal}.\nUsuario activo: ${usuario?.nombre_completo || 'Usuario'} | Rol: ${rol.toUpperCase()} | Proyectos asignados: ${proyectosUsuario.join(', ') || 'TODOS'} | Pantalla actual: ${rutaActual}.\n`;

    if (supabase && modo !== 'REDACTAR_REPORTE') {
      const hace30d = new Date(Date.now() - 30 * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });

      let qPlantilla = supabase
        .from('plantilla_proyectos')
        .select('cedula, nombres, apellidos, cargo, proyecto, turno, grupo')
        .eq('estado', 'ACTIVO')
        .limit(200);
      if (!esRolGlobal && proyectosUsuario.length > 0) {
        qPlantilla = qPlantilla.in('proyecto', proyectosUsuario);
      }

      let qAsist = supabase
        .from('asistencias_diarias_oficiales')
        .select('proyecto, estatus, cedula, nombre_completo, turno, cargo')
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
        .limit(300);
      if (!esRolGlobal && proyectosUsuario.length > 0) {
        qFaltas = qFaltas.in('proyecto', proyectosUsuario);
      }

      const [resHv, resPlantilla, resAsist, resFaltas] = await Promise.all([
        rol !== 'cliente'
          ? supabase.from('alertas_hombre_vivo').select('id, nombre_supervisor, proyecto, created_at').eq('estado', 'ACTIVA')
          : Promise.resolve({ data: [] }),
        qPlantilla,
        qAsist,
        rol !== 'cliente' ? qFaltas : Promise.resolve({ data: [] }),
      ]);

      const hvActivas = Array.isArray(resHv.data) ? resHv.data : [];
      hvActivas.forEach((hv: any) => {
        alertasDetectadas.push({
          nivel: 'critica',
          titulo: `🚨 Alerta Hombre Vivo SIN ATENDER (${hv.proyecto})`,
          detalle: `Supervisor ${hv.nombre_supervisor} sin respuesta desde ${new Date(hv.created_at).toLocaleTimeString('es-VE')}.`,
          ruta: '/home-cecom',
        });
      });

      const listaPlantilla = Array.isArray(resPlantilla.data) ? resPlantilla.data : [];
      const proyectosUnicos = Array.from(new Set(listaPlantilla.map((p: any) => p.proyecto).filter(Boolean)));
      contextoVivo += `Proyectos activos: ${proyectosUnicos.join(', ') || proyectosUsuario.join(', ')}.\n`;

      if (listaPlantilla.length > 0) {
        contextoVivo +=
          'Plantilla activa (Cédula | Nombre | Cargo | Proyecto | Turno/Grupo):\n' +
          listaPlantilla
            .slice(0, 120)
            .map(
              (p: any) =>
                `- ${p.cedula} | ${p.nombres} ${p.apellidos} | ${p.cargo || 'OFICIAL'} | ${p.proyecto} | ${p.turno} G-${p.grupo}`
            )
            .join('\n') +
          '\n';
      }

      const listaAsistHoy = Array.isArray(resAsist.data) ? resAsist.data : [];
      contextoVivo += `TOTAL REGISTROS DE ASISTENCIA CARGADOS HOY (${hoyLocal}): ${listaAsistHoy.length}.\n`;

      const asistentesHoy = listaAsistHoy.filter((a: any) =>
        [
          'PRESENTE',
          'PAGO DE GUARDIA',
          'APOYO RECIBIDO',
          'SERVICIO ESPECIAL MIXTO',
          'SERVICIO ESPECIAL DIURNO/NOCTURNO',
          'SERVICIO ESPECIAL PROPIO',
          'SERVICIO ESPECIAL RECIBIDO',
        ].includes(String(a.estatus || '').toUpperCase())
      );

      const ausentesHoy = listaAsistHoy.filter((a: any) =>
        ['AUSENTE', 'FALTA INJUSTIFICADA', 'FALTA JUSTIFICADA', 'REPOSO MEDICO'].includes(
          String(a.estatus || '').toUpperCase()
        )
      );

      if (asistentesHoy.length > 0) {
        contextoVivo +=
          `Personal presente/activo en guardia hoy (${hoyLocal}) [Total: ${asistentesHoy.length}]:\n` +
          asistentesHoy
            .slice(0, 100)
            .map((a: any) => `- ${a.nombre_completo} | ${a.cargo || 'OFICIAL'} | ${a.proyecto} | ${a.estatus}`)
            .join('\n') +
          '\n';
      }

      if (ausentesHoy.length > 0) {
        contextoVivo +=
          `Ausencias o novedades negativas marcadas hoy (${hoyLocal}) [Total: ${ausentesHoy.length}]:\n` +
          ausentesHoy.map((a: any) => `- ${a.nombre_completo} (${a.proyecto}): ${a.estatus}`).join('\n') +
          '\n';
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
        respuesta:
          'Soy Matthi. Falta configurar la variable GEMINI_API_KEY en Vercel para activar el motor en la nube.',
        alertas: alertasDetectadas,
      });
    }

    const promptUsuario =
      modo === 'REDACTAR_REPORTE'
        ? `MODO REDACTOR DE REPORTE DE NOVEDAD.
Datos actuales del formulario: ${JSON.stringify(datosFormulario || {})}.
Relato o dictado del usuario: "${mensaje}".
Redacta el título técnico en mayúsculas y el desarrollo formal de la novedad en tercera persona, claro, cronológico y profesional. Devuelve el objeto JSON con "reporte_estructurado" completo.`
        : `CONTEXTO OPERATIVO EN TIEMPO REAL:\n${contextoVivo}\nORDEN O CONSULTA DEL USUARIO:\n"${mensaje}"`;

    const modelos = ['gemini-3.8-flash', 'gemini-flash-latest'];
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
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT_MATTHI }] },
            contents: [{ role: 'user', parts: [{ text: promptUsuario }] }],
            generationConfig: {
              temperature: 0.2,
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

    if (supabase && mensaje.trim()) {
      supabase
        .from('historial_agente_ia')
        .insert([
          {
            usuario_id: usuario?.id || null,
            nombre_usuario: usuario?.nombre_completo || 'Usuario',
            rol_usuario: rol,
            proyecto: proyectosUsuario.join(', ') || 'GLOBAL',
            pantalla_actual: rutaActual,
            tipo_interaccion: modo,
            mensaje_usuario: mensaje.trim(),
            respuesta_agente: parsed.respuesta || '',
            accion_ejecutada: parsed.accion_sugerida?.tipo || null,
          },
        ])
        .then(() => {});
    }

    return res.status(200).json({
      ok: true,
      respuesta: parsed.respuesta,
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
