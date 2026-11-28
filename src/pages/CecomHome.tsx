import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useReports } from '../context/ReportContext';
import { supabase } from '../lib/supabase';
import { FilePlus, List, Radio, ShieldAlert, CheckCircle2, PhoneCall, Clock, FileText, Volume2 } from 'lucide-react';

interface AlertaHombreVivo {
  id: string;
  supervisor_id: string;
  nombre_supervisor: string;
  proyecto: string;
  estado: string;
  created_at: string;
}

export default function CecomHome() {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { reports } = useReports();

  const [alertasActivas, setAlertasActivas] = useState<AlertaHombreVivo[]>([]);
  const [confirmandoId, setConfirmandoId] = useState<string | null>(null);
  const [audioHabilitado, setAudioHabilitado] = useState<boolean>(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const sirenaActivaRef = useRef<{
    osc1: OscillatorNode;
    osc2: OscillatorNode;
    gain: GainNode;
    modulador: any;
  } | null>(null);

  const stats = {
    total: reports.length,
    pendientes: reports.filter(r => r.status === 'pendiente' || r.status === 'en_proceso').length,
    aprobados: reports.filter(r => r.status === 'aprobado').length,
  };

  const obtenerAudioContext = async () => {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === 'suspended') {
      await audioCtxRef.current.resume();
    }
    setAudioHabilitado(true);
    return audioCtxRef.current;
  };

  const iniciarSirenaEstridenteContinua = async () => {
    try {
      const ctx = await obtenerAudioContext();
      if (!ctx || sirenaActivaRef.current) return;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc1.type = 'sawtooth';
      osc2.type = 'square';

      osc1.frequency.setValueAtTime(1200, ctx.currentTime);
      osc2.frequency.setValueAtTime(1215, ctx.currentTime);

      gain.gain.setValueAtTime(0.95, ctx.currentTime);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);

      osc1.start();
      osc2.start();

      let agudo = true;
      const modulador = setInterval(() => {
        if (!audioCtxRef.current || audioCtxRef.current.state !== 'running') return;
        const t = audioCtxRef.current.currentTime;
        const fBase = agudo ? 1680 : 1050;
        osc1.frequency.linearRampToValueAtTime(fBase, t + 0.32);
        osc2.frequency.linearRampToValueAtTime(fBase + 18, t + 0.32);
        agudo = !agudo;
        if ('vibrate' in navigator) {
          navigator.vibrate([500, 100, 500]);
        }
      }, 360);

      sirenaActivaRef.current = { osc1, osc2, gain, modulador };
    } catch (e) {
      console.warn('Esperando interacción para desbloquear audio:', e);
    }
  };

  const detenerSirenaEstridente = () => {
    if (!sirenaActivaRef.current) return;
    try {
      clearInterval(sirenaActivaRef.current.modulador);
      sirenaActivaRef.current.osc1.stop();
      sirenaActivaRef.current.osc2.stop();
      sirenaActivaRef.current.osc1.disconnect();
      sirenaActivaRef.current.osc2.disconnect();
      sirenaActivaRef.current.gain.disconnect();
    } catch {}
    sirenaActivaRef.current = null;
    if ('vibrate' in navigator) {
      navigator.vibrate(0);
    }
  };

  const probarPulsoCortoSirena = async () => {
    await iniciarSirenaEstridenteContinua();
    if (alertasActivas.length === 0) {
      setTimeout(() => {
        if (alertasActivas.length === 0) {
          detenerSirenaEstridente();
        }
      }, 1500);
    }
  };

  const cargarAlertasActivas = async () => {
    try {
      const { data, error } = await supabase
        .from('alertas_hombre_vivo')
        .select('*')
        .eq('estado', 'ACTIVA')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setAlertasActivas(data || []);
    } catch (err) {
      console.error('Error cargando alertas Hombre Vivo:', err);
    }
  };

  useEffect(() => {
    cargarAlertasActivas();

    const canal = supabase
      .channel('cecom-hombre-vivo-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'alertas_hombre_vivo' },
        () => {
          cargarAlertasActivas();
        }
      )
      .subscribe();

    const polling = setInterval(() => {
      cargarAlertasActivas();
    }, 4000);

    return () => {
      clearInterval(polling);
      supabase.removeChannel(canal);
      detenerSirenaEstridente();
    };
  }, []);

  useEffect(() => {
    if (alertasActivas.length > 0) {
      iniciarSirenaEstridenteContinua();
    } else {
      detenerSirenaEstridente();
    }
  }, [alertasActivas.length]);
  const confirmarComunicacionOficial = async (alertaId: string) => {
    setConfirmandoId(alertaId);
    try {
      const { error } = await supabase
        .from('alertas_hombre_vivo')
        .update({
          estado: 'CONFIRMADA',
          atendido_por: currentUser?.nombre_completo || 'Operador CECOM',
          atendido_at: new Date().toISOString(),
        })
        .eq('id', alertaId);

      if (error) throw error;

      const restantes = alertasActivas.filter((a) => a.id !== alertaId);
      setAlertasActivas(restantes);
      if (restantes.length === 0) {
        detenerSirenaEstridente();
      }
    } catch (err: any) {
      alert('Error al confirmar comunicación: ' + (err?.message || 'Intente nuevamente.'));
    } finally {
      setConfirmandoId(null);
    }
  };

  return (
    <div
      onClick={() => {
        if (!audioHabilitado) {
          obtenerAudioContext().then(() => {
            if (alertasActivas.length > 0) iniciarSirenaEstridenteContinua();
          });
        }
      }}
      className="space-y-6 p-4 md:p-6"
    >
      <div className="bg-gradient-to-r from-cyan-700 to-slate-900 rounded-xl p-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold tracking-widest text-cyan-300 uppercase">Centro de Control y Monitoreo</span>
          <h1 className="text-2xl font-bold mt-1">Panel CECOM</h1>
          <p className="text-cyan-100 text-sm mt-1">Operador en guardia: {currentUser?.nombre_completo}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              probarPulsoCortoSirena();
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold border cursor-pointer transition-all ${
              audioHabilitado
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                : 'bg-amber-400 text-slate-950 border-amber-200 animate-pulse'
            }`}
          >
            <Volume2 size={15} />
            {audioHabilitado ? 'Sirena Armada (Probar)' : '⚠️ CLIC AQUÍ PARA ARMAR SIRENA'}
          </button>

          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/20 text-xs font-bold">
            <Radio size={15} className="text-emerald-400 animate-pulse" /> Monitoreo Hombre Vivo Activo
          </div>
        </div>
      </div>

      {alertasActivas.length > 0 && (
        <div className="bg-red-600 text-white rounded-2xl p-5 md:p-6 shadow-2xl border-4 border-yellow-300 space-y-4">
          <div className="flex items-center gap-3">
            <ShieldAlert size={36} className="text-yellow-300 shrink-0 animate-bounce" />
            <div>
              <h2 className="text-lg md:text-2xl font-black uppercase tracking-wide">
                🚨 ¡EMERGENCIA HOMBRE VIVO SIN RESPUESTA ({alertasActivas.length})!
              </h2>
              <p className="text-xs md:text-sm text-yellow-100 font-semibold">
                LA SIRENA ESTRIDENTE NO SE APAGARÁ HASTA QUE CECOM CONFIRME COMUNICACIÓN DIRECTA CON EL SUPERVISOR.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {alertasActivas.map((alerta) => (
              <div
                key={alerta.id}
                className="bg-red-950/85 border-2 border-yellow-300/70 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="font-black text-lg text-yellow-300">{alerta.nombre_supervisor}</div>
                  <div className="text-xs text-white">
                    Proyecto / Área: <strong>{alerta.proyecto}</strong>
                  </div>
                  <div className="text-xs text-red-200">
                    Hora de disparo: {new Date(alerta.created_at).toLocaleString('es-VE')}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => confirmarComunicacionOficial(alerta.id)}
                  disabled={confirmandoId === alerta.id}
                  className="px-6 py-4 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs md:text-sm rounded-xl shadow-xl flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer"
                >
                  <PhoneCall size={20} />
                  {confirmandoId === alerta.id
                    ? 'SILENCIANDO SIRENA...'
                    : 'CONFIRMAR COMUNICACIÓN CON SUPERVISOR (APAGAR ALARMA)'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="bg-blue-50 w-10 h-10 rounded-lg flex items-center justify-center mb-2">
            <FileText size={20} className="text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-slate-800">{stats.total}</p>
          <p className="text-xs text-slate-500">Total Reportes</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="bg-yellow-50 w-10 h-10 rounded-lg flex items-center justify-center mb-2">
            <Clock size={20} className="text-yellow-600" />
          </div>
          <p className="text-2xl font-bold text-slate-800">{stats.pendientes}</p>
          <p className="text-xs text-slate-500">En Revisión</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="bg-green-50 w-10 h-10 rounded-lg flex items-center justify-center mb-2">
            <CheckCircle2 size={20} className="text-green-600" />
          </div>
          <p className="text-2xl font-bold text-slate-800">{stats.aprobados}</p>
          <p className="text-xs text-slate-500">Verificados</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          onClick={() => navigate('/crear-reporte')}
          className="bg-white border-2 border-slate-200 rounded-xl p-6 hover:border-cyan-600 hover:bg-cyan-50 transition-all group text-left cursor-pointer"
        >
          <div className="w-14 h-14 bg-cyan-100 rounded-xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
            <FilePlus size={28} className="text-cyan-700" />
          </div>
          <h3 className="text-lg font-semibold text-slate-800 mb-1">1. Crear Reporte</h3>
          <p className="text-sm text-slate-500">Registrar novedad desde el Centro de Control</p>
        </button>

        <button
          onClick={() => navigate('/lista-reportes')}
          className="bg-white border-2 border-slate-200 rounded-xl p-6 hover:border-blue-600 hover:bg-blue-50 transition-all group text-left cursor-pointer"
        >
          <div className="w-14 h-14 bg-blue-100 rounded-xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
            <List size={28} className="text-blue-600" />
          </div>
          <h3 className="text-lg font-semibold text-slate-800 mb-1">2. Lista de Reportes</h3>
          <p className="text-sm text-slate-500">Consultar novedades y generar PDFs</p>
        </button>
      </div>
    </div>
  );
}
