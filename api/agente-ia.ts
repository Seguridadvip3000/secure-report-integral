import { createClient } from '@supabase/supabase-js';

export const config = {
  runtime: 'edge',
};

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

INSTRUCCIONES CLAVE PARA COMUNICACIONES Y ÓRDENES:
1. Cuando el usuario pida avisar a las analistas sobre una renuncia (ej. "Comunícale a las analistas que Pedro Pérez renuncia hoy en Chacaíto"), busca en el CONTEXTO DE PLANTILLA si aparece ese oficial para incluir su cédula exacta, prepara la acción "REGISTRAR_EGRESO_ASISTENCIA" (o "ENVIAR_COMUNICACION") con roles_destino: ["analista", "rrhh"] y el proyecto exacto, e indica en "respuesta" que ya tienes listo el comunicado y el registro para ejecutarlo con un clic.
2. Cuando un líder pida notificar al cliente (ej. "Notifica al cliente que tenemos la plantilla completa"), usa roles_destino: ["cliente"] y el proyecto del líder.
3. Cuando Operaciones pida dar una orden a un líder (ej. "Dile al líder de Estacionamiento CCCT que el redoble de Pedro Pérez quedó sin efecto"), busca la cédula del oficial en la plantilla o en los redobles marcados hoy, usa tipo: "ANULAR_GUARDIA_EXTRA" (si está marcado hoy) o "ENVIAR_COMUNICACION", con roles_destino: ["lider"], proyecto: "ESTACIONAMIENTO CCCT" y redacta la instrucción operativa clara.
`;
export default async function handler(req: Request) {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Método no permitido' }), { status: 405 });
  }

  try {
    const body = await req.json();
    const {
      modo = 'CHAT',
      mensaje = '',
      usuario = {},
      rutaActual = '/',
      datosFormulario = null,
    } = body;

    const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      '';
    const geminiApiKey = String(process.env.GEMINI_API_KEY || '').trim();

    const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;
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

    if (supabase) {
      if (rol !== 'cliente') {
        const { data: hvActivas } = await supabase
          .from('alertas_hombre_vivo')
          .select('id, nombre_supervisor, proyecto, created_at')
          .eq('estado', 'ACTIVA');

        if (Array.isArray(hvActivas) && hvActivas.length > 0) {
          hvActivas.forEach((hv: any) => {
            alertasDetectadas.push({
              nivel: 'critica',
              titulo: `🚨 Alerta Hombre Vivo SIN ATENDER (${hv.proyecto})`,
              detalle: `Supervisor ${hv.nombre_supervisor} sin respuesta desde ${new Date(hv.created_at).toLocaleTimeString('es-VE')}.`,
              ruta: '/home-cecom',
            });
          });
        }
      }

      let qPlantilla = supabase
        .from('plantilla_proyectos')
        .select('cedula, nombres, apellidos, cargo, proyecto, turno, grupo, estado')
        .eq('estado', 'ACTIVO');

      if (!esRolGlobal && proyectosUsuario.length > 0) {
        qPlantilla = qPlantilla.in('proyecto', proyectosUsuario);
      }
      const { data: plantillaData } = await qPlantilla.limit(350);
      const listaPlantilla = Array.isArray(plantillaData) ? plantillaData : [];

      const proyectosUnicos = Array.from(new Set(listaPlantilla.map((p: any) => p.proyecto).filter(Boolean)));
      contextoVivo += `Proyectos activos en base de datos: ${proyectosUnicos.join(', ') || proyectosUsuario.join(', ')}.\n`;

      if (listaPlantilla.length > 0) {
        contextoVivo +=
          'Personal activo en plantilla (Cédula | Nombre | Cargo | Proyecto | Turno/Grupo):\n' +
          listaPlantilla
            .slice(0, 180)
            .map(
              (p: any) =>
                `- ${p.cedula} | ${p.nombres} ${p.apellidos} | ${p.cargo || 'OFICIAL'} | ${p.proyecto} | ${p.turno} G-${p.grupo}`
            )
            .join('\n') +
          '\n';
      }

      let qAsist = supabase
        .from('asistencias_diarias_oficiales')
        .select('proyecto, estatus, cedula, nombre_completo, turno, cargo')
        .eq('fecha', hoyLocal);
      if (!esRolGlobal && proyectosUsuario.length > 0) {
        qAsist = qAsist.in('proyecto', proyectosUsuario);
      }
      const { data: asistHoy } = await qAsist.limit(400);
      const listaAsistHoy = Array.isArray(asistHoy) ? asistHoy : [];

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

      if (asistentesHoy.length > 0) {
        contextoVivo +=
          `Personal presente/activo en guardia hoy (${hoyLocal}) [Total: ${asistentesHoy.length}]:\n` +
          asistentesHoy
            .slice(0, 150)
            .map(
              (a: any) =>
                `- ${a.nombre_completo} | ${a.cargo || 'OFICIAL'} | ${a.proyecto} | Turno: ${a.turno} | Estatus: ${a.estatus}`
            )
            .join('\n') +
          '\n';
      }

      if (rol !== 'cliente') {
        const extrasHoy = listaAsistHoy.filter((a: any) =>
          ['PAGO DE GUARDIA', 'SERVICIO ESPECIAL MIXTO', 'SERVICIO ESPECIAL DIURNO/NOCTURNO', 'SERVICIO ESPECIAL PROPIO'].includes(
            String(a.estatus || '').toUpperCase()
          )
        );
        if (extrasHoy.length > 0) {
          contextoVivo +=
            'Redobles / Pagos de Guardia / Servicios Especiales marcados hoy:\n' +
            extrasHoy
              .map((e: any) => `- ${e.nombre_completo} (${e.cedula}) en ${e.proyecto}: ${e.estatus}`)
              .join('\n') +
            '\n';
        }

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

        const hace30d = new Date(Date.now() - 30 * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });
        let qFaltas = supabase
          .from('asistencias_diarias_oficiales')
          .select('cedula, nombre_completo, proyecto')
          .eq('estatus', 'FALTA INJUSTIFICADA')
          .gte('fecha', hace30d);
        if (!esRolGlobal && proyectosUsuario.length > 0) {
          qFaltas = qFaltas.in('proyecto', proyectosUsuario);
        }
        const { data: faltas30 } = await qFaltas.limit(500);
        const conteoFaltas: Record<string, { nombre: string; proyecto: string; count: number }> = {};
        (Array.isArray(faltas30) ? faltas30 : []).forEach((f: any) => {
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

        if (['analista', 'rrhh', 'directiva', 'administrador', 'admin'].includes(rol)) {
          const { data: asistAyer } = await supabase
            .from('asistencias_diarias_oficiales')
            .select('proyecto')
            .eq('fecha', ayerLocal);
          const { data: cierresAyer } = await supabase
            .from('cierres_asistencia_diaria')
            .select('proyecto')
            .eq('fecha', ayerLocal)
            .eq('cerrado', true);

          const proysConAsistAyer = new Set((asistAyer || []).map((x: any) => x.proyecto));
          const proysCerradosAyer = new Set((cierresAyer || []).map((x: any) => x.proyecto));
          const sinCerrar = Array.from(proysConAsistAyer).filter((p) => !proysCerradosAyer.has(p));

          if (sinCerrar.length > 0) {
            alertasDetectadas.push({
              nivel: 'advertencia',
              titulo: `🔒 ${sinCerrar.length} proyecto(s) sin cerrar asistencia de ayer (${ayerLocal})`,
              detalle: `Pendientes por cerrar: ${sinCerrar.slice(0, 5).join(', ')}.`,
              ruta: '/home-analista',
            });
          }
        }
      }
    }

    if (modo === 'AUDITORIA_SILENCIOSA') {
      return new Response(
        JSON.stringify({ ok: true, alertas: alertasDetectadas }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (!geminiApiKey) {
      return new Response(
        JSON.stringify({
          respuesta:
            'Soy Matthi. Falta configurar la variable GEMINI_API_KEY en Vercel para activar el motor en la nube.',
          alertas: alertasDetectadas,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const promptUsuario =
      modo === 'REDACTAR_REPORTE'
        ? `MODO REDACTOR DE REPORTE DE NOVEDAD.
