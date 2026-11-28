import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { PROYECTOS } from '../data/constants';
import SignaturePad from '../components/SignaturePad';
import {
  CAUSAS_ART_79_LOTTT,
  generarPDFAmonestacion,
} from '../utils/pdfAmonestacion';
import {
  AlertTriangle,
  Search,
  CheckCircle2,
  XCircle,
  Download,
  ShieldAlert,
  DollarSign,
  FileSignature,
} from 'lucide-react';

export default function AmonestacionesPage() {
  const { currentUser } = useAuth();
  const rol = (currentUser?.role || '').toLowerCase();
  const esLider = rol === 'lider';
  const esOperaciones = rol === 'operaciones';
  const esDirectivaOAdmin = ['directiva', 'administrador', 'admin'].includes(rol);
  const puedeAutorizar = esOperaciones || esDirectivaOAdmin;

  const nombreAutoridad = currentUser?.nombre_completo || currentUser?.username || 'Autoridad';
  const cargoAutoridad =
    rol === 'lider'
      ? 'LÍDER DE PROYECTO'
      : rol === 'operaciones'
      ? 'JEFE / COORDINADOR DE OPERACIONES'
      : rol === 'directiva'
      ? 'DIRECTOR DE OPERACIONES / DIRECTIVA'
      : 'ADMINISTRADOR GENERAL';

  const proyectosLider: string[] =
    Array.isArray(currentUser?.proyectos) && currentUser.proyectos.length > 0
      ? currentUser.proyectos
      : currentUser?.proyecto_id
      ? [currentUser.proyecto_id]
      : [];

  const [pestana, setPestana] = useState<'EMITIR' | 'BANDEJA'>('EMITIR');
  const [listaAmonestaciones, setListaAmonestaciones] = useState<any[]>([]);
  const [cargandoLista, setCargandoLista] = useState<boolean>(false);

  const [cedulaBuscar, setCedulaBuscar] = useState<string>('');
  const [buscandoCedula, setBuscandoCedula] = useState<boolean>(false);
  const [sancionadoData, setSancionadoData] = useState<{
    cedula: string;
    nombre: string;
    cargo: string;
    proyecto: string;
  } | null>(null);

  const [tipoSancion, setTipoSancion] = useState<'SIMPLE' | 'SEVERA'>('SIMPLE');
  const [literalCausa, setLiteralCausa] = useState<string>('');
  const [hechosExactos, setHechosExactos] = useState<string>('');
  const [montoUsd, setMontoUsd] = useState<number>(0);

  const [negoFirmar, setNegoFirmar] = useState<boolean>(false);
  const [firmaSancionado, setFirmaSancionado] = useState<string | null>(null);
  const [firmaAutoridad, setFirmaAutoridad] = useState<string | null>(null);
  const [testigo1Nombre, setTestigo1Nombre] = useState<string>('');
  const [testigo1Cedula, setTestigo1Cedula] = useState<string>('');
  const [firmaTestigo1, setFirmaTestigo1] = useState<string | null>(null);
  const [testigo2Nombre, setTestigo2Nombre] = useState<string>('');
  const [testigo2Cedula, setTestigo2Cedula] = useState<string>('');
  const [firmaTestigo2, setFirmaTestigo2] = useState<string | null>(null);

  const [guardando, setGuardando] = useState<boolean>(false);
  const [mensaje, setMensaje] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(null);

  const [amonestacionAutorizando, setAmonestacionAutorizando] = useState<any | null>(null);
  const [firmaDirectorModal, setFirmaDirectorModal] = useState<string | null>(null);
  const [montoUsdModal, setMontoUsdModal] = useState<number>(0);

  const cargarAmonestaciones = async () => {
    setCargandoLista(true);
    try {
      let query = supabase
        .from('amonestaciones_personal')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);

      if (esLider && proyectosLider.length > 0) {
        query = query.in('proyecto', proyectosLider);
      }

      const { data } = await query;
      setListaAmonestaciones(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Error cargando amonestaciones:', err);
    } finally {
      setCargandoLista(false);
    }
  };

  useEffect(() => {
    cargarAmonestaciones();
  }, []);

  const cambiarTipoSancion = (nuevoTipo: 'SIMPLE' | 'SEVERA') => {
    setTipoSancion(nuevoTipo);
    setMontoUsd(nuevoTipo === 'SEVERA' ? 5.0 : 0);
  };
  const buscarTrabajadorPorCedula = async () => {
    const limpia = cedulaBuscar.replace(/\D/g, '');
    if (!limpia) return;

    setBuscandoCedula(true);
    setMensaje(null);
    setSancionadoData(null);

    try {
      const { data: enPlantilla } = await supabase
        .from('plantilla_proyectos')
        .select('*')
        .ilike('cedula', `%${limpia}%`)
        .eq('estado', 'ACTIVO')
        .limit(1)
        .maybeSingle();

      if (enPlantilla) {
        const cargoTrab = String(enPlantilla.cargo || 'OFICIAL DE SEGURIDAD').toUpperCase();
        if (esLider && cargoTrab === 'LIDER') {
          setMensaje({
            tipo: 'error',
            texto: '⚠️ Un Líder no puede amonestar a otro Líder. Esa acción corresponde a Operaciones o Directiva.',
          });
          setBuscandoCedula(false);
          return;
        }
        if (
          esLider &&
          proyectosLider.length > 0 &&
          !proyectosLider.some((p) => p.toUpperCase() === String(enPlantilla.proyecto).toUpperCase())
        ) {
          setMensaje({
            tipo: 'error',
            texto: `⚠️ Este oficial pertenece al proyecto ${enPlantilla.proyecto}, fuera de su asignación.`,
          });
          setBuscandoCedula(false);
          return;
        }

        setSancionadoData({
          cedula: enPlantilla.cedula,
          nombre: `${enPlantilla.nombres} ${enPlantilla.apellidos}`.toUpperCase(),
          cargo: cargoTrab,
          proyecto: enPlantilla.proyecto,
        });
        setBuscandoCedula(false);
        return;
      }

      const { data: enUsers } = await supabase
        .from('users')
        .select('*')
        .ilike('cedula', `%${limpia}%`)
        .limit(1)
        .maybeSingle();

      if (enUsers) {
        if (esLider) {
          setMensaje({
            tipo: 'error',
            texto: '⚠️ Solo Operaciones o Directiva pueden sancionar a personal de mando/líderes.',
          });
          setBuscandoCedula(false);
          return;
        }
        const proyUser =
          Array.isArray(enUsers.proyectos) && enUsers.proyectos.length > 0
            ? enUsers.proyectos.at(0)
            : PROYECTOS.at(0) || 'GENERAL';

        setSancionadoData({
          cedula: enUsers.cedula || `V-${limpia}`,
          nombre: String(enUsers.nombre_completo || enUsers.username || '').toUpperCase(),
          cargo: String(enUsers.role || 'LIDER').toUpperCase(),
          proyecto: proyUser,
        });
        setBuscandoCedula(false);
        return;
      }

      setMensaje({
        tipo: 'error',
        texto: `No se encontró ningún trabajador o líder activo con la cédula "${limpia}".`,
      });
    } catch (err: any) {
      setMensaje({ tipo: 'error', texto: 'Error buscando cédula: ' + (err?.message || 'Error.') });
    } finally {
      setBuscandoCedula(false);
    }
  };

  const emitirSancionAdministrativa = async (e: React.FormEvent) => {
    e.preventDefault();
    setMensaje(null);

    if (!sancionadoData) {
      setMensaje({ tipo: 'error', texto: '⚠️ Primero busque y cargue los datos del trabajador por cédula.' });
      return;
    }
    if (!literalCausa) {
      setMensaje({
        tipo: 'error',
        texto: '⚠️ Debe seleccionar obligatoriamente una de las causas (letras a - f) del Art. 79 LOTTT.',
      });
      return;
    }
    if (!hechosExactos.trim()) {
      setMensaje({
        tipo: 'error',
        texto: '⚠️ Debe describir la acción exacta que motivó la amonestación.',
      });
      return;
    }
    if (!firmaAutoridad) {
      setMensaje({
        tipo: 'error',
        texto: '⚠️ Falta la firma digital de la Autoridad que sanciona.',
      });
      return;
    }

    if (!negoFirmar && !firmaSancionado) {
      setMensaje({
        tipo: 'error',
        texto: '🚫 BLOQUEADO: El trabajador sancionado debe firmar el acta (o marque "Se negó a firmar" y recabe las firmas de 2 testigos).',
      });
      return;
    }

    if (negoFirmar) {
      if (
        !testigo1Nombre.trim() ||
        !testigo1Cedula.trim() ||
        !firmaTestigo1 ||
        !testigo2Nombre.trim() ||
        !testigo2Cedula.trim() ||
        !firmaTestigo2
      ) {
        setMensaje({
          tipo: 'error',
          texto: '🚫 BLOQUEADO: Como el sancionado se negó a firmar, es obligatorio completar nombre, cédula y firma digital de AMBOS testigos (Testigo 1 y Testigo 2).',
        });
        return;
      }
    }

    setGuardando(true);
    try {
      const fechaHoyStr = new Date().toLocaleDateString('es-VE', { timeZone: 'America/Caracas' });
      const codigoDoc = `VIP-SA-${Date.now().toString().slice(-6)}`;
      const aprobadaDirecto = esDirectivaOAdmin;

      // Sanción SIMPLE = $0.00 | Sanción SEVERA = $5.00 por defecto (o valor fijado por Directiva)
      const montoAplicableUsd =
        tipoSancion === 'SIMPLE'
          ? 0
          : esDirectivaOAdmin
          ? Number(montoUsd || 5)
          : 5.0;

      const payload = {
        codigo_documento: codigoDoc,
        fecha_emision: fechaHoyStr,
        tipo_sancion: tipoSancion,
        cedula_sancionado: sancionadoData.cedula,
        nombre_sancionado: sancionadoData.nombre,
        cargo_sancionado: sancionadoData.cargo,
        proyecto: sancionadoData.proyecto,
        autoridad_id: currentUser?.id || null,
        autoridad_nombre: nombreAutoridad.toUpperCase(),
        autoridad_cargo: cargoAutoridad,
        literal_causa: literalCausa,
        hechos_exactos: hechosExactos.trim(),
        nego_firmar: negoFirmar,
        firma_sancionado_b64: negoFirmar ? null : firmaSancionado,
        firma_autoridad_b64: firmaAutoridad,
        testigo1_nombre: negoFirmar ? testigo1Nombre.trim().toUpperCase() : null,
        testigo1_cedula: negoFirmar ? testigo1Cedula.trim().toUpperCase() : null,
        firma_testigo1_b64: negoFirmar ? firmaTestigo1 : null,
        testigo2_nombre: negoFirmar ? testigo2Nombre.trim().toUpperCase() : null,
        testigo2_cedula: negoFirmar ? testigo2Cedula.trim().toUpperCase() : null,
        firma_testigo2_b64: negoFirmar ? firmaTestigo2 : null,
        firma_director_b64: aprobadaDirecto ? firmaAutoridad : null,
        autorizado_por: aprobadaDirecto ? nombreAutoridad.toUpperCase() : null,
        autorizado_at: aprobadaDirecto ? new Date().toISOString() : null,
        estatus: aprobadaDirecto ? 'AUTORIZADA' : 'PENDIENTE_OPERACIONES',
        monto_usd: montoAplicableUsd,
        descontada_en_nomina: false,
      };

      const { error } = await supabase.from('amonestaciones_personal').insert([payload]);
      if (error) throw error;

      await generarPDFAmonestacion(payload);

      setMensaje({
        tipo: 'exito',
        texto: aprobadaDirecto
          ? `✅ Sanción Administrativa ${tipoSancion} (${codigoDoc}) emitida, autorizada y descargada en PDF.`
          : `✅ Sanción Administrativa ${tipoSancion} (${codigoDoc}) registrada y descargada en PDF. Queda pendiente por firma/autorización de Operaciones/Directiva.`,
      });

      setSancionadoData(null);
      setCedulaBuscar('');
      setLiteralCausa('');
      setHechosExactos('');
      setFirmaSancionado(null);
      setFirmaAutoridad(null);
      setFirmaTestigo1(null);
      setFirmaTestigo2(null);
      setNegoFirmar(false);
      setPestana('BANDEJA');
      await cargarAmonestaciones();
    } catch (err: any) {
      setMensaje({ tipo: 'error', texto: 'Error guardando amonestación: ' + (err?.message || 'Error.') });
    } finally {
      setGuardando(false);
    }
  };
  const confirmarAutorizacionOperaciones = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amonestacionAutorizando || !firmaDirectorModal) {
      alert('⚠️ Debe estampar su firma digital para autorizar la sanción.');
      return;
    }

    setGuardando(true);
    try {
      const esSevera = amonestacionAutorizando.tipo_sancion === 'SEVERA';
      const montoFinalUsd = !esSevera
        ? 0
        : esDirectivaOAdmin
        ? Number(montoUsdModal || 5)
        : Number(amonestacionAutorizando.monto_usd || 5);

      const { error } = await supabase
        .from('amonestaciones_personal')
        .update({
          estatus: 'AUTORIZADA',
          firma_director_b64: firmaDirectorModal,
          autorizado_por: nombreAutoridad.toUpperCase(),
          autorizado_at: new Date().toISOString(),
          monto_usd: montoFinalUsd,
        })
        .eq('id', amonestacionAutorizando.id);

      if (error) throw error;

      const actualizada = {
        ...amonestacionAutorizando,
        estatus: 'AUTORIZADA',
        firma_director_b64: firmaDirectorModal,
        monto_usd: montoFinalUsd,
      };

      await generarPDFAmonestacion(actualizada);

      setMensaje({
        tipo: 'exito',
        texto: esSevera
          ? `✅ Sanción SEVERA ${amonestacionAutorizando.codigo_documento} AUTORIZADA ($${montoFinalUsd.toFixed(2)}) y enviada a Nómina.`
          : `✅ Sanción SIMPLE ${amonestacionAutorizando.codigo_documento} AUTORIZADA y archivada en expediente (sin descuento monetario).`,
      });
      setAmonestacionAutorizando(null);
      setFirmaDirectorModal(null);
      await cargarAmonestaciones();
    } catch (err: any) {
      setMensaje({ tipo: 'error', texto: 'Error autorizando sanción: ' + (err?.message || 'Error.') });
    } finally {
      setGuardando(false);
    }
  };

  const actualizarMontoDirectiva = async (item: any) => {
    if (!esDirectivaOAdmin || item.tipo_sancion !== 'SEVERA') return;
    const nuevoStr = window.prompt(
      `Monto actual de la sanción SEVERA ${item.codigo_documento}: $${item.monto_usd} USD.\nIngrese el nuevo monto en USD ($):`,
      String(item.monto_usd)
    );
    if (nuevoStr === null) return;
    const val = Number(nuevoStr);
    if (Number.isNaN(val) || val < 0) return;

    await supabase.from('amonestaciones_personal').update({ monto_usd: val }).eq('id', item.id);
    await cargarAmonestaciones();
  };

  const pendientesCount = listaAmonestaciones.filter((a) => a.estatus === 'PENDIENTE_OPERACIONES').length;

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto space-y-6">
      <div className="bg-white p-5 md:p-6 rounded-2xl shadow-sm border-l-4 border-red-600">
        <span className="text-xs font-bold text-red-600 uppercase tracking-wider">
          Control Disciplinario — Art. 79 LOTTT
        </span>
        <h1 className="text-2xl font-bold text-slate-800 mt-0.5 flex items-center gap-2">
          <AlertTriangle className="text-red-600" size={26} /> Sanciones Administrativas y Amonestaciones
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Sanción Simple: llamado de atención sin descuento. Sanción Severa: aplica descuento de $5.00 USD (editable por Directiva) tras autorización.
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
            <XCircle size={18} className="shrink-0 mt-0.5" />
          )}
          <span>{mensaje.texto}</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 bg-white p-2 rounded-2xl shadow-sm border border-slate-200">
        <button
          type="button"
          onClick={() => setPestana('EMITIR')}
          className={`py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer ${
            pestana === 'EMITIR' ? 'bg-red-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <FileSignature size={18} /> EMITIR SANCIÓN
        </button>
        <button
          type="button"
          onClick={() => setPestana('BANDEJA')}
          className={`py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer ${
            pestana === 'BANDEJA' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <ShieldAlert size={18} /> HISTORIAL Y AUTORIZACIONES ({pendientesCount} Pend.)
        </button>
      </div>
      {pestana === 'EMITIR' ? (
        <form onSubmit={emitirSancionAdministrativa} className="bg-white p-5 md:p-6 rounded-2xl shadow-sm border border-slate-200 space-y-5">
          <div className="flex flex-col sm:flex-row gap-3 items-end border-b border-slate-100 pb-4">
            <div className="flex-1 w-full">
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                Cédula del Trabajador a Sancionar *
              </label>
              <input
                type="text"
                value={cedulaBuscar}
                onChange={(e) => setCedulaBuscar(e.target.value)}
                placeholder="Ingrese número de cédula (Ej: 20123456)..."
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-bold"
              />
            </div>
            <button
              type="button"
              disabled={buscandoCedula}
              onClick={buscarTrabajadorPorCedula}
              className="px-6 py-2.5 rounded-xl text-sm font-bold bg-slate-900 text-white hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
            >
              <Search size={16} /> {buscandoCedula ? 'Buscando...' : 'Cargar Datos'}
            </button>
          </div>

          {sancionadoData && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
              <div className="space-y-1">
                <div className="font-black text-red-700 uppercase">Trabajador Sancionado (Auto)</div>
                <div>Nombre: <strong>{sancionadoData.nombre}</strong></div>
                <div>C.I.: <strong>{sancionadoData.cedula}</strong> • Cargo: <strong>{sancionadoData.cargo}</strong></div>
                <div>Proyecto: <strong>{sancionadoData.proyecto}</strong></div>
              </div>
              <div className="space-y-1">
                <div className="font-black text-slate-700 uppercase">Autoridad que Sanciona (Auto)</div>
                <div>Nombre: <strong>{nombreAutoridad.toUpperCase()}</strong></div>
                <div>Cargo: <strong>{cargoAutoridad}</strong></div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Tipo de Sanción *</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => cambiarTipoSancion('SIMPLE')}
                  className={`py-2.5 rounded-xl text-xs font-black border cursor-pointer ${
                    tipoSancion === 'SIMPLE'
                      ? 'bg-amber-500 text-white border-amber-600'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  SIMPLE ($0)
                </button>
                <button
                  type="button"
                  onClick={() => cambiarTipoSancion('SEVERA')}
                  className={`py-2.5 rounded-xl text-xs font-black border cursor-pointer ${
                    tipoSancion === 'SEVERA'
                      ? 'bg-red-600 text-white border-red-700'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  SEVERA ($5)
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                Causa Art. 79 LOTTT (Letra) *
              </label>
              <select
                required
                value={literalCausa}
                onChange={(e) => setLiteralCausa(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2.5 text-xs font-bold"
              >
                <option value="">-- Seleccione Literal (a - f) --</option>
                {CAUSAS_ART_79_LOTTT.map((c) => (
                  <option key={c.letra} value={c.letra}>
                    {c.texto.slice(0, 75)}...
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                Descuento Aplicable (USD $)
              </label>
              <input
                type="number"
                step="0.5"
                disabled={tipoSancion === 'SIMPLE' || !esDirectivaOAdmin}
                value={tipoSancion === 'SIMPLE' ? 0 : montoUsd}
                onChange={(e) => setMontoUsd(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm font-black disabled:bg-slate-100"
              />
              <p className="text-[10px] text-slate-500 mt-0.5">
                {tipoSancion === 'SIMPLE'
                  ? 'La sanción simple no genera descuento.'
                  : 'Sanción severa: $5.00 por defecto (editable por Directiva).'}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
              Acción Exacta Cometida / Descripción Detallada de los Hechos *
            </label>
            <textarea
              required
              rows={3}
              value={hechosExactos}
              onChange={(e) => setHechosExactos(e.target.value)}
              placeholder="Describa exactamente qué ocurrió, fecha, hora y la acción cometida por el trabajador..."
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black text-slate-800 uppercase">Firmas Digitales Obligatorias</h3>
              <label className="flex items-center gap-2 text-xs font-bold text-red-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={negoFirmar}
                  onChange={(e) => setNegoFirmar(e.target.checked)}
                  className="w-4 h-4 accent-red-600"
                />
                El sancionado se negó a firmar (Exigir 2 Testigos)
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {!negoFirmar && (
                <SignaturePad
                  titulo="1. Firma del Sancionado *"
                  value={firmaSancionado}
                  onChange={setFirmaSancionado}
                />
              )}
              <SignaturePad
                titulo="Firma de Autoridad que Sanciona *"
                value={firmaAutoridad}
                onChange={setFirmaAutoridad}
              />
            </div>

            {negoFirmar && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-red-50/50 p-4 rounded-xl border border-red-200">
                <div className="space-y-2">
                  <div className="text-xs font-black text-red-900 uppercase">Testigo 1 (Obligatorio)</div>
                  <input
                    type="text"
                    required
                    placeholder="Nombre y Apellido Testigo 1"
                    value={testigo1Nombre}
                    onChange={(e) => setTestigo1Nombre(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                  />
                  <input
                    type="text"
                    required
                    placeholder="C.I. Testigo 1"
                    value={testigo1Cedula}
                    onChange={(e) => setTestigo1Cedula(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                  />
                  <SignaturePad titulo="Firma Testigo 1 *" value={firmaTestigo1} onChange={setFirmaTestigo1} />
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-black text-red-900 uppercase">Testigo 2 (Obligatorio)</div>
                  <input
                    type="text"
                    required
                    placeholder="Nombre y Apellido Testigo 2"
                    value={testigo2Nombre}
                    onChange={(e) => setTestigo2Nombre(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                  />
                  <input
                    type="text"
                    required
                    placeholder="C.I. Testigo 2"
                    value={testigo2Cedula}
                    onChange={(e) => setTestigo2Cedula(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                  />
                  <SignaturePad titulo="Firma Testigo 2 *" value={firmaTestigo2} onChange={setFirmaTestigo2} />
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={guardando}
              className="px-7 py-3 rounded-xl text-sm font-black bg-red-600 text-white hover:bg-red-700 shadow-md cursor-pointer disabled:opacity-50"
            >
              {guardando ? 'Procesando Acta...' : 'Registrar Sanción y Generar PDF'}
            </button>
          </div>
        </form>
      ) : (
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 space-y-3">
          {cargandoLista ? (
            <p className="text-center text-slate-500 py-8 text-sm">Cargando amonestaciones...</p>
          ) : listaAmonestaciones.length === 0 ? (
            <p className="text-center text-slate-500 py-8 text-sm">No hay amonestaciones registradas.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {listaAmonestaciones.map((am) => (
                <div key={am.id} className="py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold bg-slate-100 px-2 py-0.5 rounded">
                        {am.codigo_documento}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${
                          am.tipo_sancion === 'SEVERA' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {am.tipo_sancion} (Literal {am.literal_causa})
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${
                          am.estatus === 'AUTORIZADA'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {am.estatus} • {am.tipo_sancion === 'SEVERA' ? `$${Number(am.monto_usd).toFixed(2)} USD` : 'Sin descuento'}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-slate-800">
                      {am.nombre_sancionado} <span className="font-mono text-xs text-slate-500">({am.cedula_sancionado})</span> — {am.proyecto}
                    </div>
                    <div className="text-xs text-slate-600">
                      Emitida por: <strong>{am.autoridad_nombre}</strong> ({am.fecha_emision}) • Hechos: {am.hechos_exactos}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {esDirectivaOAdmin && am.tipo_sancion === 'SEVERA' && (
                      <button
                        type="button"
                        onClick={() => actualizarMontoDirectiva(am)}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100 flex items-center gap-1 cursor-pointer"
                      >
                        <DollarSign size={13} /> Cambiar Monto
                      </button>
                    )}

                    {puedeAutorizar && am.estatus === 'PENDIENTE_OPERACIONES' && (
                      <button
                        type="button"
                        onClick={() => {
                          setAmonestacionAutorizando(am);
                          setMontoUsdModal(am.tipo_sancion === 'SEVERA' ? Number(am.monto_usd || 5) : 0);
                          setFirmaDirectorModal(null);
                        }}
                        className="px-3 py-1.5 rounded-xl text-xs font-black bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        Autorizar y Firmar
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => generarPDFAmonestacion(am)}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                    >
                      <Download size={13} /> PDF
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {amonestacionAutorizando && (
        <div className="fixed inset-0 bg-black/65 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={confirmarAutorizacionOperaciones}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-black text-slate-800 uppercase">
              Autorizar Sanción {amonestacionAutorizando.codigo_documento}
            </h3>
            <p className="text-xs text-slate-600">
              Sancionado: <strong>{amonestacionAutorizando.nombre_sancionado}</strong> ({amonestacionAutorizando.proyecto}) — Tipo: <strong>{amonestacionAutorizando.tipo_sancion}</strong>
            </p>

            {esDirectivaOAdmin && amonestacionAutorizando.tipo_sancion === 'SEVERA' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Monto de Sanción Severa (USD $)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={montoUsdModal}
                  onChange={(e) => setMontoUsdModal(Number(e.target.value))}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm font-black"
                />
              </div>
            )}

            <SignaturePad
              titulo="Firma Digital Director / Operaciones *"
              value={firmaDirectorModal}
              onChange={setFirmaDirectorModal}
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAmonestacionAutorizando(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={guardando}
                className="px-5 py-2 rounded-xl text-xs font-black bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
              >
                Confirmar Autorización
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
