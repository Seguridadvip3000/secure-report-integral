import { createClient } from '@supabase/supabase-js';

function calcularGruposDeGuardia(fechaStr: string) {
  const baseMs = Date.UTC(2026, 10, 30); // Lunes 2026-11-30
  const partes = fechaStr.split('-').map(Number);
  const actualMs = Date.UTC(partes[0] || 2026, (partes[1] || 11) - 1, partes[2] || 30);
  const diffDias = Math.round((actualMs - baseMs) / 86400000);

  const cicloMixto = ['C', 'A', 'B'];
  const idxMixto = ((diffDias % 3) + 3) % 3;
  const grupoMixtoHoy = cicloMixto[idxMixto] || 'C';
  const grupoMixtoManana = cicloMixto[(idxMixto + 1) % 3] || 'A';

  const ciclo24 = ['A', 'B'];
  const idx24 = ((diffDias % 2) + 2) % 2;
  const grupo24Hoy = ciclo24[idx24] || 'A';
  const grupo24Manana = ciclo24[(idx24 + 1) % 2] || 'B';

  return { grupoMixtoHoy, grupoMixtoManana, grupo24Hoy, grupo24Manana };
}

function calcularDatosLaboralesLOTTT(fechaIngresoStr: string, fechaCorteStr: string) {
  const fIng = String(fechaIngresoStr || '').slice(0, 10).split('-').map(Number);
  const fCor = String(fechaCorteStr || '').slice(0, 10).split('-').map(Number);
  if (fIng.length !== 3 || fCor.length !== 3) return null;

  const ingMs = Date.UTC(fIng[0], fIng[1] - 1, fIng[2]);
  const corMs = Date.UTC(fCor[0], fCor[1] - 1, fCor[2]);
  const diasTotales = Math.max(0, Math.floor((corMs - ingMs) / 86400000));
  const anosCompletos = Math.floor(diasTotales / 365);
  const mesesRestantes = Math.floor((diasTotales % 365) / 30);
  const trimestres = Math.ceil(diasTotales / 90);

  const diasPrestacionesGarantia = trimestres * 15;
  const diasDisfruteAnual = 15 + Math.min(15, Math.max(0, anosCompletos - 1));
  const diasBonoAnual = 15 + Math.min(15, Math.max(0, anosCompletos - 1));
  const mesesFraccion = Math.max(1, mesesRestantes);
  const diasVacacionesFraccionadas = Number(((diasDisfruteAnual / 12) * mesesFraccion).toFixed(2));
  const diasBonoFraccionado = Number(((diasBonoAnual / 12) * mesesFraccion).toFixed(2));

  return {
    diasTotales,
    anosCompletos,
    mesesRestantes,
    diasPrestacionesGarantia,
    diasDisfruteAnual,
    diasBonoAnual,
    diasVacacionesFraccionadas,
    diasBonoFraccionado,
  };
}