Datos actuales del formulario: ${JSON.stringify(datosFormulario || {})}.
Relato o dictado del usuario: "${mensaje}".
Redacta el título técnico en mayúsculas y el desarrollo formal de la novedad en tercera persona, claro, cronológico y profesional. Devuelve el objeto JSON con "reporte_estructurado" completo.`
        : `CONTEXTO OPERATIVO EN TIEMPO REAL:\n${contextoVivo}\nORDEN O CONSULTA DEL USUARIO:\n"${mensaje}"`;

    const modelos = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-latest'];
    let textoRespuestaIA = '';
    let ultimoErrorGemini = '';

    const apiKeyLimpia = String(process.env.GEMINI_API_KEY || '').replace(/[^\x21-\x7E]/g, '').trim();

    for (const modelo of modelos) {
      try {
        const resp = await fetch(
          `https://googleapis.com{modelo}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKeyLimpia,
            },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: SYSTEM_PROMPT_MATTHI }] },
              contents: [{ role: 'user', parts: [{ text: promptUsuario }] }],
              generationConfig: {
                temperature: 0.25,
                responseMimeType: 'application/json',
              },
            }),
          }
        );

        const dataJson = await resp.json();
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
        ? `No pude conectar con Gemini (${ultimoErrorGemini}). Verifica tu clave GEMINI_API_KEY en Vercel.`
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
      await supabase.from('historial_agente_ia').insert([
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
      ]);
    }

    return new Response(
      JSON.stringify({
        ok: true,
        respuesta: parsed.respuesta,
        accion_sugerida: parsed.accion_sugerida || null,
        reporte_estructurado: parsed.reporte_estructurado || null,
        alertas: alertasDetectadas,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (error: any) {
    return new Response(
      JSON.stringify({
        ok: false,
        respuesta: 'Matthi detectó un error de conexión. Verifica tu señal e intenta nuevamente.',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
