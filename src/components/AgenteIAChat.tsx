import { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import {
  Send,
  X,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  AlertTriangle,
  Sparkles,
  CheckCircle2,
  Navigation,
  BellRing,
  ShieldCheck,
  BrainCircuit,
} from 'lucide-react';

interface MensajeChat {
  id: string;
  emisor: 'usuario' | 'matthi';
  texto: string;
  accion?: {
    tipo:
      | 'ENVIAR_COMUNICACION'
      | 'ENVIAR_NOTIFICACION'
      | 'REGISTRAR_EGRESO_ASISTENCIA'
      | 'ANULAR_GUARDIA_EXTRA'
      | 'GUARDAR_MEMORIA'
      | 'NAVEGAR';
    titulo_boton: string;
    payload: any;
  } | null;
  accionCompletada?: boolean;
}

interface AlertaProactiva {
  nivel: 'critica' | 'advertencia';
  titulo: string;
  detalle: string;
  ruta: string;
}

export default function AgenteIAChat() {
  const { currentUser } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [abierto, setAbierto] = useState(false);
  const [inputTexto, setInputTexto] = useState('');
  const [cargando, setCargando] = useState(false);
  const [escuchandoVoz, setEscuchandoVoz] = useState(false);
  const [vozActiva, setVozActiva] = useState(true);
  const [avatarError, setAvatarError] = useState(false);
  const [alertas, setAlertas] = useState<AlertaProactiva[]>([]);
  const [mensajes, setMensajes] = useState<MensajeChat[]>([]);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const vozSeleccionadaRef = useRef<SpeechSynthesisVoice | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  const rol = String(currentUser?.role || 'lider').toLowerCase();
  const nombreUsuario = currentUser?.nombre_completo || currentUser?.username || 'Compañero';
  const puedeEntrenarMatthi = ['directiva', 'administrador', 'admin'].includes(rol);

  const cargarVozMasculina = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const voces = window.speechSynthesis.getVoices();
    const vocesEs = voces.filter((v) => v.lang.toLowerCase().startsWith('es'));
    vozSeleccionadaRef.current =
      vocesEs.find(
        (v) =>
          /natural|online|neural/i.test(v.name) &&
          /alvaro|álvaro|jorge|pablo|tomas|tomás|sebastian|sebastián|carlos|miguel|diego|raul|raúl|alonso|gerardo|male/i.test(
            v.name
          )
      ) ||
      vocesEs.find((v) =>
        /alvaro|álvaro|jorge|pablo|tomas|tomás|sebastian|sebastián|carlos|miguel|diego|raul|raúl|alonso|gerardo|male|man|hombre/i.test(
          v.name
        )
      ) ||
      vocesEs.find((v) => /natural|online|neural/i.test(v.name)) ||
      vocesEs[0] ||
      null;
  };

  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      cargarVozMasculina();
      window.speechSynthesis.onvoiceschanged = cargarVozMasculina;
    }
  }, []);

  const detenerAudioMatthi = () => {
    try {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current.currentTime = 0;
      }
      window.speechSynthesis?.cancel();
      (window as any).ReactNativeWebView?.postMessage(JSON.stringify({ type: 'STOP_SPEECH' }));
    } catch {}
  };

  const hablarConVozMasculina = async (texto: string) => {
    if (!vozActiva || typeof window === 'undefined') return;
    detenerAudioMatthi();

    const limpio = texto
      .replace(/[*#_`🚨⚠️✅⚖️🔒✨•|🧠]/g, ' ')
      .replace(/\bC\.I\./gi, 'cédula')
      .replace(/\s+/g, ' ')
      .trim();

    if (!limpio) return;

    try {
      const resp = await fetch('/api/voz-matthi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texto: limpio }),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data?.ok && data?.audioBase64) {
          const audio = new Audio(`data:${data.mimeType || 'audio/mp3'};base64,${data.audioBase64}`);
          audioPlayerRef.current = audio;
          await audio.play();
          return;
        }
      }
    } catch {}

    if ((window as any).ReactNativeWebView) {
      (window as any).ReactNativeWebView.postMessage(
        JSON.stringify({ type: 'SPEAK_TEXT', text: limpio })
      );
      return;
    }

    if ('speechSynthesis' in window) {
      try {
        const utterance = new SpeechSynthesisUtterance(limpio);
        utterance.lang = 'es-ES';
        utterance.rate = 1.02;
        utterance.pitch = 0.95;
        if (!vozSeleccionadaRef.current) cargarVozMasculina();
        if (vozSeleccionadaRef.current) utterance.voice = vozSeleccionadaRef.current;
        window.speechSynthesis.speak(utterance);
      } catch {}
    }
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [mensajes, abierto]);

  const ejecutarAuditoriaSilenciosa = async () => {
    if (!currentUser) return;
    try {
      const resp = await fetch('/api/agente-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modo: 'AUDITORIA_SILENCIOSA',
          usuario: currentUser,
          rutaActual: location.pathname,
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data.alertas)) {
          setAlertas(data.alertas);
        }
      }
    } catch {}
  };

  useEffect(() => {
    ejecutarAuditoriaSilenciosa();
    const timer = setInterval(ejecutarAuditoriaSilenciosa, 60000);
    return () => clearInterval(timer);
  }, [currentUser?.id, location.pathname]);

  useEffect(() => {
    if (abierto && mensajes.length === 0) {
      const saludo =
        rol === 'cliente'
          ? `Hola ${nombreUsuario}, soy Matthi, tu asistente virtual de Seguridad VIP 3000. Estoy listo para informarte sobre tu plantilla activa hoy, cobertura y reportes de tu sede. ¿En qué te ayudo?`
          : `Hola ${nombreUsuario}, soy Matthi, tu copiloto operativo de Seguridad VIP 3000. Estoy listo para resolver dudas, enviar comunicaciones, auditar novedades o redactar reportes. ¿Qué necesitas?`;
      setMensajes([{ id: 'bienvenida', emisor: 'matthi', texto: saludo }]);
      hablarConVozMasculina(saludo);
    }
  }, [abierto]);
  const iniciarDictadoVoz = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Tu navegador no soporta dictado por voz. Escribe tu orden o consulta abajo.');
      return;
    }

    if (escuchandoVoz) {
      recognitionRef.current?.stop();
      setEscuchandoVoz(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'es-VE';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setEscuchandoVoz(true);
    recognition.onend = () => setEscuchandoVoz(false);
    recognition.onerror = () => setEscuchandoVoz(false);
    recognition.onresult = (event: any) => {
      const transcripcion = event.results?.item?.(0)?.item?.(0)?.transcript || '';
      if (transcripcion) {
        setInputTexto(transcripcion);
        enviarMensajeAMatthi(transcripcion);
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  const respuestaContingenciaLocal = (texto: string): string => {
    const q = texto.toLowerCase();
    if (q.includes('grupo') || q.includes('rotacion') || q.includes('turno')) {
      return 'En respaldo local: MIXTO rota entre Grupos A, B y C. 24X24 y 48X48 rotan entre Grupos A y B. Para migrar a un oficial entra a Asistencia, Plantilla General, botón OTRO y selecciona CAMBIO DE GRUPO.';
    }
    if (q.includes('bota') || q.includes('cuota')) {
      return 'Las botas nuevas cuestan $30 descontados en 4 cuotas quincenales de $7.50 a tasa empresa. Si el oficial egresa y devuelve las botas en buen estado, se exonera el saldo pendiente.';
    }
    if (q.includes('hombre vivo') || q.includes('sirena') || q.includes('alarma')) {
      return 'El Control Hombre Vivo funciona de 8:00 p. m. a 6:00 a. m. Si el supervisor no confirma en 5 minutos, suena la alarma estridente en CECOM hasta que el operador confirme comunicación directa.';
    }
    return 'Estoy en respaldo local por señal débil. Puedo guiarte sobre turnos, botas, faltas Art. 79 LOTTT, Hombre Vivo o uso de cada módulo.';
  };

  const enviarMensajeAMatthi = async (textoDirecto?: string) => {
    const textoEnviar = (textoDirecto ?? inputTexto).trim();
    if (!textoEnviar || cargando) return;

    const nuevoMsgUsuario: MensajeChat = {
      id: `u-${Date.now()}`,
      emisor: 'usuario',
      texto: textoEnviar,
    };

    const historialParaEnviar = mensajes.slice(-6).map((m) => ({
      emisor: m.emisor,
      texto: m.texto,
    }));

    setMensajes((prev) => [...prev, nuevoMsgUsuario]);
    setInputTexto('');
    setCargando(true);

    try {
      const resp = await fetch('/api/agente-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modo: 'CHAT',
          mensaje: textoEnviar,
          usuario: currentUser,
          rutaActual: location.pathname,
          historialChat: historialParaEnviar,
        }),
      });

      if (!resp.ok) throw new Error('Error de red');
      const data = await resp.json();

      if (Array.isArray(data.alertas)) setAlertas(data.alertas);

      const textoRespuesta = data.respuesta || respuestaContingenciaLocal(textoEnviar);
      setMensajes((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          emisor: 'matthi',
          texto: textoRespuesta,
          accion: data.accion_sugerida || null,
        },
      ]);
      hablarConVozMasculina(textoRespuesta);
    } catch {
      const fallback = respuestaContingenciaLocal(textoEnviar);
      setMensajes((prev) => [
        ...prev,
        { id: `m-${Date.now()}`, emisor: 'matthi', texto: fallback },
      ]);
      hablarConVozMasculina(fallback);
    } finally {
      setCargando(false);
    }
  };

  const ejecutarAccionSugerida = async (msgId: string, accion: NonNullable<MensajeChat['accion']>) => {
    try {
      const hoyLocal = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });
      const payload = accion.payload || {};

      if (accion.tipo === 'NAVEGAR' && payload.ruta) {
        navigate(payload.ruta);
        setAbierto(false);
        return;
      }

      if (accion.tipo === 'GUARDAR_MEMORIA' && puedeEntrenarMatthi) {
        await supabase.from('memoria_agente_ia').insert([
          {
            categoria: payload.titulo || 'REGLA_OPERATIVA',
            proyecto: payload.proyecto || 'GLOBAL',
            contenido: payload.mensaje || '',
            creado_por: nombreUsuario,
            activo: true,
          },
        ]);

        setMensajes((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, accionCompletada: true } : m))
        );
        const confirmacion = `Aprendido ${nombreUsuario}. Guardé esa regla en mi memoria permanente y la aplicaré de ahora en adelante.`;
        setMensajes((prev) => [
          ...prev,
          { id: `ok-${Date.now()}`, emisor: 'matthi', texto: `🧠 ${confirmacion}` },
        ]);
        hablarConVozMasculina(confirmacion);
        return;
      }

      if (
        accion.tipo === 'ENVIAR_COMUNICACION' ||
        accion.tipo === 'ENVIAR_NOTIFICACION' ||
        accion.tipo === 'REGISTRAR_EGRESO_ASISTENCIA' ||
        accion.tipo === 'ANULAR_GUARDIA_EXTRA'
      ) {
        await supabase.from('notifications').insert([
          {
            title: payload.titulo || 'Comunicado Operativo — Matthi IA',
            message: `${payload.mensaje || ''} (Emitido por ${nombreUsuario} vía Matthi IA)`,
            body: `${payload.mensaje || ''} (Emitido por ${nombreUsuario} vía Matthi IA)`,
            type: 'comunicado_matthi_ia',
            target_roles: payload.roles_destino || ['analista', 'operaciones'],
            target_project: payload.proyecto || null,
            project_name: payload.proyecto || null,
            is_read: false,
          },
        ]);

        if (accion.tipo === 'ANULAR_GUARDIA_EXTRA' && payload.cedula_oficial) {
          await supabase
            .from('asistencias_diarias_oficiales')
            .update({
              estatus: 'DESCANSO',
              observacion: `Redoble/Pago de guardia dejado sin efecto por ${nombreUsuario} vía Matthi IA`,
              updated_at: new Date().toISOString(),
            })
            .eq('fecha', hoyLocal)
            .ilike('cedula', `%${String(payload.cedula_oficial).replace(/\D/g, '')}%`);
        }

        await supabase.from('historial_agente_ia').insert([
          {
            usuario_id: currentUser?.id || null,
            nombre_usuario: nombreUsuario,
            rol_usuario: rol,
            proyecto: payload.proyecto || 'GLOBAL',
            pantalla_actual: location.pathname,
            tipo_interaccion: 'ACCION_EJECUTADA',
            mensaje_usuario: `Confirmó acción: ${accion.titulo_boton}`,
            respuesta_agente: payload.mensaje || 'Acción ejecutada correctamente.',
            accion_ejecutada: accion.tipo,
          },
        ]);
      }

      setMensajes((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, accionCompletada: true } : m))
      );
      const confirmacion = `Listo ${nombreUsuario}, la comunicación y el registro se ejecutaron de inmediato.`;
      setMensajes((prev) => [
        ...prev,
        { id: `ok-${Date.now()}`, emisor: 'matthi', texto: `✅ ${confirmacion}` },
      ]);
      hablarConVozMasculina(confirmacion);
    } catch (err: any) {
      alert('No se pudo ejecutar la acción: ' + (err?.message || 'Error de conexión.'));
    }
  };
  if (!currentUser) return null;

  const obtenerSugerenciasPorRol = (rolActual: string): string[] => {
    switch (rolActual) {
      case 'directiva':
      case 'administrador':
      case 'admin':
        return [
          'Genera el Parte Gerencial de hoy',
          'Audita fallas y faltas Art. 79 LOTTT',
          '¿Qué reglas tienes en tu memoria?',
        ];
      case 'operaciones':
        return [
          'Audita cobertura de proyectos hoy',
          'Dejar sin efecto un redoble',
          '¿Qué novedades críticas hay hoy?',
        ];
      case 'analista':
      case 'rrhh':
        return [
          'Audita cierres pendientes de ayer',
          'Revisa faltas Art. 79 LOTTT (3+ faltas)',
          '¿Cómo proceso un egreso o dotación?',
        ];
      case 'lider':
        return [
          'Reportar plantilla al cliente',
          'Notificar renuncia a Analistas',
          'Audita mi proyecto ahora',
        ];
      case 'supervisor':
        return [
          '¿Cómo reporto una novedad?',
          'Verificar estado Hombre Vivo',
          'Audita cobertura en mi zona',
        ];
      case 'cecom':
        return [
          'Verifica alertas Hombre Vivo activas',
          '¿Cómo redacto un parte técnico?',
          'Notificar novedad urgente a Operaciones',
        ];
      case 'reclutamiento':
        return [
          '¿Cómo cargo un nuevo ingreso?',
          'Consultar vacantes por proyecto',
          '¿Cómo funciona esta pantalla?',
        ];
      case 'cliente':
        return [
          '¿Cuál es mi plantilla activa hoy?',
          '¿Cuántos oficiales tengo en guardia?',
          '¿Cómo veo los reportes de mi sede?',
        ];
      default:
        return [
          '¿Cómo funciona esta pantalla?',
          '¿Cuáles son mis funciones aquí?',
        ];
    }
  };

  const sugerenciasRapidas = obtenerSugerenciasPorRol(rol);

  return (
    <>
      {!abierto && (
        <button
          type="button"
          onClick={() => setAbierto(true)}
          className="fixed bottom-4 right-4 z-40 flex flex-col items-center group cursor-pointer focus:outline-none"
        >
          <div className="relative w-16 h-16 md:w-20 md:h-20 rounded-full overflow-hidden bg-slate-900 border-[3px] border-amber-400 shadow-2xl transition-transform duration-200 group-hover:scale-105 group-active:scale-95">
            {!avatarError ? (
              <img
                src="/matthi-avatar.png"
                alt="Matthi IA"
                onError={() => setAvatarError(true)}
                className="w-full h-full object-cover object-top"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-blue-950">
                <ShieldCheck size={32} className="text-amber-300" />
              </div>
            )}
          </div>

          {alertas.length > 0 && (
            <span className="absolute -top-1 -right-1 px-1.5 py-0.5 min-w-[22px] rounded-full bg-red-600 text-white text-[10px] font-black border-2 border-white shadow-md animate-bounce">
              {alertas.length}
            </span>
          )}

          <div className="-mt-2.5 px-3 py-1 rounded-full bg-slate-900/95 group-hover:bg-slate-800 text-amber-300 border border-amber-400/80 shadow-lg text-[11px] font-black tracking-wide flex items-center gap-1 whitespace-nowrap">
            Pregúntale a Matthi <Sparkles size={11} />
          </div>
        </button>
      )}

      {abierto && (
        <div className="fixed bottom-4 right-4 z-50 w-[94vw] max-w-md h-[82vh] max-h-[640px] bg-white rounded-2xl shadow-2xl border border-slate-300 flex flex-col overflow-hidden">
          <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white p-3.5 flex items-center justify-between border-b border-amber-400/40">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-amber-400 bg-blue-900 flex items-center justify-center shrink-0">
                {!avatarError ? (
                  <img
                    src="/matthi-avatar.png"
                    alt="Matthi"
                    onError={() => setAvatarError(true)}
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <ShieldCheck size={20} className="text-amber-300" />
                )}
              </div>
              <div>
                <h3 className="text-sm font-black text-amber-300 flex items-center gap-1.5">
                  Matthi • Copiloto VIP 3000
                </h3>
                <p className="text-[11px] text-slate-300">
                  Órdenes Directas, Auditoría y Soporte
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (vozActiva) detenerAudioMatthi();
                  setVozActiva(!vozActiva);
                }}
                title={vozActiva ? 'Silenciar voz de Matthi' : 'Activar voz masculina de Matthi'}
                className={`p-2 rounded-lg text-xs cursor-pointer ${
                  vozActiva ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {vozActiva ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </button>
              <button
                type="button"
                onClick={() => {
                  detenerAudioMatthi();
                  setAbierto(false);
                }}
                className="p-2 rounded-lg bg-slate-800 hover:bg-red-600 text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {alertas.length > 0 && (
            <div className="bg-amber-50 border-b border-amber-200 p-2.5 max-h-28 overflow-y-auto space-y-1.5">
              <div className="text-[10px] font-black text-amber-900 uppercase flex items-center gap-1">
                <AlertTriangle size={12} className="text-red-600" /> Auditoría Proactiva ({alertas.length} hallazgo(s)):
              </div>
              {alertas.map((al, i) => (
                <div
                  key={i}
                  onClick={() => {
                    navigate(al.ruta);
                    setAbierto(false);
                  }}
                  className="text-[11px] bg-white border border-amber-300 rounded-lg p-2 cursor-pointer hover:bg-amber-100/70"
                >
                  <div className="font-bold text-slate-900">{al.titulo}</div>
                  <div className="text-slate-600 text-[10px]">{al.detalle}</div>
                </div>
              ))}
            </div>
          )}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50">
            {mensajes.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.emisor === 'usuario' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-sm whitespace-pre-line ${
                    m.emisor === 'usuario'
                      ? 'bg-blue-600 text-white rounded-br-none'
                      : 'bg-white text-slate-800 border border-slate-200 rounded-bl-none'
                  }`}
                >
                  {m.texto}
                </div>

                {m.accion && (
                  <div className="mt-1.5">
                    {m.accionCompletada ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-lg border border-emerald-200">
                        <CheckCircle2 size={13} /> Acción Ejecutada
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => ejecutarAccionSugerida(m.id, m.accion!)}
                        className="inline-flex items-center gap-1.5 text-xs font-black bg-amber-500 hover:bg-amber-600 text-slate-950 px-3.5 py-1.5 rounded-xl shadow cursor-pointer"
                      >
                        {m.accion.tipo === 'NAVEGAR' ? (
                          <Navigation size={13} />
                        ) : m.accion.tipo === 'GUARDAR_MEMORIA' ? (
                          <BrainCircuit size={13} />
                        ) : (
                          <BellRing size={13} />
                        )}
                        {m.accion.titulo_boton}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
            {cargando && (
              <div className="text-xs text-slate-500 italic flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" /> Matthi está procesando...
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="px-3 py-2 bg-white border-t border-slate-100 flex gap-1.5 overflow-x-auto">
            {sugerenciasRapidas.map((sug) => (
              <button
                key={sug}
                type="button"
                onClick={() => enviarMensajeAMatthi(sug)}
                className="shrink-0 text-[11px] font-semibold bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 px-2.5 py-1 rounded-full border border-slate-200 cursor-pointer"
              >
                {sug}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              enviarMensajeAMatthi();
            }}
            className="p-2.5 bg-white border-t border-slate-200 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={iniciarDictadoVoz}
              title="Hablar con Matthi por micrófono"
              className={`p-2.5 rounded-xl cursor-pointer transition-all ${
                escuchandoVoz
                  ? 'bg-red-600 text-white animate-pulse'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              {escuchandoVoz ? <MicOff size={18} /> : <Mic size={18} />}
            </button>

            <input
              type="text"
              value={inputTexto}
              onChange={(e) => setInputTexto(e.target.value)}
              placeholder={
                escuchandoVoz
                  ? 'Escuchando tu orden...'
                  : puedeEntrenarMatthi
                  ? 'Pregúntale o enséñale a Matthi...'
                  : 'Pregúntale a Matthi...'
              }
              className="flex-1 text-xs border border-slate-300 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />

            <button
              type="submit"
              disabled={!inputTexto.trim() || cargando}
              className="p-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40 cursor-pointer"
            >
              <Send size={18} />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
