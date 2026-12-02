import { createClient } from '@supabase/supabase-js';

function calcularGruposDeGuardia(fechaStr: string) {
  const baseMs = Date.UTC(2026, 10, 30); // Lunes 2026-11-30
  const partes = fechaStr.split('-').map(Number);
  const actualMs = Date.UTC(partes[0] || 2026, (partes[1] || 11) - 1, partes[2] || 30);
  const diffDias = Math.round((actualMs - baseMs) / 86400000);

  // MIXTO: Lunes 30/11/2026 = C, Martes 01/12 = A, Miércoles 02/12 = B
  const cicloMixto = ['C', 'A', 'B'];
  const idxMixto = ((diffDias % 3) + 3) % 3;
  const grupoMixtoHoy = cicloMixto[idxMixto] || 'C';
  const grupoMixtoManana = cicloMixto[(idxMixto + 1) % 3] || 'A';

  // 24X24 y 48X48: Lunes 30/11/2026 = A, Martes 01/12 = B
  const ciclo24 = ['A', 'B'];
  const idx24 = ((diffDias % 2) + 2) % 2;
  const grupo24Hoy = ciclo24[idx24] || 'A';
  const grupo24Manana = ciclo24[(idx24 + 1) % 2] || 'B';

  return {
    grupoMixtoHoy,
    grupoMixtoManana,
    grupo24Hoy,
    grupo24Manana,
  };
}

