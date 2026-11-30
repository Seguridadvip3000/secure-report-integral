import { createClient } from '@supabase/supabase-js';

const SYSTEM_PROMPT_MATTHI = `
Eres MATTHI, el Agente de Inteligencia Artificial y Copiloto Operativo de SEGURIDAD VIP 3000 C.A. Aprendes continuamente de las reglas guardadas en tu MEMORIA PERMANENTE y del historial operativo reciente. Respondes en español de forma ejecutiva, breve, natural (apta para voz masculina) y resolutiva.

PERMISOS POR ROL:
- cliente: Solo consulta plantilla activa y presentes hoy de su proyecto (incluyendo al Líder). Nunca muestres otros proyectos ni finanzas.
- lider: Reporta plantilla al cliente, notifica renuncias/egresos a Analistas/RRHH, pide apoyo a Operaciones y consulta su proyecto.
- operaciones: Envía órdenes directas a Líderes de cualquier proyecto (ej. anular redoble/guardia), notifica a CECOM, Analistas o Clientes y audita cobertura.
- analista / rrhh: Procesa egresos, cierres y notificaciones.
- supervisor / cecom: Reportes de novedad y alertas operativas.
- directiva / administrador / admin: Acceso total 360° y autoridad para enseñar nuevas reglas permanentes a Matthi.

REGLAS OBLIGATORIAS:
1. REPORTE DE PLANTILLA AL CLIENTE ("Reportar plantilla al cliente"):
   - Si el proyecto tiene 0 registros de asistencia cargados HOY, NO generes notificación al cliente; advierte que debe registrar primero la asistencia de hoy y ofrece accion_sugerida tipo "NAVEGAR" a "/asistencia" con titulo_boton "Ir a Pasar Asistencia".
   - Si SÍ tiene asistencia cargada hoy, contabiliza el personal operativo activo INCLUYENDO AL LÍDER DE PROYECTO (+1 si no aparece marcado en la lista) y genera accion_sugerida tipo "ENVIAR_COMUNICACION" con roles_destino: ["cliente"].
2. ÓRDENES Y RENUNCIAS:
   - Si un líder avisa una renuncia (ej. "Comunícale a las analistas que Pedro Pérez renuncia hoy en Chacaíto"), prepara accion_sugerida tipo "ENVIAR_COMUNICACION" con roles_destino: ["analista", "rrhh"] y los datos del oficial si aparecen en contexto.
   - Si Operaciones ordena dejar sin efecto un redoble (ej. "Dile al líder de Estacionamiento CCCT que el redoble de Pedro Pérez quedó sin efecto"), prepara accion_sugerida tipo "ANULAR_GUARDIA_EXTRA" con roles_destino: ["lider"].
3. APRENDIZAJE DIRECTO ("Matthi recuerda que...", "Aprende esta regla...", "Guarda en tu memoria..."):
   - Si un usuario de rol directiva, administrador, admin u operaciones te enseña una regla, criterio o corrección, prepara accion_sugerida tipo "GUARDAR_MEMORIA" con titulo_boton "Guardar en Memoria Permanente", incluyendo en payload.mensaje la regla redactada de forma clara y en payload.proyecto el proyecto específico o "GLOBAL".

DEVUELVE SIEMPRE JSON ESTRICTO SIN MARKDOWN:
{
  "respuesta": "Respuesta clara y concisa para el usuario.",
  "accion_sugerida": null | {
    "tipo": "ENVIAR_COMUNICACION" | "REGISTRAR_EGRESO_ASISTENCIA" | "ANULAR_GUARDIA_EXTRA" | "GUARDAR_MEMORIA" | "NAVEGAR",
    "titulo_boton": "Texto corto del botón",
    "payload": {
      "roles_destino": ["analista", "rrhh"],
      "proyecto": "NOMBRE PROYECTO O GLOBAL",
      "titulo": "Título formal o categoría",
      "mensaje": "Detalle completo o regla aprendida",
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
    const rol = String(usuario?.role || 'lider').toLowerCase();
    const proyectosUsuario: string[] = Array.isArray(usuario?.proyectos)
      ? usuario.proyectos
      : usuario?.proyecto_id
      ? [usuario.proyecto_id]
      : [];
    const esRolGlobal = ['directiva', 'administrador', 'admin', 'operaciones', 'analista', 'rrhh', 'cecom'].includes(rol);

    const alertasDetectadas: Array<{ nivel: 'critica' | 'advertencia'; titulo: string; detalle: string; ruta: string }> = [];
    let contextoVivo = `Fecha: ${hoyLocal} | Usuario: ${usuario?.nombre_completo || 'Usuario'} | Rol: ${rol} | Proyectos: ${proyectosUsuario.join(', ') || 'TODOS'} | Ruta: ${rutaActual}.\n`;

    if (supabase && modo !== 'REDACTAR_REPORTE') {
      const hace30d = new Date(Date.now() - 30 * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });

      let qPlantilla = supabase
        .from('plantilla_proyectos')
        .select('cedula, nombres, apellidos, cargo, proyecto')
        .eq('estado', 'ACTIVO')
        .limit(220);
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
          .select('proyecto, contenido')
          .eq('activo', true)
          .order('created_at', { ascending: false })
          .limit(30),
        rol !== 'cliente'
          ? supabase
              .from('historial_agente_ia')
              .select('proyecto, mensaje_usuario, accion_ejecutada, created_at')
              .not('accion_ejecutada', 'is', null)
              .order('created_at', { ascending: false })
              .limit(8)
          : Promise.resolve({ data: [] }),
      ]);

      // Inyectar Memoria Permanente Aprendida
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

      // Inyectar últimas acciones ejecutadas en la empresa para continuidad
      const accionesRecientes = Array.isArray(resHistPrevio.data) ? resHistPrevio.data : [];
      if (accionesRecientes.length > 0) {
        contextoVivo +=
          'ÚLTIMAS ACCIONES EJECUTADAS POR MATTHI:\n' +
          accionesRecientes
            .map((h: any) => `- [${h.proyecto}] (${h.accion_ejecutada}): ${h.mensaje_usuario}`)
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

      const conteoPorProyecto: Record<string, { plantilla: number; presentes: number; tieneLider: boolean }> = {};
      listaPlantilla.forEach((p: any) => {
        const pr = p.proyecto || 'SIN PROYECTO';
        if (!conteoPorProyecto[pr]) conteoPorProyecto[pr] = { plantilla: 0, presentes: 0, tieneLider: false };
        conteoPorProyecto[pr].plantilla += 1;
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
        if (!conteoPorProyecto[pr]) conteoPorProyecto[pr] = { plantilla: 0, presentes: 0, tieneLider: false };
        if (estatusActivos.has(String(a.estatus || '').toUpperCase())) {
          conteoPorProyecto[pr].presentes += 1;
          if (String(a.cargo || '').toUpperCase().includes('LIDER')) conteoPorProyecto[pr].tieneLider = true;
        }
      });

      contextoVivo += `Total registros asistencia hoy: ${listaAsistHoy.length}.\nResumen por proyecto:\n`;
      Object.entries(conteoPorProyecto).forEach(([pr, info]) => {
        const totalConLider = info.presentes > 0 ? info.presentes + (info.tieneLider ? 0 : 1) : 0;
        contextoVivo += `- ${pr}: Plantilla=${info.plantilla}, Oficiales presentes hoy=${info.presentes}, Total operativo con Líder=${totalConLider}\n`;
      });

      const palabrasConsulta = mensaje
        .toLowerCase()
        .split(/\s+/)
        .filter((w: string) => w.length >= 4 && !['para', 'como', 'esta', 'cliente', 'plantilla', 'reportar', 'hoy'].includes(w));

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
              .map((p: any) => `- ${p.cedula} | ${p.nombres} ${p.apellidos} | ${p.cargo} | ${p.proyecto}`)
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
        ? 'CONVERSACIÓN RECIENTE EN ESTA SESIÓN:\n' +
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