const SYSTEM_PROMPT_MATTHI = `
Eres MATTHI, el Copiloto Operativo Total de SEGURIDAD VIP 3000 C.A.
Respondes en español de forma ejecutiva, precisa, directa y natural (apta para voz).

REGLAS OBLIGATORIAS POR ROL Y PROCESO:
1. CLIENTE (rol "cliente"):
   - ÚNICAMENTE reporta el total operativo presente de su proyecto desglosado así: Líder (solo si marcó entrada QR hoy) + Efectivos Mixtos + Efectivos Diurnos/Nocturnos = Total.
   - PROHIBIDO mencionar faltas, reposos, permisos, vacaciones, sanciones, servicios especiales o datos de otros proyectos.
2. LÍDER DE PROYECTO (rol "lider"):
   - Al pedir "Reportar plantilla al cliente": si "Registros asistencia cargados hoy" es 0, advierte que debe pasar asistencia primero y ofrece accion_sugerida "NAVEGAR" a "/asistencia". Si ya tiene registros, genera accion_sugerida "ENVIAR_COMUNICACION" (roles_destino: ["cliente"]) indicando ÚNICAMENTE: Total operativo = Líder (1 si marcó QR hoy, 0 si no) + Mixtos presentes + Diurnos/Nocturnos presentes.
   - Cuando el Líder reporte una variación en el día (ej. egreso, renuncia, baja médica, reposo), prepara accion_sugerida "ENVIAR_COMUNICACION" a roles_destino: ["analista", "rrhh"] y si es EGRESO incluye automáticamente el cálculo preliminar de liquidación LOTTT con los datos del trabajador.
3. DIRECTIVA / ADMINISTRADOR (roles "directiva", "administrador", "admin"):
   - Al pedir "Parte Gerencial": entrega el resumen completo con TODAS las variables (presentes, líderes activos por QR, faltas, reposos, permisos, descansos, apoyos y Servicios Especiales).
   - Al pedir consultar "Servicios Especiales": desglosa exactamente Servicios Especiales Mixtos, Diurnos/Nocturnos, Propios, Recibidos y el Total General de Servicios Especiales hoy.
   - Son los ÚNICOS autorizados para guardar reglas permanentes en tu memoria ("nuevo_aprendizaje").
4. VACACIONES Y LIQUIDACIÓN AUTOMÁTICA DE EGRESOS (LOTTT):
   - Si consultan vacaciones de un trabajador, usa su "fecha_ingreso" y el bloque "CÁLCULOS LABORALES LOTTT" para indicar años de servicio, días de disfrute (Art. 190) y días de bono vacacional (Art. 192), y solicita a la Analista los datos salariales faltantes (salario normal diario, días pendientes o adelantos) para emitir el monto exacto en Bs/USD.
   - Si reportan un EGRESO o RENUNCIA de un trabajador, genera automáticamente la ficha de pre-liquidación LOTTT (antigüedad, días de garantía Art. 142, vacaciones y bono fraccionado) y solicita a la Analista el salario integral diario para completar el cálculo final.
5. NOVEDADES DIARIAS Y AUDITORÍA:
   - Responde con exactitud cuántas novedades/reportes se han cargado hoy en cada proyecto o en uno específico usando el bloque "NOVEDADES REPORTADAS HOY".

DEVUELVE SIEMPRE JSON ESTRICTO SIN MARKDOWN:
{
  "respuesta": "Respuesta clara y ejecutiva.",
  "nuevo_aprendizaje": null | "Regla redactada para guardar en memoria permanente",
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
        .select('proyecto, estatus, cedula, nombre_completo, cargo, turno, observacion')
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

      const [resHv, resPlantilla, resAsist, resFaltas, resMemoria, resHistPrevio, resReportesHoy, resQrHoy] =
        await Promise.all([
          rol !== 'cliente'
            ? supabase.from('alertas_hombre_vivo').select('nombre_supervisor, proyecto, created_at').eq('estado', 'ACTIVA').limit(20)
            : Promise.resolve({ data: [] }),
          qPlantilla,
          qAsist,
          rol !== 'cliente' ? qFaltas : Promise.resolve({ data: [] }),
          supabase
            .from('memoria_agente_ia')
            .select('proyecto, contenido')
            .eq('activo', true)
            .order('created_at', { ascending: false })
            .limit(60),
          supabase
            .from('historial_agente_ia')
            .select('mensaje_usuario, respuesta_agente')
            .eq('nombre_usuario', usuario?.nombre_completo || 'Usuario')
            .order('created_at', { ascending: false })
            .limit(5),
          rol !== 'cliente'
            ? supabase
                .from('reports')
                .select('id, project_name, title, created_at')
                .gte('created_at', `${hoyLocal}T00:00:00`)
                .limit(300)
            : Promise.resolve({ data: [] }),
          supabase
            .from('registros_asistencia_qr')
            .select('cedula, nombre_completo, cargo, proyecto, tipo_marca')
            .eq('fecha', hoyLocal)
            .limit(300)
            .then((r) => r, () => ({ data: [] })),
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
      const listaQrHoy = Array.isArray(resQrHoy?.data) ? resQrHoy.data : [];

      const mapaTurnoPorCedula = new Map<string, string>();
      listaPlantilla.forEach((p: any) => {
        mapaTurnoPorCedula.set(String(p.cedula || '').trim(), String(p.turno || 'MIXTO').toUpperCase());
      });

      interface StatsProyecto {
        plantillaTotal: number;
        porGrupo: Record<string, number>;
        deGuardiaHoy: number;
        grupoGuardiaHoy: string;
        registrosAsistHoy: number;
        liderPresenteQR: number;
        mixtosPresentes: number;
        diurnosNocturnosPresentes: number;
        totalPresentesOperativos: number;
        faltas: number;
        repososPermisos: number;
        descansos: number;
        apoyosRecibidos: number;
        seMixto: number;
        seDiurnoNocturno: number;
        sePropio: number;
        seRecibido: number;
        novedadesDetalle: string[];
      }

      const stats: Record<string, StatsProyecto> = {};
      const crearStatsBase = (grupoEsp: string): StatsProyecto => ({
        plantillaTotal: 0,
        porGrupo: { A: 0, B: 0, C: 0 },
        deGuardiaHoy: 0,
        grupoGuardiaHoy: grupoEsp,
        registrosAsistHoy: 0,
        liderPresenteQR: 0,
        mixtosPresentes: 0,
        diurnosNocturnosPresentes: 0,
        totalPresentesOperativos: 0,
        faltas: 0,
        repososPermisos: 0,
        descansos: 0,
        apoyosRecibidos: 0,
        seMixto: 0,
        seDiurnoNocturno: 0,
        sePropio: 0,
        seRecibido: 0,
        novedadesDetalle: [],
      });

      const partesHoy = hoyLocal.split('-').map(Number);
      const hoyMs = Date.UTC(partesHoy[0] || 2026, (partesHoy[1] || 12) - 1, partesHoy[2] || 2);
      const enPruebaLista: string[] = [];

      listaPlantilla.forEach((p: any) => {
        const pr = String(p.proyecto || 'SIN PROYECTO').trim();
        const turnoP = String(p.turno || 'MIXTO').toUpperCase();
        const grupoP = String(p.grupo || '').toUpperCase();
        const grupoEsperado = turnoP === 'MIXTO' ? guardias.grupoMixtoHoy : guardias.grupo24Hoy;

        if (!stats[pr]) stats[pr] = crearStatsBase(grupoEsperado);
        stats[pr].plantillaTotal += 1;
        if (grupoP) stats[pr].porGrupo[grupoP] = (stats[pr].porGrupo[grupoP] || 0) + 1;
        if (grupoP === grupoEsperado) stats[pr].deGuardiaHoy += 1;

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
                ruta: `/ficha-oficial?cedula=${encodeURIComponent(String(p.cedula || '').trim())}`,
              });
            }
          }
        }
      });

      listaQrHoy.forEach((q: any) => {
        if (String(q.cargo || '').toUpperCase().includes('LIDER')) {
          const pr = String(q.proyecto || '').trim();
          if (pr) {
            if (!stats[pr]) stats[pr] = crearStatsBase(guardias.grupoMixtoHoy);
            stats[pr].liderPresenteQR = 1;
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

      let totalGlobalSEMixto = 0;
      let totalGlobalSEDiurno = 0;
      let totalGlobalSEPropio = 0;
      let totalGlobalSERecibido = 0;

      listaAsistHoy.forEach((a: any) => {
        const pr = String(a.proyecto || 'SIN PROYECTO').trim();
        if (!stats[pr]) stats[pr] = crearStatsBase(guardias.grupoMixtoHoy);
        stats[pr].registrosAsistHoy += 1;

        const est = String(a.estatus || '').toUpperCase();
        const cargoA = String(a.cargo || '').toUpperCase();
        const cedA = String(a.cedula || '').trim();
        const turnoA = String(a.turno || mapaTurnoPorCedula.get(cedA) || 'MIXTO').toUpperCase();

        if (est === 'SERVICIO ESPECIAL MIXTO') {
          stats[pr].seMixto += 1;
          totalGlobalSEMixto += 1;
        } else if (est === 'SERVICIO ESPECIAL DIURNO/NOCTURNO') {
          stats[pr].seDiurnoNocturno += 1;
          totalGlobalSEDiurno += 1;
        } else if (est === 'SERVICIO ESPECIAL PROPIO') {
          stats[pr].sePropio += 1;
          totalGlobalSEPropio += 1;
        } else if (est === 'SERVICIO ESPECIAL RECIBIDO') {
          stats[pr].seRecibido += 1;
          totalGlobalSERecibido += 1;
        } else if (est === 'APOYO RECIBIDO') {
          stats[pr].apoyosRecibidos += 1;
        } else if (est === 'DESCANSO') {
          stats[pr].descansos += 1;
        } else if (est.includes('FALTA') || est === 'AUSENTE') {
          stats[pr].faltas += 1;
          stats[pr].novedadesDetalle.push(`${a.nombre_completo}: ${est}`);
        } else if (est.includes('REPOSO') || est.includes('PERMISO') || est === 'VACACIONES' || est === 'SUSPENDIDO') {
          stats[pr].repososPermisos += 1;
          stats[pr].novedadesDetalle.push(`${a.nombre_completo}: ${est}`);
        }

        if (estatusActivos.has(est)) {
          if (cargoA.includes('LIDER')) {
            stats[pr].liderPresenteQR = 1;
          } else if (turnoA === 'MIXTO') {
            stats[pr].mixtosPresentes += 1;
          } else {
            stats[pr].diurnosNocturnosPresentes += 1;
          }
        }
      });

      contextoVivo += 'RESUMEN NUMÉRICO EXACTO POR PROYECTO:\n';
      Object.entries(stats).forEach(([pr, s]) => {
        s.totalPresentesOperativos = s.liderPresenteQR + s.mixtosPresentes + s.diurnosNocturnosPresentes;
        const totalSEProyecto = s.seMixto + s.seDiurnoNocturno + s.sePropio + s.seRecibido;
        contextoVivo +=
          `• PROYECTO: ${pr}\n` +
          `  - Desglose Cliente (Líder QR + Mixtos + Diurnos/Nocturnos): Líder=${s.liderPresenteQR}, Mixtos=${s.mixtosPresentes}, Diurnos/Nocturnos=${s.diurnosNocturnosPresentes} -> TOTAL PRESENTES=${s.totalPresentesOperativos}\n` +
          `  - Plantilla total activa: ${s.plantillaTotal} (A:${s.porGrupo.A || 0}, B:${s.porGrupo.B || 0}, C:${s.porGrupo.C || 0}) | Guardia hoy: Grupo ${s.grupoGuardiaHoy} (${s.deGuardiaHoy} efectivos)\n` +
          `  - Registros asistencia cargados hoy: ${s.registrosAsistHoy}\n` +
          `  - Variables Gerenciales: Faltas=${s.faltas}, Reposos/Permisos=${s.repososPermisos}, Descansos=${s.descansos}, Apoyos Recibidos=${s.apoyosRecibidos}, Servicios Especiales=${totalSEProyecto} (SE Mixto:${s.seMixto}, SE Diurno/Noct:${s.seDiurnoNocturno}, SE Propio:${s.sePropio}, SE Recibido:${s.seRecibido})\n` +
          `  - Novedades asistencia hoy: ${s.novedadesDetalle.length > 0 ? s.novedadesDetalle.join(', ') : 'Sin novedades'}\n`;
      });

      if (rol !== 'cliente') {
        const totalSEGlobal = totalGlobalSEMixto + totalGlobalSEDiurno + totalGlobalSEPropio + totalGlobalSERecibido;
        contextoVivo +=
          `\nTOTAL GLOBAL SERVICIOS ESPECIALES HOY: ${totalSEGlobal} (Mixtos: ${totalGlobalSEMixto}, Diurnos/Nocturnos: ${totalGlobalSEDiurno}, Propios: ${totalGlobalSEPropio}, Recibidos: ${totalGlobalSERecibido}).\n`;

        const repsHoy = Array.isArray(resReportesHoy.data) ? resReportesHoy.data : [];
        const repsPorProyecto: Record<string, number> = {};
        repsHoy.forEach((r: any) => {
          const pName = String(r.project_name || 'GENERAL').toUpperCase();
          repsPorProyecto[pName] = (repsPorProyecto[pName] || 0) + 1;
        });
        contextoVivo +=
          `NOVEDADES REPORTADAS HOY (Total empresa: ${repsHoy.length}): ` +
          (Object.keys(repsPorProyecto).length > 0
            ? Object.entries(repsPorProyecto)
                .map(([k, v]) => `${k}: ${v}`)
                .join(' | ')
            : '0 novedades reportadas hoy.') +
          '\n';
      }

      if (enPruebaLista.length > 0) {
        contextoVivo += '\nPersonal en período de prueba (23-31 días):\n' + enPruebaLista.join('\n') + '\n';
      }

      const palabrasConsulta = mensaje
        .toLowerCase()
        .split(/\s+/)
        .filter((w: string) => w.length >= 4 && !['para', 'como', 'esta', 'cliente', 'plantilla', 'reportar', 'hoy', 'grupo', 'guardia', 'cuantos', 'tengo', 'vacaciones', 'liquidacion', 'egreso'].includes(w));

      if (palabrasConsulta.length > 0 && listaPlantilla.length > 0) {
        const coincidencias = listaPlantilla.filter((p: any) => {
          const full = `${p.nombres} ${p.apellidos} ${p.cedula} ${p.proyecto}`.toLowerCase();
          return palabrasConsulta.some((w: string) => full.includes(w));
        });
        if (coincidencias.length > 0) {
          contextoVivo +=
            '\nCOINCIDENCIAS DE PERSONAL Y CÁLCULOS LABORALES LOTTT:\n' +
            coincidencias
              .slice(0, 10)
              .map((p: any) => {
                const lottt = p.fecha_ingreso ? calcularDatosLaboralesLOTTT(p.fecha_ingreso, hoyLocal) : null;
                const infoLottt = lottt
                  ? ` | Antigüedad: ${lottt.anosCompletos} año(s), ${lottt.mesesRestantes} mes(es) (${lottt.diasTotales} días) | Vacaciones anuales: ${lottt.diasDisfruteAnual}d disfrute + ${lottt.diasBonoAnual}d bono | Pre-liquidación LOTTT: ${lottt.diasPrestacionesGarantia}d garantía Art.142 + ${lottt.diasVacacionesFraccionadas}d vac. fracc. + ${lottt.diasBonoFraccionado}d bono fracc.`
                  : '';
                return `- ${p.cedula} | ${p.nombres} ${p.apellidos} | ${p.cargo} | ${p.proyecto} | ${p.turno} G-${p.grupo} | Ingreso: ${p.fecha_ingreso || 'N/D'}${infoLottt}`;
              })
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
              ruta: `/ficha-oficial?cedula=${encodeURIComponent(String(ced || '').trim())}`,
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
      const textoSinKey = String(mensaje || '').trim();
      return res.status(200).json({
        ok: true,
        respuesta:
          modo === 'REDACTAR_REPORTE'
            ? textoSinKey
            : 'Soy Matthi. Falta configurar la variable GEMINI_API_KEY en Vercel.',
        reporte_estructurado:
          modo === 'REDACTAR_REPORTE'
            ? {
                titulo_sugerido: String(datosFormulario?.titulo || 'REPORTE DE NOVEDAD').toUpperCase(),
                desarrollo_formal: textoSinKey,
                datos_faltantes: [],
              }
            : null,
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

    const modelos = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-latest'];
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
              maxOutputTokens: 750,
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

    const textoOriginalLimpio = String(mensaje || '').trim();
    const textoFallbackFormateado = textoOriginalLimpio
      ? textoOriginalLimpio.charAt(0).toUpperCase() + textoOriginalLimpio.slice(1)
      : '';

    let parsed: any = {
      respuesta:
        modo === 'REDACTAR_REPORTE'
          ? textoFallbackFormateado
          : ultimoErrorGemini
          ? `No pude conectar con Gemini (${ultimoErrorGemini}).`
          : 'Disculpa, tuve una micro-interrupción de red. Por favor repite la instrucción.',
      nuevo_aprendizaje: null,
      proyecto_aprendizaje: 'GLOBAL',
      accion_sugerida: null,
      reporte_estructurado:
        modo === 'REDACTAR_REPORTE'
          ? {
              titulo_sugerido: String(datosFormulario?.titulo || 'REPORTE DE NOVEDAD').toUpperCase(),
              desarrollo_formal: textoFallbackFormateado,
              datos_faltantes: [],
            }
          : null,
    };

    if (textoRespuestaIA) {
      try {
        const limpio = textoRespuestaIA.replace(/```json/gi, '').replace(/```/g, '').trim();
        const candidato = JSON.parse(limpio);
        if (candidato && typeof candidato === 'object') {
          parsed = candidato;
        }
      } catch {
        parsed.respuesta = textoRespuestaIA;
      }
    }

    // Garantía adicional: si es REDACTAR_REPORTE y la respuesta contiene un mensaje de error, conservar el texto original
    if (
      modo === 'REDACTAR_REPORTE' &&
      (!parsed.reporte_estructurado?.desarrollo_formal ||
        /no pude conectar|high demand|error|gemini/i.test(String(parsed.reporte_estructurado.desarrollo_formal)))
    ) {
      parsed.respuesta = textoFallbackFormateado;
      parsed.reporte_estructurado = {
        titulo_sugerido: String(datosFormulario?.titulo || 'REPORTE DE NOVEDAD').toUpperCase(),
        desarrollo_formal: textoFallbackFormateado,
        datos_faltantes: [],
      };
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
    const textoRescate = String(req.body?.mensaje || '').trim();
    return res.status(200).json({
      ok: false,
      respuesta:
        req.body?.modo === 'REDACTAR_REPORTE'
          ? textoRescate
          : `Matthi detectó un error interno: ${error?.message || 'Error de conexión'}`,
      reporte_estructurado:
        req.body?.modo === 'REDACTAR_REPORTE'
          ? {
              titulo_sugerido: 'REPORTE DE NOVEDAD',
              desarrollo_formal: textoRescate,
              datos_faltantes: [],
            }
          : null,
    });
  }
}