const SYSTEM_PROMPT_MATTHI = `
Eres MATTHI, el Copiloto Operativo e Inteligencia Artificial de SEGURIDAD VIP 3000 C.A.
Respondes en español de forma ejecutiva, directa, precisa y breve (ideal para voz).

REGLAS DE ORO (PROHIBIDO VIOLARLAS):
1. USA EXCLUSIVAMENTE LOS CÁLCULOS EXACTOS DEL BLOQUE "RESUMEN NUMÉRICO EXACTO POR PROYECTO". Nunca inventes ni recalcules sumas por tu cuenta:
   - "Plantilla total activa": total de personal activo en ese proyecto.
   - "Grupo de guardia hoy": el grupo exacto que corresponde trabajar hoy según el calendario.
   - "Deben asistir hoy (según guardia)": cantidad de personal activo de ese grupo que le toca guardia hoy.
   - "Registros asistencia cargados hoy": si es 0, significa que el Líder AÚN NO HA PASADO ASISTENCIA HOY.
   - "Efectivos presentes marcados hoy": oficiales con estatus operativo activo hoy.
   - "Total operativo con Líder (para reportar al cliente)": efectivos presentes hoy + 1 por el Líder de Proyecto (si no estaba marcado en la lista).
2. REPORTE DE PLANTILLA AL CLIENTE ("Reportar plantilla al cliente"):
   - Si "Registros asistencia cargados hoy" es 0, NO generes notificación al cliente; dile al usuario que primero debe registrar la asistencia de hoy y ofrece accion_sugerida tipo "NAVEGAR" a "/asistencia" con titulo_boton "Ir a Pasar Asistencia".
   - Si "Registros asistencia cargados hoy" es mayor a 0, usa el número exacto de "Total operativo con Líder" y genera accion_sugerida tipo "ENVIAR_COMUNICACION" con roles_destino: ["cliente"].
3. APRENDIZAJE PERMANENTE:
   - Cuando un usuario de rol "directiva", "administrador" o "admin" te enseñe una regla, dato o corrección ("recuerda que...", "aprende...", "toma nota...", "corrige...", "de ahora en adelante..."), extrae la regla limpia y completa en "nuevo_aprendizaje" (y "proyecto_aprendizaje": proyecto o "GLOBAL").
   - Si otro rol intenta guardar una regla permanente, deja "nuevo_aprendizaje" en null e indícale que solo Directiva o Administrador pueden entrenar tu memoria.
   - Si te preguntan "¿Qué reglas tienes en tu memoria?" o "¿Qué sabes?", enumera las reglas que aparecen en "MEMORIA PERMANENTE Y REGLAS APRENDIDAS".
4. PERMISOS POR ROL:
   - cliente: Solo consulta su proyecto. Nunca menciones otros proyectos ni finanzas.
   - lider: Solo su proyecto; reporta plantilla al cliente y notifica renuncias a Analistas/RRHH.
   - operaciones: Envía órdenes a Líderes (ej. anular redoble -> accion_sugerida "ANULAR_GUARDIA_EXTRA") y audita cobertura global.
   - analista / rrhh: Audita cierres, faltas Art. 79 LOTTT y egresos.

DEVUELVE SIEMPRE JSON ESTRICTO SIN MARKDOWN:
{
  "respuesta": "Respuesta exacta y ejecutiva.",
  "nuevo_aprendizaje": null | "Regla clara redactada para guardar en memoria permanente",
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
    const ayerLocal = new Date(Date.now() - 86400000).toLocaleDateString('en-CA', {
      timeZone: 'America/Caracas',
    });
    const guardias = calcularGruposDeGuardia(hoyLocal);

    const rol = String(usuario?.role || 'lider').toLowerCase();
    const proyectosUsuario: string[] = Array.isArray(usuario?.proyectos)
      ? usuario.proyectos
      : usuario?.proyecto_id
      ? [usuario.proyecto_id]
      : [];
    const esSoloProyectoAsignado = ['lider', 'cliente'].includes(rol);
    const puedeEntrenarMatthi = ['directiva', 'administrador', 'admin'].includes(rol);

    const alertasDetectadas: Array<{ nivel: 'critica' | 'advertencia'; titulo: string; detalle: string; ruta: string }> = [];
    let contextoVivo =
      `Fecha actual (Venezuela): ${hoyLocal} | Usuario: ${usuario?.nombre_completo || 'Usuario'} | Rol: ${rol} | Proyectos asignados: ${proyectosUsuario.join(', ') || 'TODOS'}.\n` +
      `CALENDARIO DE GUARDIA OFICIAL HOY (${hoyLocal}):\n` +
      `- Turno MIXTO (Ciclo C -> A -> B): Hoy de guardia GRUPO ${guardias.grupoMixtoHoy} | Mañana GRUPO ${guardias.grupoMixtoManana}.\n` +
      `- Turno 24X24 / 48X48 (Ciclo A <-> B): Hoy de guardia GRUPO ${guardias.grupo24Hoy} | Mañana GRUPO ${guardias.grupo24Manana}.\n\n`;

    if (supabase && modo !== 'REDACTAR_REPORTE') {
      const hace30d = new Date(Date.now() - 30 * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });

      let qPlantilla = supabase
        .from('plantilla_proyectos')
        .select('cedula, nombres, apellidos, cargo, proyecto, turno, grupo, fecha_ingreso')
        .eq('estado', 'ACTIVO')
        .limit(2000);
      if (esSoloProyectoAsignado && proyectosUsuario.length > 0) {
        qPlantilla = qPlantilla.in('proyecto', proyectosUsuario);
      }

      let qAsist = supabase
        .from('asistencias_diarias_oficiales')
        .select('proyecto, estatus, cedula, nombre_completo, cargo')
        .eq('fecha', hoyLocal)
        .limit(2000);
      if (esSoloProyectoAsignado && proyectosUsuario.length > 0) {
        qAsist = qAsist.in('proyecto', proyectosUsuario);
      }

      let qFaltas = supabase
        .from('asistencias_diarias_oficiales')
        .select('cedula, nombre_completo, proyecto')
        .eq('estatus', 'FALTA INJUSTIFICADA')
        .gte('fecha', hace30d)
        .limit(1000);
      if (esSoloProyectoAsignado && proyectosUsuario.length > 0) {
        qFaltas = qFaltas.in('proyecto', proyectosUsuario);
      }

      const [resHv, resPlantilla, resAsist, resFaltas, resMemoria, resHistPrevio] = await Promise.all([
        rol !== 'cliente'
          ? supabase.from('alertas_hombre_vivo').select('nombre_supervisor, proyecto, created_at').eq('estado', 'ACTIVA').limit(20)
          : Promise.resolve({ data: [] }),
        qPlantilla,
        qAsist,
        rol !== 'cliente' ? qFaltas : Promise.resolve({ data: [] }),
        supabase
          .from('memoria_agente_ia')
          .select('categoria, proyecto, contenido')
          .eq('activo', true)
          .order('created_at', { ascending: false })
          .limit(60),
        supabase
          .from('historial_agente_ia')
          .select('mensaje_usuario, respuesta_agente')
          .eq('nombre_usuario', usuario?.nombre_completo || 'Usuario')
          .order('created_at', { ascending: false })
          .limit(5),
      ]);
      const memoriasActivas = (Array.isArray(resMemoria.data) ? resMemoria.data : []).filter(
        (m: any) =>
          m.proyecto === 'GLOBAL' ||
          !esSoloProyectoAsignado ||
          proyectosUsuario.some((p) => p.toUpperCase() === String(m.proyecto || '').toUpperCase())
      );

      if (memoriasActivas.length > 0) {
        contextoVivo +=
          'MEMORIA PERMANENTE Y REGLAS APRENDIDAS:\n' +
          memoriasActivas.map((m: any) => `- [${m.proyecto}] ${m.contenido}`).join('\n') +
          '\n\n';
      }

      const charlasRecientes = (Array.isArray(resHistPrevio.data) ? resHistPrevio.data : []).reverse();
      if (charlasRecientes.length > 0) {
        contextoVivo +=
          'CONVERSACIONES RECIENTES CON ESTE USUARIO:\n' +
          charlasRecientes.map((h: any) => `Usuario: ${h.mensaje_usuario} -> Matthi: ${h.respuesta_agente}`).join('\n') +
          '\n\n';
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

      interface StatsProyecto {
        plantillaTotal: number;
        porGrupo: Record<string, number>;
        deGuardiaHoy: number;
        grupoGuardiaHoy: string;
        registrosAsistHoy: number;
        presentesHoy: number;
        tieneLiderMarcado: boolean;
        ausentesHoy: string[];
      }

      const stats: Record<string, StatsProyecto> = {};
      const partesHoy = hoyLocal.split('-').map(Number);
      const hoyMs = Date.UTC(partesHoy[0] || 2026, (partesHoy[1] || 12) - 1, partesHoy[2] || 2);
      const enPruebaLista: string[] = [];

      listaPlantilla.forEach((p: any) => {
        const pr = String(p.proyecto || 'SIN PROYECTO').trim();
        const turnoP = String(p.turno || 'MIXTO').toUpperCase();
        const grupoP = String(p.grupo || '').toUpperCase();
        const grupoEsperado = turnoP === 'MIXTO' ? guardias.grupoMixtoHoy : guardias.grupo24Hoy;

        if (!stats[pr]) {
          stats[pr] = {
            plantillaTotal: 0,
            porGrupo: { A: 0, B: 0, C: 0 },
            deGuardiaHoy: 0,
            grupoGuardiaHoy: grupoEsperado,
            registrosAsistHoy: 0,
            presentesHoy: 0,
            tieneLiderMarcado: false,
            ausentesHoy: [],
          };
        }

        stats[pr].plantillaTotal += 1;
        if (grupoP) {
          stats[pr].porGrupo[grupoP] = (stats[pr].porGrupo[grupoP] || 0) + 1;
        }
        if (grupoP === grupoEsperado) {
          stats[pr].deGuardiaHoy += 1;
        }

        if (rol !== 'cliente' && p.fecha_ingreso) {
          const fStr = String(p.fecha_ingreso).slice(0, 10);
          const pIng = fStr.split('-').map(Number);
          if (pIng.length === 3) {
            const ingMs = Date.UTC(pIng[0] || 2026, (pIng[1] || 1) - 1, pIng[2] || 1);
            const diasPrueba = Math.floor((hoyMs - ingMs) / 86400000);
            if (diasPrueba >= 23 && diasPrueba <= 31) {
              const restantes = Math.max(0, 30 - diasPrueba);
              enPruebaLista.push(`- ${p.nombres} ${p.apellidos} (${p.cedula}) en ${pr}: ${diasPrueba}/30 días`);
              alertasDetectadas.push({
                nivel: diasPrueba >= 28 ? 'critica' : 'advertencia',
                titulo: `⏳ Período de Prueba (${diasPrueba}/30 días): ${p.nombres} ${p.apellidos}`,
                detalle: `C.I. ${p.cedula} • ${pr} (Ingreso: ${fStr}). ${
                  restantes === 0 ? '¡Cumple hoy los 30 días!' : `Faltan ${restantes} día(s).`
                }`,
                ruta: rol === 'analista' ? '/home-analista' : '/asistencia',
              });
            }
          }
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

      const estatusAusencia = new Set([
        'FALTA INJUSTIFICADA',
        'FALTA JUSTIFICADA',
        'AUSENTE',
        'REPOSO MEDICO',
        'PERMISO REMUNERADO',
        'PERMISO NO REMUNERADO',
        'VACACIONES',
        'SUSPENDIDO',
      ]);

      listaAsistHoy.forEach((a: any) => {
        const pr = String(a.proyecto || 'SIN PROYECTO').trim();
        if (!stats[pr]) {
          stats[pr] = {
            plantillaTotal: 0,
            porGrupo: { A: 0, B: 0, C: 0 },
            deGuardiaHoy: 0,
            grupoGuardiaHoy: guardias.grupoMixtoHoy,
            registrosAsistHoy: 0,
            presentesHoy: 0,
            tieneLiderMarcado: false,
            ausentesHoy: [],
          };
        }
        stats[pr].registrosAsistHoy += 1;
        const est = String(a.estatus || '').toUpperCase();
        if (estatusActivos.has(est)) {
          stats[pr].presentesHoy += 1;
          if (String(a.cargo || '').toUpperCase().includes('LIDER')) {
            stats[pr].tieneLiderMarcado = true;
          }
        } else if (estatusAusencia.has(est)) {
          stats[pr].ausentesHoy.push(`${a.nombre_completo} (${est})`);
        }
      });

      contextoVivo += 'RESUMEN NUMÉRICO EXACTO POR PROYECTO (USAR ESTOS NÚMEROS LITERALES):\n';
      Object.entries(stats).forEach(([pr, s]) => {
        const totalConLider = s.presentesHoy > 0 ? s.presentesHoy + (s.tieneLiderMarcado ? 0 : 1) : 0;
        contextoVivo +=
          `• PROYECTO: ${pr}\n` +
          `  - Plantilla total activa: ${s.plantillaTotal} (Grupo A: ${s.porGrupo.A || 0}, Grupo B: ${s.porGrupo.B || 0}, Grupo C: ${s.porGrupo.C || 0})\n` +
          `  - Grupo de guardia hoy: Grupo ${s.grupoGuardiaHoy} (Deben asistir hoy: ${s.deGuardiaHoy} efectivos)\n` +
          `  - Registros asistencia cargados hoy: ${s.registrosAsistHoy}\n` +
          `  - Efectivos presentes marcados hoy: ${s.presentesHoy}\n` +
          `  - Total operativo con Líder (para reportar al cliente): ${totalConLider}\n` +
          `  - Novedades/Ausencias hoy: ${s.ausentesHoy.length > 0 ? s.ausentesHoy.join(', ') : 'Ninguna'}\n`;
      });

      if (enPruebaLista.length > 0) {
        contextoVivo += '\nPersonal en período de prueba (23-31 días):\n' + enPruebaLista.join('\n') + '\n';
      }

      const palabrasConsulta = mensaje
        .toLowerCase()
        .split(/\s+/)
        .filter((w: string) => w.length >= 4 && !['para', 'como', 'esta', 'cliente', 'plantilla', 'reportar', 'hoy', 'grupo', 'guardia', 'cuantos', 'tengo'].includes(w));

      if (palabrasConsulta.length > 0 && listaPlantilla.length > 0) {
        const coincidencias = listaPlantilla.filter((p: any) => {
          const full = `${p.nombres} ${p.apellidos} ${p.cedula} ${p.proyecto}`.toLowerCase();
          return palabrasConsulta.some((w: string) => full.includes(w));
        });
        if (coincidencias.length > 0) {
          contextoVivo +=
            '\nCoincidencias de personal:\n' +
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
        if (rol === 'lider' && proyectosUsuario.length > 0 && horaCaracas >= 8 && listaAsistHoy.length === 0) {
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

    const modelos = ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.5-flash-lite'];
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
              temperature: 0.1,
              maxOutputTokens: 700,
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
          const primerCandidato = Array.isArray(dataJson?.candidates) ? dataJson.candidates[0] : null;
          const primeraParte = Array.isArray(primerCandidato?.content?.parts)
            ? primerCandidato.content.parts[0]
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

    let reglaParaGuardar =
      typeof parsed.nuevo_aprendizaje === 'string' && parsed.nuevo_aprendizaje.trim().length > 5
        ? parsed.nuevo_aprendizaje.trim()
        : '';

    if (
      !reglaParaGuardar &&
      puedeEntrenarMatthi &&
      /\b(recuerda|aprende|toma nota|guarda en tu memoria|de ahora en adelante)\b/i.test(mensaje)
    ) {
      reglaParaGuardar = mensaje.trim();
    }

    let aprendizajeGuardado = false;
    if (supabase && puedeEntrenarMatthi && reglaParaGuardar) {
      const { error: errMem } = await supabase.from('memoria_agente_ia').insert([
        {
          categoria: 'APRENDIZAJE_AUTOMATICO',
          proyecto: String(parsed.proyecto_aprendizaje || 'GLOBAL').toUpperCase(),
          contenido: reglaParaGuardar,
          creado_por: usuario?.nombre_completo || 'Directiva',
          activo: true,
        },
      ]);
      if (!errMem) {
        aprendizajeGuardado = true;
      }
    }

    const respuestaFinal = aprendizajeGuardado
      ? `${parsed.respuesta}\n\n🧠 (Aprendido y guardado en mi memoria permanente)`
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
