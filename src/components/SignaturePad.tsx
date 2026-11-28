import { useRef, useEffect, useState } from 'react';
import { Eraser, Check } from 'lucide-react';

interface SignaturePadProps {
  titulo: string;
  value: string | null;
  onChange: (dataUrl: string | null) => void;
  disabled?: boolean;
}

export default function SignaturePad({ titulo, value, onChange, disabled = false }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dibujando, setDibujando] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, []);

  const obtenerCoords = (e: any) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches ? e.touches.item(0) : null;
    const clientX = touch ? touch.clientX : e.clientX;
    const clientY = touch ? touch.clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const iniciarTrazo = (e: any) => {
    if (disabled) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const { x, y } = obtenerCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setDibujando(true);
  };

  const moverTrazo = (e: any) => {
    if (!dibujando || disabled) return;
    if (e.cancelable) e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const { x, y } = obtenerCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const finalizarTrazo = () => {
    if (!dibujando) return;
    setDibujando(false);
    const canvas = canvasRef.current;
    if (canvas) {
      onChange(canvas.toDataURL('image/png'));
    }
  };

  const limpiarFirma = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    onChange(null);
  };

  return (
    <div className="border border-slate-300 rounded-xl p-3 bg-slate-50 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-black text-slate-700 uppercase flex items-center gap-1.5">
          {titulo} {value && <Check size={14} className="text-emerald-600" />}
        </span>
        <button
          type="button"
          onClick={limpiarFirma}
          disabled={disabled}
          className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white border border-slate-300 text-slate-600 hover:bg-slate-100 flex items-center gap-1 cursor-pointer"
        >
          <Eraser size={12} /> Limpiar
        </button>
      </div>

      <canvas
        ref={canvasRef}
        width={420}
        height={130}
        onMouseDown={iniciarTrazo}
        onMouseMove={moverTrazo}
        onMouseUp={finalizarTrazo}
        onMouseLeave={finalizarTrazo}
        onTouchStart={iniciarTrazo}
        onTouchMove={moverTrazo}
        onTouchEnd={finalizarTrazo}
        className="w-full h-28 bg-white border border-dashed border-slate-400 rounded-lg touch-none cursor-crosshair"
      />
      <p className="text-[10px] text-slate-400 text-center">
        Firme dentro del recuadro con el dedo o el cursor
      </p>
    </div>
  );
}
