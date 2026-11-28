import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { PROYECTOS } from '../data/constants';
import ExcelJS from 'exceljs';
import {
  FileSpreadsheet,
  FileCode2,
  Building2,
  Landmark,
  Download,
  CheckCircle2,
  AlertCircle,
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

const pad2 = (n: number) => String(n).padStart(2, '0');

export default function DeberesFormalesTxtPage() {
  const hoy = new Date();
  const listaProyectos = ['TODOS', ...[...PROYECTOS].sort()];

  const [proyecto, setProyecto] = useState<string>('TODOS');
  const [anio, setAnio] = useState<number>(hoy.getFullYear());
  const [mes, setMes] = useState<number>(hoy.getMonth() + 1);
  const [quincena, setQuincena] = useState<'1ERA' | '2DA' | 'MES'>('1ERA');

  const [bancoEmisor, setBancoEmisor] = useState<'VENEZUELA' | 'BANESCO' | 'MERCANTIL' | 'PROVINCIAL' | 'BNC'>('VENEZUELA');
  const [cuentaEmpresa, setCuentaEmpresa] = useState<string>('01020000000000000000');
  const [fechaEjecucion, setFechaEjecucion] = useState<string>(hoy.toLocaleDateString('en-CA'));
  const [porcentajePensiones, setPorcentajePensiones] = useState<number>(9);

  const [recibosPeriodo, setRecibosPeriodo] = useState<any[]>([]);
  const [fichasMap, setFichasMap] = useState<Record<string, any>>({});
  const [plantillaActiva, setPlantillaActiva] = useState<any[]>([]);
  const [cargando, setCargando] = useState<boolean>(false);
  const [mensaje, setMensaje] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(null);

  const cargarDatosPeriodo = async () => {
    setCargando(true);
    setMensaje(null);
    try {
      let qRec = supabase
        .from('recibos_nomina_emitidos')
        .select('*')
        .eq('anio', anio)
        .eq('mes', mes);

      if (proyecto !== 'TODOS') qRec = qRec.eq('proyecto', proyecto);
      if (quincena !== 'MES') qRec = qRec.eq('quincena', quincena);

      const { data: recs } = await qRec;
      setRecibosPeriodo(Array.isArray(recs) ? recs : []);

      const { data: fichas } = await supabase
        .from('aspirantes_reclutamiento')
        .select('cedula, nacionalidad, nombres, apellidos, banco, numero_cuenta, tipo_cuenta');

      const mapa: Record<string, any> = {};
      if (Array.isArray(fichas)) {
        fichas.forEach((f) => {
          const cedNum = String(f.cedula || '').replace(/\D/g, '');
          if (cedNum) mapa[cedNum] = f;
        });
      }
      setFichasMap(mapa);

      let qPlant = supabase.from('plantilla_proyectos').select('*').eq('estado', 'ACTIVO');
      if (proyecto !== 'TODOS') qPlant = qPlant.eq('proyecto', proyecto);
      const { data: plant } = await qPlant;
      setPlantillaActiva(Array.isArray(plant) ? plant : []);
    } catch (err) {
      console.error('Error cargando deberes formales:', err);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargarDatosPeriodo();
  }, [proyecto, anio, mes, quincena]);
  const descargarArchivoTexto = (nombreArchivo: string, contenido: string) => {
    const blob = new Blob([contenido], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombreArchivo;
    a.click();
    URL.revokeObjectURL(url);
  };

  const generarTXTBancario = () => {
    if (recibosPeriodo.length === 0) {
      setMensaje({
        tipo: 'error',
        texto: '⚠️ No hay recibos de nómina pagados en este período. Primero liquide y marque como pagada la nómina en "Nómina y Recibos".',
      });
      return;
    }

    const agrupadoPorCedula: Record<string, { cedulaNum: string; nac: string; nombre: string; cuenta: string; monto: number }> = {};

    recibosPeriodo.forEach((r) => {
      const cedRaw = String(r.cedula || '');
      const cedNum = cedRaw.replace(/\D/g, '');
      const nac = cedRaw.toUpperCase().startsWith('E') ? 'E' : 'V';
      const ficha = fichasMap[cedNum];
      const cuenta = String(ficha?.numero_cuenta || '').replace(/\D/g, '').padEnd(20, '0').slice(0, 20);

      if (!agrupadoPorCedula[cedNum]) {
        agrupadoPorCedula[cedNum] = {
          cedulaNum: cedNum,
          nac,
          nombre: String(r.nombre_completo || 'TRABAJADOR').toUpperCase(),
          cuenta,
          monto: 0,
        };
      }
      agrupadoPorCedula[cedNum].monto += Number(r.neto_pagado || 0);
    });

    const listaPagos = Object.values(agrupadoPorCedula).filter((x) => x.monto > 0);
    const totalGeneral = listaPagos.reduce((acc, x) => acc + x.monto, 0);
    const fechaCompacta = fechaEjecucion.replace(/-/g, '');
    const cuentaCargo = cuentaEmpresa.replace(/\D/g, '').padEnd(20, '0').slice(0, 20);

    const lineas: string[] = [];

    // Cabecera estándar de lote bancario
    lineas.push(
      `HEADER|J294915493|SEGURIDAD VIP 3000 CA|${bancoEmisor}|${cuentaCargo}|${fechaCompacta}|${listaPagos.length}|${totalGeneral.toFixed(2)}`
    );

    listaPagos.forEach((item, idx) => {
      const ref = String(idx + 1).padStart(6, '0');
      const cedPad = item.cedulaNum.padStart(10, '0');
      const montoStr = item.monto.toFixed(2);
      lineas.push(
        `DETALLE|${ref}|${item.nac}|${cedPad}|${item.nombre.slice(0, 40)}|${item.cuenta}|${montoStr}|PAGO NOMINA VIP3000`
      );
    });

    const nombreFile = `TXT_NOMINA_${bancoEmisor}_${proyecto.replace(/\s+/g, '_')}_${quincena}_${NOMBRES_MESES[mes - 1]}_${anio}.txt`;
    descargarArchivoTexto(nombreFile, lineas.join('\r\n'));

    setMensaje({
      tipo: 'exito',
      texto: `✅ Archivo TXT Bancario (${bancoEmisor}) generado con ${listaPagos.length} transferencias por un total de Bs ${totalGeneral.toLocaleString('es-VE', { minimumFractionDigits: 2 })}.`,
    });
  };

  const generarTXTFAOV = () => {
    const baseList = recibosPeriodo.length > 0 ? recibosPeriodo : plantillaActiva;
    if (baseList.length === 0) {
      setMensaje({ tipo: 'error', texto: '⚠️ No hay trabajadores registrados para generar el TXT de FAOV.' });
      return;
    }

    const porTrabajador: Record<string, { nac: string; ced: string; nombres: string; apellidos: string; devengado: number }> = {};

    if (recibosPeriodo.length > 0) {
      recibosPeriodo.forEach((r) => {
        const cedRaw = String(r.cedula || '');
        const ced = cedRaw.replace(/\D/g, '');
        const nac = cedRaw.toUpperCase().startsWith('E') ? 'E' : 'V';
        const ficha = fichasMap[ced];
        const dev = Number(r.recibo_json?.totalDevengado || r.neto_pagado || 0);

        if (!porTrabajador[ced]) {
          porTrabajador[ced] = {
            nac,
            ced,
            nombres: String(ficha?.nombres || r.nombre_completo || '').toUpperCase(),
            apellidos: String(ficha?.apellidos || '').toUpperCase(),
            devengado: 0,
          };
        }
        porTrabajador[ced].devengado += dev;
      });
    } else {
      plantillaActiva.forEach((p) => {
        const ced = String(p.cedula || '').replace(/\D/g, '');
        const nac = String(p.cedula || '').toUpperCase().startsWith('E') ? 'E' : 'V';
        porTrabajador[ced] = {
          nac,
          ced,
          nombres: String(p.nombres || '').toUpperCase(),
          apellidos: String(p.apellidos || '').toUpperCase(),
          devengado: 1300,
        };
      });
    }

    // Formato oficial BANAVIH FAOV: NAC,CEDULA,PRIMER_NOMBRE,SEGUNDO_NOMBRE,PRIMER_APELLIDO,SEGUNDO_APELLIDO,SALARIO_MENSUAL,FECHA_INGRESO
    const lineas = Object.values(porTrabajador).map((t) => {
      const partesNom = t.nombres.split(' ');
      const partesApe = t.apellidos.split(' ');
      const salCentavos = Math.round(t.devengado * 100);
      return `${t.nac},${t.ced},${partesNom.at(0) || ''},${partesNom.at(1) || ''},${partesApe.at(0) || ''},${partesApe.at(1) || ''},${salCentavos},01${pad2(mes)}${anio}`;
    });

    const nombreFile = `FAOV_J294915493_${pad2(mes)}${anio}.txt`;
    descargarArchivoTexto(nombreFile, lineas.join('\r\n'));

    setMensaje({
      tipo: 'exito',
      texto: `✅ Archivo TXT oficial BANAVIH / FAOV (${nombreFile}) descargado con ${lineas.length} trabajadores.`,
    });
  };
  const exportarExcelDeberesFormales = async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(`DEBERES_${NOMBRES_MESES[mes - 1]}_${anio}`);

    ws.columns = [
      { width: 15 },
      { width: 32 },
      { width: 22 },
      { width: 18 },
      { width: 16 },
      { width: 16 },
      { width: 16 },
      { width: 18 },
    ];

    ws.addRow([`SEGURIDAD VIP 3000 C.A. (RIF: J-29491549-3) — RESUMEN DEBERES FORMALES Y PARAFISCALES`]);
    ws.addRow([`PERÍODO: ${NOMBRES_MESES[mes - 1]} ${anio}   |   PROYECTO: ${proyecto}`]);
    ws.addRow([]);
    ws.addRow([
      'CÉDULA',
      'TRABAJADOR',
      'PROYECTO',
      'DEVENGADO MES (Bs)',
      'IVSS (4% Trab / 9% Pat)',
      'FAOV (1% Trab / 2% Pat)',
      'INCES (2% Patronal)',
      `LEY PENSIONES (${porcentajePensiones}%)`,
    ]);

    const mapaTrab: Record<string, { cedula: string; nombre: string; proyecto: string; devengado: number }> = {};

    recibosPeriodo.forEach((r) => {
      const ced = String(r.cedula || '').toUpperCase();
      const dev = Number(r.recibo_json?.totalDevengado || r.neto_pagado || 0);
      if (!mapaTrab[ced]) {
        mapaTrab[ced] = {
          cedula: ced,
          nombre: String(r.nombre_completo || '').toUpperCase(),
          proyecto: String(r.proyecto || ''),
          devengado: 0,
        };
      }
      mapaTrab[ced].devengado += dev;
    });

    const lista = Object.values(mapaTrab);
    let totDev = 0;
    let totIvss = 0;
    let totFaov = 0;
    let totInces = 0;
    let totPensiones = 0;

    lista.forEach((item) => {
      const ivss = Number((item.devengado * 0.13).toFixed(2));
      const faov = Number((item.devengado * 0.03).toFixed(2));
      const inces = Number((item.devengado * 0.02).toFixed(2));
      const pensiones = Number((item.devengado * (porcentajePensiones / 100)).toFixed(2));

      totDev += item.devengado;
      totIvss += ivss;
      totFaov += faov;
      totInces += inces;
      totPensiones += pensiones;

      ws.addRow([item.cedula, item.nombre, item.proyecto, item.devengado, ivss, faov, inces, pensiones]);
    });

    ws.addRow([]);
    ws.addRow([
      '',
      'TOTALES DEL PERÍODO:',
      '',
      Number(totDev.toFixed(2)),
      Number(totIvss.toFixed(2)),
      Number(totFaov.toFixed(2)),
      Number(totInces.toFixed(2)),
      Number(totPensiones.toFixed(2)),
    ]);

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Deberes_Formales_Parafiscales_${NOMBRES_MESES[mes - 1]}_${anio}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);

    setMensaje({
      tipo: 'exito',
      texto: `✅ Planilla Excel de Deberes Formales (IVSS, FAOV, INCES y Ley de Pensiones) descargada.`,
    });
  };
  const totalNetoLote = recibosPeriodo.reduce((acc, r) => acc + Number(r.neto_pagado || 0), 0);
  const totalDevengadoLote = recibosPeriodo.reduce(
    (acc, r) => acc + Number(r.recibo_json?.totalDevengado || r.neto_pagado || 0),
    0
  );
  const fmtBs = (n: number) =>
    Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-6">
      <div className="bg-white p-5 md:p-6 rounded-2xl shadow-sm border-l-4 border-emerald-600">
        <span className="text-xs font-bold text-emerald-600 uppercase tracking-wider">
          Módulo Analista / RRHH — Obligaciones Legales y Tesorería
        </span>
        <h1 className="text-2xl font-bold text-slate-800 mt-0.5 flex items-center gap-2">
          <FileCode2 className="text-emerald-600" size={26} /> Deberes Formales, Parafiscales y TXT Bancario
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Genere archivos TXT de pago masivo para bancos, TXT oficial BANAVIH (FAOV) y declaraciones consolidadas de IVSS, INCES y Ley de Pensiones.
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

      <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3">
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
          <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Mes</label>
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

        <div>
          <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Alcance</label>
          <select
            value={quincena}
            onChange={(e) => setQuincena(e.target.value as any)}
            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
          >
            <option value="1ERA">1ERA QUINCENA</option>
            <option value="2DA">2DA QUINCENA</option>
            <option value="MES">MES COMPLETO (1ERA + 2DA)</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 space-y-4">
          <h2 className="text-sm font-black text-slate-800 uppercase flex items-center gap-2 border-b pb-2">
            <Landmark size={17} className="text-blue-600" /> 1. Generación de TXT Bancario (Pago Masivo)
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-bold text-slate-600 mb-1">Banco Emisor</label>
              <select
                value={bancoEmisor}
                onChange={(e) => setBancoEmisor(e.target.value as any)}
                className="w-full border border-slate-300 rounded-xl px-2.5 py-2 font-bold"
              >
                <option value="VENEZUELA">BANCO DE VENEZUELA</option>
                <option value="BANESCO">BANESCO</option>
                <option value="MERCANTIL">MERCANTIL</option>
                <option value="PROVINCIAL">BBVA PROVINCIAL</option>
                <option value="BNC">BNC</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-600 mb-1">Cuenta Empresa (20 díg.)</label>
              <input
                type="text"
                maxLength={20}
                value={cuentaEmpresa}
                onChange={(e) => setCuentaEmpresa(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-2.5 py-2 font-mono font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-600 mb-1">Fecha Ejecución</label>
              <input
                type="date"
                value={fechaEjecucion}
                onChange={(e) => setFechaEjecucion(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-2.5 py-2 font-bold"
              />
            </div>
          </div>

          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
            <div>
              <span className="text-slate-500">Recibos pagados en período:</span>{' '}
              <strong className="text-slate-900">{recibosPeriodo.length}</strong>
            </div>
            <div>
              <span className="text-slate-500">Total Lote TXT:</span>{' '}
              <strong className="text-emerald-700 text-sm">Bs {fmtBs(totalNetoLote)}</strong>
            </div>
          </div>

          <button
            type="button"
            disabled={cargando}
            onClick={generarTXTBancario}
            className="w-full py-3 px-4 rounded-xl text-xs font-black bg-blue-600 text-white hover:bg-blue-700 flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download size={16} /> Descargar Archivo TXT Bancario (.txt)
          </button>
        </div>

        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 space-y-4">
          <h2 className="text-sm font-black text-slate-800 uppercase flex items-center gap-2 border-b pb-2">
            <FileSpreadsheet size={17} className="text-emerald-600" /> 2. Declaraciones Parafiscales (IVSS / FAOV / INCES / Pensiones)
          </h2>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-bold text-slate-600 mb-1">Contribución Ley Pensiones (%)</label>
              <input
                type="number"
                step="0.1"
                value={porcentajePensiones}
                onChange={(e) => setPorcentajePensiones(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 font-black"
              />
            </div>

            <div className="bg-emerald-50 p-2.5 rounded-xl border border-emerald-200">
              <div className="text-[11px] font-bold text-emerald-800">Base Devengada Período</div>
              <div className="text-sm font-black text-emerald-950 mt-0.5">Bs {fmtBs(totalDevengadoLote)}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={generarTXTFAOV}
              className="py-3 px-4 rounded-xl text-xs font-black bg-slate-900 text-white hover:bg-slate-800 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FileCode2 size={15} /> TXT Oficial FAOV / BANAVIH
            </button>

            <button
              type="button"
              onClick={exportarExcelDeberesFormales}
              className="py-3 px-4 rounded-xl text-xs font-black bg-emerald-600 text-white hover:bg-emerald-700 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet size={15} /> Planilla Excel Parafiscales
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
