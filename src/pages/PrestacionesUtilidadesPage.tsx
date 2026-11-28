import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { PROYECTOS } from '../data/constants';
import { jsPDF } from 'jspdf';
import ExcelJS from 'exceljs';
import {
  Landmark,
  Percent,
  Gift,
  Building2,
  CheckCircle2,
  AlertCircle,
  Download,
  PlusCircle,
} from 'lucide-react';

const NOMBRES_MESES = [
  'ENERO',
  'FEBRERO',
  'MARZO',
  'ABRIL',
  'MAYO',
  'JUNIO',
  'JULIO',
  'AGOSTO',
  'SEPTIEMBRE',
  'OCTUBRE',
  'NOVIEMBRE',
  'DICIEMBRE',
];

export default function PrestacionesUtilidadesPage() {
  const { currentUser } = useAuth();
  const nombreAnalista = currentUser?.nombre_completo || currentUser?.username || 'Analista';

  const hoy = new Date();
  const listaProyectos = [...PROYECTOS].sort();

  const [pestana, setPestana] = useState<'PRESTACIONES' | 'UTILIDADES'>('PRESTACIONES');
  const [proyecto, setProyecto] = useState<string>(listaProyectos.at(0) || '');
  const [anio, setAnio] = useState<number>(hoy.getFullYear());
  const [mes, setMes] = useState<number>(hoy.getMonth() + 1);

  const [personalProyecto, setPersonalProyecto] = useState<any[]>([]);
  const [movimientosPrestaciones, setMovimientosPrestaciones] = useState<any[]>([]);
  const [cargando, setCargando] = useState<boolean>(false);
  const [procesando, setProcesando] = useState<boolean>(false);
  const [mensaje, setMensaje] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(null);

  // Parámetros Prestaciones e Intereses
  const [salarioIntegralDiario, setSalarioIntegralDiario] = useState<number>(58.5);
  const [tasaInteresBCV, setTasaInteresBCV] = useState<number>(52.4);

  // Modal Anticipo Prestaciones
  const [trabajadorAnticipo, setTrabajadorAnticipo] = useState<any | null>(null);
  const [montoAnticipoBs, setMontoAnticipoBs] = useState<number>(0);
  const [motivoAnticipo, setMotivoAnticipo] = useState<string>('Anticipo de Prestaciones Sociales (Art. 144 LOTTT)');

  // Parámetros Utilidades
  const [diasUtilidadesAnio, setDiasUtilidadesAnio] = useState<number>(30);
  const [salarioNormalDiarioUtil, setSalarioNormalDiarioUtil] = useState<number>(43.33);
  const [aplicarRetencionInces, setAplicarRetencionInces] = useState<boolean>(true);
  const [filasUtilidades, setFilasUtilidades] = useState<any[]>([]);

  const cargarDatosProyecto = async () => {
    if (!proyecto) return;
    setCargando(true);
    try {
      const { data: plantilla } = await supabase
        .from('plantilla_proyectos')
        .select('*')
        .eq('proyecto', proyecto)
        .eq('estado', 'ACTIVO')
        .order('apellidos', { ascending: true });

      const activos = Array.isArray(plantilla) ? plantilla : [];
      setPersonalProyecto(activos);

      const { data: movs } = await supabase
        .from('prestaciones_movimientos')
        .select('*')
        .eq('proyecto', proyecto)
        .order('created_at', { ascending: false })
        .limit(1000);

      setMovimientosPrestaciones(Array.isArray(movs) ? movs : []);

      // Preparar cálculo automático de utilidades según fecha de ingreso
      const calcUtil = activos.map((of) => {
        let mesesTrab = 12;
        if (of.fecha_ingreso) {
          const fIng = new Date(of.fecha_ingreso);
          if (fIng.getFullYear() === anio) {
            mesesTrab = Math.max(1, 12 - fIng.getMonth());
          } else if (fIng.getFullYear() > anio) {
            mesesTrab = 0;
          }
        }
        return {
          ...of,
          mesesLaborados: mesesTrab,
        };
      });
      setFilasUtilidades(calcUtil);
    } catch (err) {
      console.error('Error cargando prestaciones y utilidades:', err);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    if (proyecto) cargarDatosProyecto();
  }, [proyecto, anio]);
  const obtenerResumenPrestacionesTrabajador = (cedula: string) => {
    const cedUp = String(cedula || '').toUpperCase();
    const movs = movimientosPrestaciones.filter(
      (m) => String(m.cedula || '').toUpperCase() === cedUp
    );

    let capitalAbonado = 0;
    let interesesAcumulados = 0;
    let anticiposPagados = 0;

    movs.forEach((m) => {
      const monto = Number(m.monto_bs || 0);
      if (m.tipo_movimiento === 'ABONO_TRIMESTRAL' || m.tipo_movimiento === 'DIAS_ADICIONALES') {
        capitalAbonado += monto;
      } else if (m.tipo_movimiento === 'INTERES_MENSUAL') {
        interesesAcumulados += monto;
      } else if (m.tipo_movimiento === 'ANTICIPO') {
        anticiposPagados += monto;
      }
    });

    const saldoDisponible = Math.max(0, capitalAbonado + interesesAcumulados - anticiposPagados);
    const maximoAnticipo75 = Number((saldoDisponible * 0.75).toFixed(2));

    return {
      capitalAbonado,
      interesesAcumulados,
      anticiposPagados,
      saldoDisponible,
      maximoAnticipo75,
    };
  };

  const ejecutarAbonoTrimestralLOTTT = async () => {
    if (personalProyecto.length === 0 || salarioIntegralDiario <= 0) return;
    if (
      !window.confirm(
        `¿Confirma registrar el ABONO TRIMESTRAL DE PRESTACIONES (15 días + días adicionales por antigüedad) para los ${personalProyecto.length} trabajadores de ${proyecto}?`
      )
    ) {
      return;
    }

    setProcesando(true);
    setMensaje(null);
    try {
      const rowsInsert: any[] = [];

      personalProyecto.forEach((of) => {
        let aniosAntiguedad = 0;
        if (of.fecha_ingreso) {
          const diffMs = Date.now() - new Date(of.fecha_ingreso).getTime();
          aniosAntiguedad = Math.floor(diffMs / (1000 * 60 * 60 * 24 * 365.25));
        }

        const monto15Dias = Number((15 * salarioIntegralDiario).toFixed(2));
        rowsInsert.push({
          cedula: of.cedula,
          nombre_completo: `${of.nombres} ${of.apellidos}`,
          proyecto,
          anio,
          mes,
          tipo_movimiento: 'ABONO_TRIMESTRAL',
          dias_abonados: 15,
          salario_integral_diario: salarioIntegralDiario,
          tasa_interes_bcv: 0,
          monto_bs: monto15Dias,
          observacion: `Abono trimestral Art. 142 LOTTT (${NOMBRES_MESES[mes - 1]} ${anio})`,
          registrado_por: nombreAnalista,
        });

        // 2 días adicionales por cada año después del primer año (tope 30 días)
        if (aniosAntiguedad >= 2) {
          const diasAdic = Math.min(30, (aniosAntiguedad - 1) * 2);
          const montoAdic = Number((diasAdic * salarioIntegralDiario).toFixed(2));
          rowsInsert.push({
            cedula: of.cedula,
            nombre_completo: `${of.nombres} ${of.apellidos}`,
            proyecto,
            anio,
            mes,
            tipo_movimiento: 'DIAS_ADICIONALES',
            dias_abonados: diasAdic,
            salario_integral_diario: salarioIntegralDiario,
            tasa_interes_bcv: 0,
            monto_bs: montoAdic,
            observacion: `Días adicionales por antigüedad (${aniosAntiguedad} años de servicio)`,
            registrado_por: nombreAnalista,
          });
        }
      });

      const { error } = await supabase.from('prestaciones_movimientos').insert(rowsInsert);
      if (error) throw error;

      setMensaje({
        tipo: 'exito',
        texto: `✅ Abono trimestral de prestaciones sociales registrado exitosamente para ${personalProyecto.length} trabajadores de ${proyecto}.`,
      });
      await cargarDatosProyecto();
    } catch (err: any) {
      setMensaje({ tipo: 'error', texto: 'Error abonando prestaciones: ' + (err?.message || 'Error.') });
    } finally {
      setProcesando(false);
    }
  };

  const calcularYAbonarInteresesMensuales = async () => {
    if (personalProyecto.length === 0 || tasaInteresBCV <= 0) return;
    if (
      !window.confirm(
        `¿Confirma calcular y abonar los INTERESES SOBRE PRESTACIONES del mes de ${NOMBRES_MESES[mes - 1]} ${anio} con tasa anual BCV de ${tasaInteresBCV}%?`
      )
    ) {
      return;
    }

    setProcesando(true);
    setMensaje(null);
    try {
      const tasaMensual = tasaInteresBCV / 100 / 12;
      const rowsInteres: any[] = [];

      personalProyecto.forEach((of) => {
        const res = obtenerResumenPrestacionesTrabajador(of.cedula);
        if (res.saldoDisponible > 0) {
          const interesMes = Number((res.saldoDisponible * tasaMensual).toFixed(2));
          if (interesMes > 0) {
            rowsInteres.push({
              cedula: of.cedula,
              nombre_completo: `${of.nombres} ${of.apellidos}`,
              proyecto,
              anio,
              mes,
              tipo_movimiento: 'INTERES_MENSUAL',
              dias_abonados: 0,
              salario_integral_diario: 0,
              tasa_interes_bcv: tasaInteresBCV,
              monto_bs: interesMes,
              observacion: `Interés mensual prestaciones ${NOMBRES_MESES[mes - 1]} ${anio} (Tasa BCV ${tasaInteresBCV}%)`,
              registrado_por: nombreAnalista,
            });
          }
        }
      });

      if (rowsInteres.length === 0) {
        setMensaje({
          tipo: 'error',
          texto: '⚠️ Ningún trabajador tiene saldo acumulado de prestaciones aún para generar intereses.',
        });
        setProcesando(false);
        return;
      }

      const { error } = await supabase.from('prestaciones_movimientos').insert(rowsInteres);
      if (error) throw error;

      setMensaje({
        tipo: 'exito',
        texto: `✅ Intereses mensuales abonados a ${rowsInteres.length} trabajadores (Tasa anual ${tasaInteresBCV}%).`,
      });
      await cargarDatosProyecto();
    } catch (err: any) {
      setMensaje({ tipo: 'error', texto: 'Error abonando intereses: ' + (err?.message || 'Error.') });
    } finally {
      setProcesando(false);
    }
  };
  const registrarAnticipoPrestaciones = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trabajadorAnticipo || montoAnticipoBs <= 0) return;

    setProcesando(true);
    try {
      const { error } = await supabase.from('prestaciones_movimientos').insert([
        {
          cedula: trabajadorAnticipo.cedula,
          nombre_completo: `${trabajadorAnticipo.nombres} ${trabajadorAnticipo.apellidos}`,
          proyecto,
          anio,
          mes,
          tipo_movimiento: 'ANTICIPO',
          dias_abonados: 0,
          salario_integral_diario: 0,
          tasa_interes_bcv: 0,
          monto_bs: Number(montoAnticipoBs.toFixed(2)),
          observacion: motivoAnticipo.trim(),
          registrado_por: nombreAnalista,
        },
      ]);
      if (error) throw error;

      setMensaje({
        tipo: 'exito',
        texto: `✅ Anticipo de Bs ${montoAnticipoBs.toFixed(2)} registrado para ${trabajadorAnticipo.nombres} ${trabajadorAnticipo.apellidos}.`,
      });
      setTrabajadorAnticipo(null);
      setMontoAnticipoBs(0);
      await cargarDatosProyecto();
    } catch (err: any) {
      setMensaje({ tipo: 'error', texto: 'Error registrando anticipo: ' + (err?.message || 'Error.') });
    } finally {
      setProcesando(false);
    }
  };

  const procesarYExportarUtilidades = async () => {
    if (filasUtilidades.length === 0) return;
    setProcesando(true);
    setMensaje(null);

    try {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet(`UTILIDADES_${anio}`);
      ws.columns = [
        { width: 16 },
        { width: 32 },
        { width: 14 },
        { width: 16 },
        { width: 18 },
        { width: 16 },
        { width: 18 },
      ];

      ws.addRow([`SEGURIDAD VIP 3000 C.A. — CÁLCULO DE UTILIDADES ${anio} (${proyecto})`]);
      ws.addRow(['CÉDULA', 'TRABAJADOR', 'MESES LAB.', 'DÍAS UTIL.', 'MONTO BRUTO (Bs)', 'INCES 0.5%', 'NETO A PAGAR (Bs)']);

      const rowsDb: any[] = [];
      filasUtilidades.forEach((f) => {
        const diasProp = Number(((diasUtilidadesAnio / 12) * Number(f.mesesLaborados || 0)).toFixed(2));
        const bruto = Number((diasProp * salarioNormalDiarioUtil).toFixed(2));
        const inces = aplicarRetencionInces ? Number((bruto * 0.005).toFixed(2)) : 0;
        const neto = Number((bruto - inces).toFixed(2));

        ws.addRow([
          f.cedula,
          `${f.apellidos}, ${f.nombres}`,
          f.mesesLaborados,
          diasProp,
          bruto,
          inces,
          neto,
        ]);

        if (neto > 0) {
          rowsDb.push({
            anio,
            cedula: f.cedula,
            nombre_completo: `${f.nombres} ${f.apellidos}`,
            proyecto,
            meses_laborados: Number(f.mesesLaborados || 0),
            dias_utilidades: diasProp,
            salario_diario_base: salarioNormalDiarioUtil,
            monto_bruto_bs: bruto,
            deduccion_inces_bs: inces,
            monto_neto_bs: neto,
            pagado_por: nombreAnalista,
          });
        }
      });

      if (rowsDb.length > 0) {
        await supabase.from('utilidades_pagadas').insert(rowsDb);
      }

      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Utilidades_${proyecto.replace(/\s+/g, '_')}_${anio}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);

      setMensaje({
        tipo: 'exito',
        texto: `✅ Utilidades ${anio} de ${proyecto} calculadas, archivadas y exportadas en Excel.`,
      });
    } catch (err: any) {
      setMensaje({ tipo: 'error', texto: 'Error procesando utilidades: ' + (err?.message || 'Error.') });
    } finally {
      setProcesando(false);
    }
  };

  const descargarEstadoCuentaPDF = (of: any) => {
    const res = obtenerResumenPrestacionesTrabajador(of.cedula);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 216, 24, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('SEGURIDAD VIP 3000 C.A. — ESTADO DE CUENTA DE PRESTACIONES SOCIALES', 14, 11);
    doc.setFontSize(9);
    doc.setTextColor(147, 197, 253);
    doc.text(`Art. 142 LOTTT  |  Proyecto: ${proyecto}  |  Emisión: ${new Date().toLocaleDateString('es-VE')}`, 14, 18);

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(10);
    doc.text(`Trabajador: ${of.nombres} ${of.apellidos}   |   C.I.: ${of.cedula}`, 14, 34);
    doc.text(`Capital Abonado (Garantía + Antigüedad): Bs ${res.capitalAbonado.toFixed(2)}`, 14, 44);
    doc.text(`Intereses Acumulados: Bs ${res.interesesAcumulados.toFixed(2)}`, 14, 51);
    doc.text(`Anticipos Otorgados: Bs ${res.anticiposPagados.toFixed(2)}`, 14, 58);
    doc.setFontSize(11);
    doc.text(`SALDO NETO ACUMULADO: Bs ${res.saldoDisponible.toFixed(2)}`, 14, 68);
    doc.setFontSize(9.5);
    doc.text(`Disponible para Anticipo (Hasta 75% Art. 144 LOTTT): Bs ${res.maximoAnticipo75.toFixed(2)}`, 14, 75);

    doc.save(`Estado_Prestaciones_${of.cedula}.pdf`);
  };

  const fmtBs = (n: number) =>
    Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-6">
      <div className="bg-white p-5 md:p-6 rounded-2xl shadow-sm border-l-4 border-indigo-600">
        <span className="text-xs font-bold text-indigo-600 uppercase tracking-wider">
          Módulo Analista / RRHH — LOTTT Venezuela
        </span>
        <h1 className="text-2xl font-bold text-slate-800 mt-0.5 flex items-center gap-2">
          <Landmark className="text-indigo-600" size={26} /> Prestaciones Sociales, Intereses y Utilidades
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Control trimestral de garantía de prestaciones (Art. 142 LOTTT), cálculo de intereses BCV, anticipos (75%) y liquidación anual de utilidades.
        </p>
      </div>

      {mensaje && (
        <div
          className={`p-4 rounded-xl text-sm border flex items-start gap-2 ${
            mensaje.tipo === 'exito'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {mensaje.tipo === 'exito' ? (
            <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
          ) : (
            <AlertCircle size={18} className="shrink-0 mt-0.5" />
          )}
          <span>{mensaje.texto}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white p-2 rounded-2xl shadow-sm border border-slate-200">
        <button
          type="button"
          onClick={() => setPestana('PRESTACIONES')}
          className={`py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer ${
            pestana === 'PRESTACIONES' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Percent size={18} /> PRESTACIONES SOCIALES E INTERESES
        </button>
        <button
          type="button"
          onClick={() => setPestana('UTILIDADES')}
          className={`py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer ${
            pestana === 'UTILIDADES' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Gift size={18} /> CÁLCULO Y PAGO DE UTILIDADES
        </button>
      </div>

      <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-600 uppercase mb-1 flex items-center gap-1">
            <Building2 size={13} /> Proyecto
          </label>
          <select
            value={proyecto}
            onChange={(e) => setProyecto(e.target.value)}
            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
          >
            {listaProyectos.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Mes de Abono / Corte</label>
          <select
            value={mes}
            onChange={(e) => setMes(Number(e.target.value))}
            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
          >
            {NOMBRES_MESES.map((m, idx) => (
              <option key={m} value={idx + 1}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Año</label>
          <input
            type="number"
            value={anio}
            onChange={(e) => setAnio(Number(e.target.value))}
            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
          />
        </div>
      </div>
      {pestana === 'PRESTACIONES' ? (
        <div className="space-y-5">
          <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-indigo-50/60 border border-indigo-200 space-y-3">
              <div className="text-xs font-black text-indigo-900 uppercase">
                1. Abono Trimestral Garantía (Art. 142 LOTTT)
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Salario Integral Diario Base (Bs)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={salarioIntegralDiario}
                  onChange={(e) => setSalarioIntegralDiario(Number(e.target.value))}
                  className="w-full border border-indigo-300 rounded-xl px-3 py-2 text-sm font-black bg-white"
                />
              </div>
              <button
                type="button"
                disabled={procesando || personalProyecto.length === 0}
                onClick={ejecutarAbonoTrimestralLOTTT}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-black bg-indigo-600 text-white hover:bg-indigo-700 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <PlusCircle size={15} /> Abonar 15 Días + Antigüedad a Plantilla
              </button>
            </div>

            <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-3">
              <div className="text-xs font-black text-emerald-900 uppercase">
                2. Abono Mensual de Intereses (Tasa BCV)
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tasa Anual Referencial BCV (%)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={tasaInteresBCV}
                  onChange={(e) => setTasaInteresBCV(Number(e.target.value))}
                  className="w-full border border-emerald-300 rounded-xl px-3 py-2 text-sm font-black bg-white"
                />
              </div>
              <button
                type="button"
                disabled={procesando || personalProyecto.length === 0}
                onClick={calcularYAbonarInteresesMensuales}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-black bg-emerald-600 text-white hover:bg-emerald-700 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Percent size={15} /> Calcular y Abonar Intereses del Mes
              </button>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 overflow-x-auto">
            <h2 className="text-sm font-black text-slate-800 uppercase mb-3">
              Acumulado Individual de Prestaciones Sociales ({personalProyecto.length} activos)
            </h2>
            {cargando ? (
              <p className="text-center text-slate-500 py-8 text-sm">Cargando acumulados...</p>
            ) : (
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 border-b">
                    <th className="p-2.5">Trabajador</th>
                    <th className="p-2.5 text-right">Capital (Bs)</th>
                    <th className="p-2.5 text-right">Intereses (Bs)</th>
                    <th className="p-2.5 text-right">Anticipos (Bs)</th>
                    <th className="p-2.5 text-right">Saldo Neto (Bs)</th>
                    <th className="p-2.5 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {personalProyecto.map((of) => {
                    const res = obtenerResumenPrestacionesTrabajador(of.cedula);
                    return (
                      <tr key={of.id} className="hover:bg-slate-50">
                        <td className="p-2.5 font-bold text-slate-800">
                          {of.apellidos}, {of.nombres}
                          <div className="text-[11px] font-mono text-slate-500">C.I. {of.cedula}</div>
                        </td>
                        <td className="p-2.5 text-right font-semibold">{fmtBs(res.capitalAbonado)}</td>
                        <td className="p-2.5 text-right font-semibold text-emerald-700">{fmtBs(res.interesesAcumulados)}</td>
                        <td className="p-2.5 text-right font-semibold text-red-700">-{fmtBs(res.anticiposPagados)}</td>
                        <td className="p-2.5 text-right font-black text-indigo-900">{fmtBs(res.saldoDisponible)}</td>
                        <td className="p-2.5 text-center space-x-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setTrabajadorAnticipo(of);
                              setMontoAnticipoBs(res.maximoAnticipo75);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 font-bold text-[11px] hover:bg-amber-200 cursor-pointer"
                          >
                            Anticipo
                          </button>
                          <button
                            type="button"
                            onClick={() => descargarEstadoCuentaPDF(of)}
                            className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-bold text-[11px] hover:bg-slate-800 cursor-pointer"
                          >
                            PDF
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 space-y-4 overflow-x-auto">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end border-b border-slate-100 pb-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Días de Utilidades (Año)</label>
              <input
                type="number"
                min={30}
                max={120}
                value={diasUtilidadesAnio}
                onChange={(e) => setDiasUtilidadesAnio(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-black"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Salario Diario Base (Bs)</label>
              <input
                type="number"
                step="0.01"
                value={salarioNormalDiarioUtil}
                onChange={(e) => setSalarioNormalDiarioUtil(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-black"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 pb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={aplicarRetencionInces}
                onChange={(e) => setAplicarRetencionInces(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              Retener 0.5% INCES (Art. 131 LOTTT)
            </label>

            <button
              type="button"
              disabled={procesando || filasUtilidades.length === 0}
              onClick={procesarYExportarUtilidades}
              className="py-2.5 px-4 rounded-xl text-xs font-black bg-emerald-600 text-white hover:bg-emerald-700 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download size={15} /> Procesar y Descargar Excel
            </button>
          </div>

          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-700 border-b">
                <th className="p-2.5">Trabajador</th>
                <th className="p-2.5 text-center">Meses Lab.</th>
                <th className="p-2.5 text-right">Días Prop.</th>
                <th className="p-2.5 text-right">Monto Bruto</th>
                <th className="p-2.5 text-right">INCES 0.5%</th>
                <th className="p-2.5 text-right">Neto a Pagar (Bs)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filasUtilidades.map((f, idx) => {
                const diasProp = Number(((diasUtilidadesAnio / 12) * Number(f.mesesLaborados || 0)).toFixed(2));
                const bruto = Number((diasProp * salarioNormalDiarioUtil).toFixed(2));
                const inces = aplicarRetencionInces ? Number((bruto * 0.005).toFixed(2)) : 0;
                const neto = Number((bruto - inces).toFixed(2));
                return (
                  <tr key={f.id || idx} className="hover:bg-slate-50">
                    <td className="p-2.5 font-bold text-slate-800">
                      {f.apellidos}, {f.nombres} <span className="font-mono text-slate-500">({f.cedula})</span>
                    </td>
                    <td className="p-2.5 text-center">
                      <input
                        type="number"
                        min={0}
                        max={12}
                        value={f.mesesLaborados}
                        onChange={(e) => {
                          const copia = [...filasUtilidades];
                          copia[idx] = { ...f, mesesLaborados: Number(e.target.value) };
                          setFilasUtilidades(copia);
                        }}
                        className="w-14 text-center border border-slate-300 rounded py-1 font-bold"
                      />
                    </td>
                    <td className="p-2.5 text-right font-semibold">{diasProp}</td>
                    <td className="p-2.5 text-right font-semibold">{fmtBs(bruto)}</td>
                    <td className="p-2.5 text-right text-red-700">-{fmtBs(inces)}</td>
                    <td className="p-2.5 text-right font-black text-emerald-700">{fmtBs(neto)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {trabajadorAnticipo && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <form onSubmit={registrarAnticipoPrestaciones} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-800">Registrar Anticipo de Prestaciones</h3>
            <p className="text-xs text-slate-600">
              Trabajador: <strong>{trabajadorAnticipo.nombres} {trabajadorAnticipo.apellidos}</strong> ({trabajadorAnticipo.cedula})
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Monto Anticipo (Bs) *</label>
              <input
                type="number"
                step="0.01"
                required
                value={montoAnticipoBs}
                onChange={(e) => setMontoAnticipoBs(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm font-black"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Motivo Legal (Art. 144 LOTTT)</label>
              <input
                type="text"
                required
                value={motivoAnticipo}
                onChange={(e) => setMotivoAnticipo(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTrabajadorAnticipo(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={procesando}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-amber-600 text-white hover:bg-amber-700 cursor-pointer"
              >
                Confirmar Anticipo
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
