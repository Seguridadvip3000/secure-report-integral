import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import {
  ArrowLeft,
  UserCheck,
  AlertTriangle,
  FileText,
  Calendar,
  ShieldAlert,
  Package,
  Clock,
  CheckCircle2,
  XCircle,
} from 'lucide-react';

export default function FichaOficial() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const cedulaParam = String(searchParams.get('cedula') || '').trim();

  const [cargando, setCargando] = useState(true);
  const [oficial, setOficial] = useState<any>(null);
  const [historialAsistencia, setHistorialAsistencia] = useState<any[]>([]);
  const [amonestacionesYReportes, setAmonestacionesYReportes] = useState<any[]>([]);
  const [dotaciones, setDotaciones] = useState<any[]>([]);

  useEffect(() => {
    const cargarExpedienteCompleto = async () => {
      if (!cedulaParam) {
        setCargando(false);
        return;
      }
      setCargando(true);
      try {
        const cedulaLimpia = cedulaParam.replace(/\D/g, '');

        // 1. Buscar datos maestros en plantilla_proyectos
        const { data: dataOficial } = await supabase
          .from('plantilla_proyectos')
          .select('*')
          .ilike('cedula', `%${cedulaLimpia || cedulaParam}%`)
          .limit(1)
          .maybeSingle();

        setOficial(dataOficial || null);

        const fechaIngreso = dataOficial?.fecha_ingreso
          ? String(dataOficial.fecha_ingreso).slice(0, 10)
          : '2020-01-01';
        const nombreCompleto = dataOficial
          ? `${dataOficial.nombres || ''} ${dataOficial.apellidos || ''}`.trim()
          : '';

        // 2. Historial completo de asistencias y variables desde su fecha de ingreso
        const { data: dataAsist } = await supabase
          .from('asistencias_diarias_oficiales')
          .select('*')
          .ilike('cedula', `%${cedulaLimpia || cedulaParam}%`)
          .gte('fecha', fechaIngreso)
          .order('fecha', { ascending: false });

        setHistorialAsistencia(Array.isArray(dataAsist) ? dataAsist : []);

        // 3. Amonestaciones y reportes asociados desde su fecha de ingreso
        let queryReps = supabase
          .from('reports')
          .select('*')
          .gte('created_at', `${fechaIngreso}T00:00:00`)
          .order('created_at', { ascending: false })
          .limit(100);

        if (nombreCompleto && cedulaLimpia) {
          queryReps = queryReps.or(
            `description.ilike.%${cedulaLimpia}%,description.ilike.%${nombreCompleto}%,title.ilike.%${nombreCompleto}%`
          );
        } else if (cedulaLimpia) {
          queryReps = queryReps.ilike('description', `%${cedulaLimpia}%`);
        }

        const { data: dataReps } = await queryReps;
        setAmonestacionesYReportes(Array.isArray(dataReps) ? dataReps : []);

        // 4. Dotaciones y botas desde su fecha de ingreso
        const { data: dataDot } = await supabase
          .from('dotaciones')
          .select('*')
          .ilike('cedula', `%${cedulaLimpia || cedulaParam}%`)
          .order('created_at', { ascending: false });

        setDotaciones(Array.isArray(dataDot) ? dataDot : []);
      } catch (e) {
        console.error('Error cargando ficha:', e);
      } finally {
        setCargando(false);
      }
    };

    cargarExpedienteCompleto();
  }, [cedulaParam]);
  // Conteo histórico acumulado de TODAS las variables desde su ingreso
  const resumenVariables = {
    presentes: 0,
    pagosGuardia: 0,
    serviciosEspeciales: 0,
    apoyosRecibidos: 0,
    apoyosEnviados: 0,
    faltasInjustificadas: 0,
    faltasJustificadas: 0,
    ausentes: 0,
    repososMedicos: 0,
    permisosRemunerados: 0,
    permisosNoRemunerados: 0,
    vacaciones: 0,
    suspendidos: 0,
    descansos: 0,
  };

  historialAsistencia.forEach((reg) => {
    const est = String(reg.estatus || '').toUpperCase();
    if (est === 'PRESENTE') resumenVariables.presentes += 1;
    else if (est === 'PAGO DE GUARDIA') resumenVariables.pagosGuardia += 1;
    else if (est.startsWith('SERVICIO ESPECIAL')) resumenVariables.serviciosEspeciales += 1;
    else if (est === 'APOYO RECIBIDO') resumenVariables.apoyosRecibidos += 1;
    else if (est === 'APOYO ENVIADO') resumenVariables.apoyosEnviados += 1;
    else if (est === 'FALTA INJUSTIFICADA') resumenVariables.faltasInjustificadas += 1;
    else if (est === 'FALTA JUSTIFICADA') resumenVariables.faltasJustificadas += 1;
    else if (est === 'AUSENTE') resumenVariables.ausentes += 1;
    else if (est === 'REPOSO MEDICO') resumenVariables.repososMedicos += 1;
    else if (est === 'PERMISO REMUNERADO') resumenVariables.permisosRemunerados += 1;
    else if (est === 'PERMISO NO REMUNERADO') resumenVariables.permisosNoRemunerados += 1;
    else if (est === 'VACACIONES') resumenVariables.vacaciones += 1;
    else if (est === 'SUSPENDIDO') resumenVariables.suspendidos += 1;
    else if (est === 'DESCANSO') resumenVariables.descansos += 1;
  });

  // Cálculo de antigüedad y período de prueba
  let diasDesdeIngreso = 0;
  let enPeriodoPrueba = false;
  if (oficial?.fecha_ingreso) {
    const hoyStr = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });
    const pHoy = hoyStr.split('-').map(Number);
    const pIng = String(oficial.fecha_ingreso).slice(0, 10).split('-').map(Number);
    if (pHoy.length === 3 && pIng.length === 3) {
      const msHoy = Date.UTC(pHoy[0], pHoy[1] - 1, pHoy[2]);
      const msIng = Date.UTC(pIng[0], pIng[1] - 1, pIng[2]);
      diasDesdeIngreso = Math.max(0, Math.floor((msHoy - msIng) / 86400000));
      enPeriodoPrueba = diasDesdeIngreso <= 31;
    }
  }

  const amonestacionesDirectas = amonestacionesYReportes.filter((r) =>
    /amonestaci|sanci|llamado de atenci|falta|abandono|incumplimiento|retardo/i.test(
      `${r.title || ''} ${r.description || ''}`
    )
  );

  if (cargando) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="text-slate-700 font-bold text-sm animate-pulse">
          Cargando expediente completo del trabajador desde su fecha de ingreso...
        </div>
      </div>
    );
  }

  if (!oficial) {
    return (
      <div className="min-h-screen bg-slate-100 p-6">
        <div className="max-w-3xl mx-auto bg-white rounded-2xl p-6 shadow border border-slate-200">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-2 text-xs font-bold text-blue-600 mb-4 cursor-pointer"
          >
            <ArrowLeft size={16} /> Volver atrás
          </button>
          <p className="text-sm text-slate-700 font-semibold">
            No se encontró el expediente para la cédula <strong>{cedulaParam}</strong>.
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-slate-100 p-4 md:p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold shadow-sm cursor-pointer"
          >
            <ArrowLeft size={16} /> Volver
          </button>
          <span className="text-xs font-black uppercase px-3 py-1 rounded-full bg-slate-900 text-amber-300">
            Expediente Integral • VIP 3000
          </span>
        </div>

        <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-black text-slate-900">
                  {oficial.nombres} {oficial.apellidos}
                </h1>
                <span
                  className={`text-[11px] font-black px-2.5 py-0.5 rounded-full ${
                    oficial.estado === 'ACTIVO'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-red-100 text-red-800'
                  }`}
                >
                  {oficial.estado}
                </span>
                {enPeriodoPrueba && (
                  <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                    ⏳ Período de Prueba: {diasDesdeIngreso}/30 días
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-1">
                <strong>C.I.:</strong> {oficial.cedula} • <strong>Cargo:</strong> {oficial.cargo} •{' '}
                <strong>Proyecto:</strong> {oficial.proyecto}
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                <strong>Turno / Grupo:</strong> {oficial.turno} (Grupo {oficial.grupo}) •{' '}
                <strong>Fecha de Ingreso:</strong> {String(oficial.fecha_ingreso || 'N/D').slice(0, 10)} ({diasDesdeIngreso} días de antigüedad)
              </p>
            </div>
          </div>

          {(amonestacionesDirectas.length > 0 || resumenVariables.faltasInjustificadas >= 3) && (
            <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 space-y-1">
              <div className="text-xs font-black text-red-800 flex items-center gap-1.5">
                <ShieldAlert size={16} /> Alertas en el Expediente desde su Ingreso:
              </div>
              {amonestacionesDirectas.length > 0 && (
                <p className="text-xs text-red-700">
                  • Registra <strong>{amonestacionesDirectas.length} reporte(s) / amonestación(es)</strong> disciplinarias.
                </p>
              )}
              {resumenVariables.faltasInjustificadas >= 3 && (
                <p className="text-xs text-red-700">
                  • Acumula <strong>{resumenVariables.faltasInjustificadas} faltas injustificadas</strong> desde su ingreso (Art. 79 LOTTT).
                </p>
              )}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200">
          <h2 className="text-sm font-black text-slate-900 uppercase mb-3 flex items-center gap-2">
            <UserCheck size={17} className="text-blue-600" />
            Acumulado Histórico de Variables (Desde {String(oficial.fecha_ingreso || '').slice(0, 10)})
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 text-center">
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="text-lg font-black text-emerald-800">{resumenVariables.presentes}</div>
              <div className="text-[11px] font-bold text-emerald-900">Presentes</div>
            </div>
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
              <div className="text-lg font-black text-blue-800">{resumenVariables.pagosGuardia}</div>
              <div className="text-[11px] font-bold text-blue-900">Pagos de Guardia</div>
            </div>
            <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200">
              <div className="text-lg font-black text-indigo-800">{resumenVariables.serviciosEspeciales}</div>
              <div className="text-[11px] font-bold text-indigo-900">Servicios Especiales</div>
            </div>
            <div className="p-3 rounded-xl bg-cyan-50 border border-cyan-200">
              <div className="text-lg font-black text-cyan-800">
                {resumenVariables.apoyosRecibidos} / {resumenVariables.apoyosEnviados}
              </div>
              <div className="text-[11px] font-bold text-cyan-900">Apoyos Rec. / Env.</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-100 border border-slate-300">
              <div className="text-lg font-black text-slate-800">{resumenVariables.descansos}</div>
              <div className="text-[11px] font-bold text-slate-700">Descansos</div>
            </div>
            <div className="p-3 rounded-xl bg-red-50 border border-red-200">
              <div className="text-lg font-black text-red-700">{resumenVariables.faltasInjustificadas}</div>
              <div className="text-[11px] font-bold text-red-800">Faltas Injustif.</div>
            </div>
            <div className="p-3 rounded-xl bg-orange-50 border border-orange-200">
              <div className="text-lg font-black text-orange-700">
                {resumenVariables.faltasJustificadas + resumenVariables.ausentes}
              </div>
              <div className="text-[11px] font-bold text-orange-800">Faltas Just. / Aus.</div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
              <div className="text-lg font-black text-amber-800">{resumenVariables.repososMedicos}</div>
              <div className="text-[11px] font-bold text-amber-900">Reposos Médicos</div>
            </div>
            <div className="p-3 rounded-xl bg-purple-50 border border-purple-200">
              <div className="text-lg font-black text-purple-800">
                {resumenVariables.permisosRemunerados + resumenVariables.permisosNoRemunerados}
              </div>
              <div className="text-[11px] font-bold text-purple-900">Permisos (Rem/No)</div>
            </div>
            <div className="p-3 rounded-xl bg-teal-50 border border-teal-200">
              <div className="text-lg font-black text-teal-800">
                {resumenVariables.vacaciones} / {resumenVariables.suspendidos}
              </div>
              <div className="text-[11px] font-bold text-teal-900">Vacac. / Susp.</div>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200">
          <h2 className="text-sm font-black text-slate-900 uppercase mb-3 flex items-center gap-2">
            <AlertTriangle size={17} className="text-amber-600" />
            Amonestaciones y Reportes Asociados ({amonestacionesYReportes.length})
          </h2>
          {amonestacionesYReportes.length === 0 ? (
            <p className="text-xs text-emerald-700 font-semibold flex items-center gap-1.5">
              <CheckCircle2 size={15} /> Sin amonestaciones ni reportes negativos registrados desde su ingreso.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto">
              {amonestacionesYReportes.map((rep) => (
                <div key={rep.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div className="flex items-center justify-between font-bold text-slate-900">
                    <span>{rep.title || 'REPORTE DE NOVEDAD'}</span>
                    <span className="text-[11px] text-slate-500">
                      {new Date(rep.created_at).toLocaleDateString('es-VE')} • {rep.project_name || ''}
                    </span>
                  </div>
                  <p className="text-slate-700 mt-1 whitespace-pre-line">{rep.description}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {dotaciones.length > 0 && (
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200">
            <h2 className="text-sm font-black text-slate-900 uppercase mb-3 flex items-center gap-2">
              <Package size={17} className="text-blue-600" />
              Historial de Dotaciones y Botas ({dotaciones.length})
            </h2>
            <div className="space-y-2">
              {dotaciones.map((d: any, idx: number) => (
                <div key={idx} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs flex justify-between">
                  <span className="font-bold text-slate-800">
                    {d.articulo || d.descripcion || 'Dotación'} • {d.proyecto || ''}
                  </span>
                  <span className="text-slate-600">
                    Fecha: {String(d.fecha_entrega || d.created_at || '').slice(0, 10)} • Estado: {d.estado || 'ACTIVO'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200">
          <h2 className="text-sm font-black text-slate-900 uppercase mb-3 flex items-center gap-2">
            <Calendar size={17} className="text-slate-700" />
            Bitácora Cronológica de Asistencia y Novedades ({historialAsistencia.length} registros)
          </h2>
          {historialAsistencia.length === 0 ? (
            <p className="text-xs text-slate-500">No hay registros diarios cargados para este oficial.</p>
          ) : (
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                    <th className="py-2 px-2">Fecha</th>
                    <th className="py-2 px-2">Proyecto</th>
                    <th className="py-2 px-2">Estatus / Variable</th>
                    <th className="py-2 px-2">Observación</th>
                  </tr>
                </thead>
                <tbody>
                  {historialAsistencia.map((h: any, idx: number) => (
                    <tr key={idx} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="py-2 px-2 font-semibold text-slate-800">{h.fecha}</td>
                      <td className="py-2 px-2 text-slate-600">{h.proyecto}</td>
                      <td className="py-2 px-2 font-bold text-blue-900">{h.estatus}</td>
                      <td className="py-2 px-2 text-slate-600">{h.observacion || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
