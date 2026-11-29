import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useReports } from '../context/ReportContext';
import { useAuth } from '../context/AuthContext';
import { PROYECTOS, PROYECTOS_EXCLUIDOS, TITULOS_NOVEDAD } from '../data/constants';
import { notificationService } from '../services/notificationService';
import {
  ArrowLeft,
  CheckCircle,
  Clock,
  MapPin,
  Camera,
  Upload,
  AlertCircle,
  FileText,
  Mic,
  MicOff,
  Sparkles,
  Wand2,
} from 'lucide-react';

const DEFAULT_LOCATION = {
  lat: 10.4806,
  lng: -66.9036,
  address: 'Caracas, Venezuela (Ubicación por defecto)'
};

export default function NewReport() {
  const { addReport } = useReports();
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const [submitted, setSubmitted] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [loading, setLoading] = useState(false);
  const [gpsUsedDefault, setGpsUsedDefault] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const rolUsuario = currentUser?.role?.toLowerCase() || '';
  const proyectosUsuario = Array.isArray(currentUser?.proyectos)
    ? currentUser.proyectos.filter(
        (p) => p && p !== '*' && !PROYECTOS_EXCLUIDOS.includes(p.trim().toUpperCase())
      )
    : [];
  const esAsignadoFijo =
    (rolUsuario === 'lider' || rolUsuario === 'supervisor') && proyectosUsuario.length === 1;
  const proyectoFijo = esAsignadoFijo ? proyectosUsuario[0] : (currentUser as any)?.proyecto_id || '';

  useEffect(() => {
    const interval = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  const [form, setForm] = useState({
    proyecto: esAsignadoFijo ? proyectoFijo : '',
    tituloNovedad: '',
    tituloManual: '',
    desarrollo: '',
  });

  useEffect(() => {
    if (esAsignadoFijo && proyectoFijo) {
      setForm((prev) => ({ ...prev, proyecto: proyectoFijo }));
    }
  }, [esAsignadoFijo, proyectoFijo]);

  const [evidencias, setEvidencias] = useState<string[]>([]);
  const [gpsLocation, setGpsLocation] = useState<{ lat: number; lng: number; address?: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [relatoInformal, setRelatoInformal] = useState('');
  const [redactandoConMatthi, setRedactandoConMatthi] = useState(false);
  const [escuchandoReporteVoz, setEscuchandoReporteVoz] = useState(false);
  const [datosFaltantesMatthi, setDatosFaltantesMatthi] = useState<string[]>([]);
  const recognitionReporteRef = useRef<any>(null);

  useEffect(() => {
    const recibirFotosNativas = (event: MessageEvent) => {
      try {
        const datos = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (datos?.type === 'NATIVE_PHOTOS' && Array.isArray(datos.photos)) {
          setEvidencias(prev => [...prev, ...datos.photos]);
          setErrors(prev => ({ ...prev, evidencias: '' }));
        }
      } catch {}
    };

    window.addEventListener('message', recibirFotosNativas);
    document.addEventListener('message', recibirFotosNativas as any);
    return () => {
      window.removeEventListener('message', recibirFotosNativas);
      document.removeEventListener('message', recibirFotosNativas as any);
    };
  }, []);

  const iniciarDictadoReporteVoz = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Tu navegador no soporta dictado por voz. Escribe o pega el borrador en el cuadro de texto.');
      return;
    }

    if (escuchandoReporteVoz) {
      recognitionReporteRef.current?.stop();
      setEscuchandoReporteVoz(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'es-VE';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setEscuchandoReporteVoz(true);
    recognition.onend = () => setEscuchandoReporteVoz(false);
    recognition.onerror = () => setEscuchandoReporteVoz(false);
    recognition.onresult = (event: any) => {
      const transcripcion = event.results?.[0]?.[0]?.transcript || '';
      if (transcripcion) {
        const nuevoRelato = relatoInformal
          ? `${relatoInformal} ${transcripcion}`
          : transcripcion;
        setRelatoInformal(nuevoRelato);
        redactarNovedadConMatthi(nuevoRelato);
      }
    };

    recognitionReporteRef.current = recognition;
    recognition.start();
  };

  const redactarNovedadConMatthi = async (textoOverride?: string) => {
    const textoBase = (textoOverride ?? (relatoInformal.trim() || form.desarrollo)).trim();
    if (!textoBase || redactandoConMatthi) return;

    setRedactandoConMatthi(true);
    setDatosFaltantesMatthi([]);

    try {
      const instruccionCompleta = `Corrige todos los errores ortográficos, de acentuación, puntuación y gramática. Convierte este borrador o transcripción de voz en una minuta técnica de seguridad corporativa en tercera persona, clara, cronológica y formal, sin perder ningún dato, hora, placa, cédula o nombre:\n\n"${textoBase}"`;

      const resp = await fetch('/api/agente-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modo: 'REDACTAR_REPORTE',
          mensaje: instruccionCompleta,
          usuario: currentUser,
          rutaActual: '/crear-reporte',
          datosFormulario: {
            proyecto: form.proyecto,
            tipoNovedad: form.tituloNovedad,
          },
        }),
      });

      const data = await resp.json();
      if (data?.reporte_estructurado) {
        const { titulo_sugerido, desarrollo_formal, datos_faltantes } = data.reporte_estructurado;
        setForm((prev) => ({
          ...prev,
          tituloNovedad: prev.tituloNovedad || 'OTRA:',
          tituloManual:
            !prev.tituloNovedad || prev.tituloNovedad === 'OTRA:'
              ? titulo_sugerido || prev.tituloManual
              : prev.tituloManual,
          desarrollo: desarrollo_formal || prev.desarrollo,
        }));
        setErrors((prev) => ({ ...prev, desarrollo: '', tituloManual: '', tituloNovedad: '' }));
        if (Array.isArray(datos_faltantes) && datos_faltantes.length > 0) {
          setDatosFaltantesMatthi(datos_faltantes);
        }
      } else if (data?.respuesta) {
        setForm((prev) => ({ ...prev, desarrollo: data.respuesta }));
        setErrors((prev) => ({ ...prev, desarrollo: '' }));
      }
    } catch {
      alert('No se pudo conectar con Matthi en este momento. Verifica tu señal e intenta de nuevo.');
    } finally {
      setRedactandoConMatthi(false);
    }
  };
  const esOtroTitulo = form.tituloNovedad === 'OTRA:' || form.tituloNovedad.toUpperCase() === 'OTRO';

  const validate = () => {
    const newErrors: Record<string, string> = {};
    if (!form.proyecto) newErrors.proyecto = 'Seleccione un proyecto';
    if (!form.tituloNovedad) newErrors.tituloNovedad = 'Seleccione un tipo de novedad';
    if (esOtroTitulo && !form.tituloManual.trim()) {
      newErrors.tituloManual = 'Escriba el título manual de la novedad';
    }
    if (!form.desarrollo.trim()) newErrors.desarrollo = 'El desarrollo es requerido';
    if (evidencias.length < 2) newErrors.evidencias = 'Debe cargar mínimo 2 fotos de evidencia';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    Array.from(files).forEach(file => {
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          setEvidencias(prev => [...prev, event.target!.result as string]);
          setErrors(prev => ({ ...prev, evidencias: '' }));
        }
      };
      reader.readAsDataURL(file);
    });

    e.target.value = '';
  };

  const removeEvidence = (index: number) => {
    setEvidencias(prev => prev.filter((_, i) => i !== index));
  };

  const getGPSLocation = (): Promise<{ location: { lat: number; lng: number; address?: string }; usedDefault: boolean }> => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve({ 
          location: { ...DEFAULT_LOCATION, address: 'Ubicación por defecto (Navegador no soporta GPS)' }, 
          usedDefault: true 
        });
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { latitude, longitude } = position.coords;
          resolve({
            location: {
              lat: latitude,
              lng: longitude,
              address: `Lat: ${latitude.toFixed(6)}, Lng: ${longitude.toFixed(6)}`
            },
            usedDefault: false
          });
        },
        () => {
          resolve({ 
            location: { ...DEFAULT_LOCATION, address: 'Ubicación estimada (Permiso de navegador denegado)' }, 
            usedDefault: true 
          });
        },
        { enableHighAccuracy: true, timeout: 5000, maximumAge: 60000 }
      );
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate() || !currentUser) return;

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(currentUser.id)) {
      setErrors({ general: 'Error: Usuario no válido. Cierra sesión e inicia sesión nuevamente.' });
      return;
    }

    const tituloFinal = esOtroTitulo ? form.tituloManual.trim().toUpperCase() : form.tituloNovedad;

    try {
      setLoading(true);
      const { location, usedDefault } = await getGPSLocation();
      setGpsLocation(location);
      setGpsUsedDefault(usedDefault);

      const reportData = {
        fechaHora: new Date().toISOString(),
        proyecto: form.proyecto,
        tituloNovedad: tituloFinal,
        desarrollo: form.desarrollo,
        evidencias: evidencias,
        ubicacionGPS: location,
        quienReporta: currentUser.nombre_completo,
        createdBy: currentUser.id,
        status: 'pendiente' as const,
      };

      await addReport(reportData);

      try {
        await notificationService.notifyNewReportCreated(form.proyecto, tituloFinal);
      } catch (notificationError) {
        console.error('Error enviando notificación:', notificationError);
      }

      setSubmitted(true);
      setLoading(false);
    } catch (error) {
      setErrors({ general: `Error al crear el reporte: ${error instanceof Error ? error.message : 'Error desconocido'}` });
      setLoading(false);
    }
  };

  const handleChange = (field: string, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  if (submitted) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] p-4">
        <div className="text-center space-y-4 max-w-md">
          <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto">
            <CheckCircle size={32} className="text-green-600" />
          </div>
          <h2 className="text-2xl font-bold text-slate-800">¡Reporte Enviado!</h2>
          <p className="text-slate-500">El reporte ha sido registrado exitosamente.</p>
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-700 space-y-2">
            <p>✓ Reporte almacenado en la nube</p>
            <p>✓ Ubicación GPS registrada {gpsUsedDefault && '(ubicación por defecto)'}</p>
            <p>✓ Evidencias adjuntas ({evidencias.length} fotos)</p>
          </div>
          <div className="flex gap-3 justify-center pt-2">
            <button
              onClick={() => {
                setSubmitted(false);
                setForm({
                  proyecto: esAsignadoFijo ? proyectoFijo : '',
                  tituloNovedad: '',
                  tituloManual: '',
                  desarrollo: '',
                });
                setRelatoInformal('');
                setDatosFaltantesMatthi([]);
                setEvidencias([]);
                setGpsLocation(null);
                setGpsUsedDefault(false);
              }}
              className="px-5 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium"
            >
              Crear Otro Reporte
            </button>
            <button
              onClick={() => navigate('/')}
              className="px-5 py-2.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 transition-colors font-medium"
            >
              Ir al Inicio
            </button>
          </div>
        </div>
      </div>
    );
  }

  const opcionesProyecto = (proyectosUsuario.length > 0 ? proyectosUsuario : PROYECTOS).filter(
    (p) => !PROYECTOS_EXCLUIDOS.includes(p.trim().toUpperCase())
  );
  return (
    <div className="max-w-3xl mx-auto space-y-6 p-4 md:p-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <ArrowLeft size={20} className="text-slate-600" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-slate-800">Nuevo Reporte</h1>
            <p className="text-slate-500">Registro de novedad en tiempo real</p>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-2 bg-slate-100 px-3 py-2 rounded-lg">
          <Clock size={16} className="text-blue-600" />
          <span className="text-sm font-mono text-slate-700">
            {currentTime.toLocaleTimeString('es-ES')}
          </span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <div className="p-4 md:p-6 space-y-5">
          <div className="bg-slate-50 rounded-lg p-4 flex items-center gap-3">
            <Clock size={20} className="text-blue-600" />
            <div>
              <p className="text-xs text-slate-500">Fecha y Hora del Reporte</p>
              <p className="text-sm font-medium text-slate-700">
                {currentTime.toLocaleString('es-ES', {
                  day: '2-digit',
                  month: 'long',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit'
                })}
              </p>
            </div>
          </div>

          <div>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700 mb-1.5">
              <MapPin size={16} /> Proyecto *
            </label>
            {esAsignadoFijo ? (
              <div className="w-full px-4 py-2.5 border border-blue-200 bg-blue-50 text-blue-900 rounded-lg font-semibold text-sm">
                {proyectoFijo || 'Sin proyecto asignado (Contacte a Operaciones)'}
              </div>
            ) : (
              <select
                value={form.proyecto}
                onChange={e => handleChange('proyecto', e.target.value)}
                className={`w-full px-4 py-2.5 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white ${
                  errors.proyecto ? 'border-red-300 bg-red-50' : 'border-slate-200'
                }`}
              >
                <option value="">Seleccione un proyecto</option>
                {opcionesProyecto.map(p => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            )}
            {errors.proyecto && <p className="text-xs text-red-500 mt-1">{errors.proyecto}</p>}
          </div>

          <div>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700 mb-1.5">
              <FileText size={16} /> Tipo de Novedad *
            </label>
            <select
              value={form.tituloNovedad}
              onChange={e => handleChange('tituloNovedad', e.target.value)}
              className={`w-full px-4 py-2.5 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white ${
                errors.tituloNovedad ? 'border-red-300 bg-red-50' : 'border-slate-200'
              }`}
            >
              <option value="">Seleccione un tipo de novedad</option>
              {TITULOS_NOVEDAD.map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            {errors.tituloNovedad && <p className="text-xs text-red-500 mt-1">{errors.tituloNovedad}</p>}

            {esOtroTitulo && (
              <div className="mt-3 p-3 bg-blue-50/60 border border-blue-200 rounded-lg">
                <label className="block text-xs font-bold text-blue-900 mb-1">
                  Título Manual de la Novedad *
                </label>
                <input
                  type="text"
                  value={form.tituloManual}
                  onChange={e => handleChange('tituloManual', e.target.value)}
                  placeholder="Escriba el título personalizado de la novedad..."
                  className={`w-full px-3.5 py-2 border rounded-lg bg-white text-sm font-medium outline-none focus:ring-2 focus:ring-blue-500 ${
                    errors.tituloManual ? 'border-red-400' : 'border-blue-300'
                  }`}
                />
                {errors.tituloManual && <p className="text-xs text-red-500 mt-1">{errors.tituloManual}</p>}
              </div>
            )}
          </div>

          <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white rounded-xl p-4 border border-amber-400/50 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <img
                  src="/matthi-avatar.png"
                  alt="Matthi"
                  onError={(e) => ((e.currentTarget as HTMLImageElement).style.display = 'none')}
                  className="w-8 h-8 rounded-full border border-amber-400 object-cover"
                />
                <div>
                  <h3 className="text-xs font-black uppercase text-amber-300 flex items-center gap-1">
                    Redactor y Corrector Técnico Matthi <Sparkles size={13} />
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    Pega el texto borrador de la novedad o díctalo por voz: Matthi corrige ortografía, gramática y le da formato técnico
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={iniciarDictadoReporteVoz}
                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                  escuchandoReporteVoz
                    ? 'bg-red-600 text-white animate-pulse'
                    : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                }`}
              >
                {escuchandoReporteVoz ? <MicOff size={15} /> : <Mic size={15} />}
                {escuchandoReporteVoz ? 'Detener Voz' : 'Dictar por Voz'}
              </button>
            </div>

            <div className="space-y-2">
              <textarea
                rows={3}
                value={relatoInformal}
                onChange={(e) => setRelatoInformal(e.target.value)}
                placeholder="Pega aquí el texto o minuta informal de la novedad..."
                className="w-full bg-white/10 border border-white/20 rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-400 outline-none focus:border-amber-400 resize-y"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!relatoInformal.trim() || redactandoConMatthi}
                  onClick={() => redactarNovedadConMatthi()}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold disabled:opacity-40 cursor-pointer flex items-center gap-1.5"
                >
                  <Wand2 size={14} />
                  {redactandoConMatthi ? 'Corrigiendo y redactando...' : 'Corregir Ortografía y Redactar Minuta Formal'}
                </button>
              </div>
            </div>

            {datosFaltantesMatthi.length > 0 && (
              <div className="bg-amber-500/20 border border-amber-400/50 rounded-lg p-2.5 text-[11px] text-amber-200">
                <strong>Sugerencia de Matthi:</strong> Considera completar en la minuta: {datosFaltantesMatthi.join(', ')}.
              </div>
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label className="text-sm font-medium text-slate-700">
                Desarrollo de la Novedad (Minuta Formal) *
              </label>
              {form.desarrollo.trim() && (
                <button
                  type="button"
                  disabled={redactandoConMatthi}
                  onClick={() => redactarNovedadConMatthi(form.desarrollo)}
                  className="text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Wand2 size={12} />
                  {redactandoConMatthi ? 'Corrigiendo...' : 'Pulir Ortografía y Formato Técnico'}
                </button>
              )}
            </div>
            <textarea
              value={form.desarrollo}
              onChange={e => handleChange('desarrollo', e.target.value)}
              placeholder="Aquí aparecerá la minuta redactada con formato técnico o puedes escribir directamente..."
              rows={6}
              className={`w-full px-4 py-2.5 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-none ${
                errors.desarrollo ? 'border-red-300 bg-red-50' : 'border-slate-200'
              }`}
            />
            {errors.desarrollo && <p className="text-xs text-red-500 mt-1">{errors.desarrollo}</p>}
          </div>

          <div>
            <label className="text-sm font-medium text-slate-700 mb-1.5 block">
              Evidencias Fotográficas * (mínimo 2 fotos)
            </label>
            <div className="border-2 border-dashed border-slate-200 rounded-lg p-4">
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileChange}
                className="hidden"
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />

              <div className="flex flex-col items-center gap-3">
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if ((window as any).ReactNativeWebView) {
                        (window as any).ReactNativeWebView.postMessage(JSON.stringify({ type: 'OPEN_CAMERA' }));
                      } else {
                        cameraInputRef.current?.click();
                      }
                    }}
                    className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium cursor-pointer"
                  >
                    <Camera size={18} /> Tomar Foto
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if ((window as any).ReactNativeWebView) {
                        (window as any).ReactNativeWebView.postMessage(JSON.stringify({ type: 'OPEN_GALLERY' }));
                      } else {
                        galleryInputRef.current?.click();
                      }
                    }}
                    className="flex items-center gap-2 px-4 py-2.5 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors text-sm font-medium cursor-pointer"
                  >
                    <Upload size={18} /> Subir de Galería
                  </button>
                </div>
                <p className="text-xs text-slate-500 text-center">Puede tomar fotos directas con la cámara o elegir varias de su galería</p>
              </div>

              {evidencias.length > 0 && (
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {evidencias.map((img, index) => (
                    <div key={index} className="relative">
                      <img
                        src={img}
                        alt={`Evidencia ${index + 1}`}
                        className="w-full h-24 object-cover rounded-lg border border-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() => removeEvidence(index)}
                        className="absolute top-1 right-1 bg-red-600 text-white rounded-full w-6 h-6 flex items-center justify-center font-bold shadow"
                      >
                        ×
                      </button>
                      <div className="absolute bottom-1 left-1 bg-black/70 text-white text-xs px-2 py-0.5 rounded">
                        Foto {index + 1}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {errors.evidencias && (
              <p className="text-xs text-red-500 mt-1 flex items-center gap-1">
                <AlertCircle size={12} /> {errors.evidencias}
              </p>
            )}
            {evidencias.length > 0 && evidencias.length < 2 && (
              <p className="text-xs text-amber-600 mt-1">
                Faltan {2 - evidencias.length} foto(s) más
              </p>
            )}
          </div>

          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs text-slate-500">Quien Reporta</p>
            <p className="text-sm font-medium text-slate-700">{currentUser?.nombre_completo}</p>
            <p className="text-xs text-slate-500 mt-1">{currentUser?.email}</p>
          </div>
        </div>

        <div className="p-4 md:p-6 bg-slate-50 border-t border-slate-100 rounded-b-xl">
          {errors.general && (
            <div className="mb-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-3 flex items-center gap-2">
              <AlertCircle size={16} /> {errors.general}
            </div>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full px-5 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {loading ? 'Enviando reporte...' : 'Enviar Reporte'}
          </button>
        </div>
      </form>
    </div>
  );
}
