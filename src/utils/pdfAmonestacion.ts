import { jsPDF } from 'jspdf';

export const CAUSAS_ART_79_LOTTT: { letra: string; texto: string }[] = [
  {
    letra: 'a',
    texto: 'a) Falta de probidad o conducta inmoral en el trabajo.',
  },
  {
    letra: 'b',
    texto: 'b) Vías de hecho, salvo en legítima defensa.',
  },
  {
    letra: 'c',
    texto:
      'c) Injuria o falta grave al respeto y consideración debidos al patrono, a sus representantes o a los miembros de su familia que vivan con él.',
  },
  {
    letra: 'd',
    texto:
      'd) Hecho intencional o negligencia grave que afecte a la salud y la seguridad laboral.',
  },
  {
    letra: 'e',
    texto:
      'e) Omisiones o imprudencias que afecten gravemente a la seguridad o higiene del trabajo.',
  },
  {
    letra: 'f',
    texto:
      'f) Inasistencia injustificada al trabajo durante tres días hábiles en el período de un mes, el cual se computará a partir de la primera inasistencia.',
  },
];

export interface DatosAmonestacionPDF {
  codigo_documento: string;
  fecha_emision: string;
  tipo_sancion: 'SIMPLE' | 'SEVERA';
  cedula_sancionado: string;
  nombre_sancionado: string;
  cargo_sancionado: string;
  proyecto: string;
  autoridad_nombre: string;
  autoridad_cargo: string;
  literal_causa: string;
  hechos_exactos: string;
  nego_firmar: boolean;
  firma_sancionado_b64?: string | null;
  firma_autoridad_b64: string;
  testigo1_nombre?: string | null;
  testigo1_cedula?: string | null;
  firma_testigo1_b64?: string | null;
  testigo2_nombre?: string | null;
  testigo2_cedula?: string | null;
  firma_testigo2_b64?: string | null;
  firma_director_b64?: string | null;
}

const cargarLogoBase64 = async (): Promise<string | null> => {
  try {
    const resp = await fetch('/logo-vip3000.jpg');
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
};
export async function generarPDFAmonestacion(datos: DatosAmonestacionPDF) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const logoBase64 = await cargarLogoBase64();
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const w = pageWidth - margin * 2;
  let y = 12;

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.rect(margin - 2, 9, w + 4, 258);

  if (logoBase64) {
    try {
      doc.addImage(logoBase64, 'JPEG', margin + 1, y, 18, 18);
    } catch {}
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('SEGURIDAD VIP 3000 C.A.', margin + 22, y + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('RIF: J-29491549-3  |  GERENCIA DE OPERACIONES Y RECURSOS HUMANOS', margin + 22, y + 10);
  doc.text(`PROYECTO: ${String(datos.proyecto || '').toUpperCase()}`, margin + 22, y + 15);

  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.3);
  doc.rect(margin + w - 58, y, 58, 17);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(`CÓDIGO: ${datos.codigo_documento}`, margin + w - 55, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Caracas, ${datos.fecha_emision}`, margin + w - 55, y + 12.5);

  y += 22;

  doc.setFillColor(15, 23, 42);
  doc.rect(margin, y, w, 7.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('SANCIÓN ADMINISTRATIVA', margin + w / 2, y + 5.2, { align: 'center' });
  y += 11;

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');

  const xSimple = margin + 35;
  const xSevera = margin + 115;
  doc.text('SIMPLE', xSimple, y + 4);
  doc.rect(xSimple + 18, y - 0.5, 6, 6);
  if (datos.tipo_sancion === 'SIMPLE') {
    doc.text('X', xSimple + 19.7, y + 4);
  }

  doc.text('SEVERA', xSevera, y + 4);
  doc.rect(xSevera + 19, y - 0.5, 6, 6);
  if (datos.tipo_sancion === 'SEVERA') {
    doc.text('X', xSevera + 20.7, y + 4);
  }

  y += 9;

  doc.setFillColor(226, 232, 240);
  doc.rect(margin, y, w, 5.5, 'F');
  doc.setFontSize(8.5);
  doc.text('DATOS DEL TRABAJADOR SANCIONADO', margin + 2, y + 3.9);
  y += 8.5;

  doc.setFont('helvetica', 'bold');
  doc.text('NOMBRE Y APELLIDO:', margin + 2, y);
  doc.setFont('helvetica', 'normal');
  doc.text(String(datos.nombre_sancionado || '').toUpperCase(), margin + 42, y);
  doc.line(margin + 41, y + 1, margin + w - 2, y + 1);
  y += 6.5;

  const cedSoloNum = String(datos.cedula_sancionado || '').replace(/^[VE]-?/i, '');
  const nacPref = String(datos.cedula_sancionado || '').toUpperCase().startsWith('E') ? 'E-' : 'V-';

  doc.setFont('helvetica', 'bold');
  doc.text('C.I.:', margin + 2, y);
  doc.setFont('helvetica', 'normal');
  doc.text(`${nacPref}${cedSoloNum}`, margin + 12, y);
  doc.line(margin + 11, y + 1, margin + 75, y + 1);

  doc.setFont('helvetica', 'bold');
  doc.text('CARGO:', margin + 82, y);
  doc.setFont('helvetica', 'normal');
  doc.text(String(datos.cargo_sancionado || 'OFICIAL DE SEGURIDAD').toUpperCase(), margin + 98, y);
  doc.line(margin + 97, y + 1, margin + w - 2, y + 1);
  y += 7.5;

  doc.setFillColor(226, 232, 240);
  doc.rect(margin, y, w, 5.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.text('AUTORIDAD QUE SANCIONA', margin + 2, y + 3.9);
  y += 8.5;

  doc.text('NOMBRE Y APELLIDO:', margin + 2, y);
  doc.setFont('helvetica', 'normal');
  doc.text(String(datos.autoridad_nombre || '').toUpperCase(), margin + 42, y);
  doc.line(margin + 41, y + 1, margin + w - 2, y + 1);
  y += 6.5;

  doc.setFont('helvetica', 'bold');
  doc.text('CARGO:', margin + 2, y);
  doc.setFont('helvetica', 'normal');
  doc.text(String(datos.autoridad_cargo || '').toUpperCase(), margin + 18, y);
  doc.line(margin + 17, y + 1, margin + w - 2, y + 1);
  y += 7.5;

  doc.setDrawColor(100, 116, 139);
  doc.rect(margin, y, w, 66);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Causas justificadas de despido Art. 79 LOTTT.', margin + 2.5, y + 4.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(
    'Serán causas justificadas de despido, los siguientes hechos del trabajador o trabajadora:',
    margin + 2.5,
    y + 9
  );

  let yCausa = y + 14;
  CAUSAS_ART_79_LOTTT.forEach((c) => {
    const lineasTexto = doc.splitTextToSize(c.texto, w - 6);
    doc.text(lineasTexto, margin + 3, yCausa);
    yCausa += lineasTexto.length * 3.8 + 1.5;
  });

  y += 68.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Causa de sanción Letra:', margin + 2, y + 4);
  doc.rect(margin + 43, y - 0.5, 10, 6.5);
  doc.text(String(datos.literal_causa || '').toLowerCase(), margin + 46.8, y + 4);

  y += 9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text('DESCRIPCIÓN EXACTA DE LOS HECHOS / ACCIÓN COMETIDA:', margin + 2, y);
  y += 2;
  doc.rect(margin, y, w, 24);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const lineasHechos = doc.splitTextToSize(String(datos.hechos_exactos || ''), w - 4);
  doc.text(lineasHechos.slice(0, 5), margin + 2, y + 4.5);

  y += 27;

  const colW = (w - 4) / 2;
  doc.rect(margin, y, colW, 33);
  doc.rect(margin + colW + 4, y, colW, 33);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('TESTIGO 1:', margin + 2, y + 4);
  doc.setFont('helvetica', 'normal');
  doc.text(`NOMBRE Y APELLIDO: ${datos.testigo1_nombre || ''}`, margin + 2, y + 8.5);
  doc.text(`C.I.: ${datos.testigo1_cedula || ''}`, margin + 2, y + 13);
  if (datos.firma_testigo1_b64) {
    try {
      doc.addImage(datos.firma_testigo1_b64, 'PNG', margin + 28, y + 14, 36, 14);
    } catch {}
  }
  doc.line(margin + 20, y + 29, margin + colW - 8, y + 29);
  doc.setFontSize(6.8);
  doc.text('Firma Testigo 1', margin + colW / 2, y + 32, { align: 'center' });

  const xT2 = margin + colW + 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('TESTIGO 2:', xT2 + 2, y + 4);
  doc.setFont('helvetica', 'normal');
  doc.text(`NOMBRE Y APELLIDO: ${datos.testigo2_nombre || ''}`, xT2 + 2, y + 8.5);
  doc.text(`C.I.: ${datos.testigo2_cedula || ''}`, xT2 + 2, y + 13);
  if (datos.firma_testigo2_b64) {
    try {
      doc.addImage(datos.firma_testigo2_b64, 'PNG', xT2 + 28, y + 14, 36, 14);
    } catch {}
  }
  doc.line(xT2 + 20, y + 29, xT2 + colW - 8, y + 29);
  doc.setFontSize(6.8);
  doc.text('Firma Testigo 2', xT2 + colW / 2, y + 32, { align: 'center' });

  const yFirmas = 242;
  const tercio = w / 3;

  if (datos.nego_firmar) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(185, 28, 28);
    doc.text('SE NEGÓ A FIRMAR', margin + tercio / 2, yFirmas + 6, { align: 'center' });
    doc.text('(VER TESTIGOS)', margin + tercio / 2, yFirmas + 10, { align: 'center' });
    doc.setTextColor(15, 23, 42);
  } else if (datos.firma_sancionado_b64) {
    try {
      doc.addImage(datos.firma_sancionado_b64, 'PNG', margin + 10, yFirmas - 2, 42, 16);
    } catch {}
  }
  doc.line(margin + 4, yFirmas + 15, margin + tercio - 4, yFirmas + 15);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Sancionado', margin + tercio / 2, yFirmas + 19.5, { align: 'center' });

  if (datos.firma_autoridad_b64) {
    try {
      doc.addImage(datos.firma_autoridad_b64, 'PNG', margin + tercio + 10, yFirmas - 2, 42, 16);
    } catch {}
  }
  doc.line(margin + tercio + 4, yFirmas + 15, margin + tercio * 2 - 4, yFirmas + 15);
  doc.text('Autoridad que sanciona', margin + tercio * 1.5, yFirmas + 19.5, { align: 'center' });

  if (datos.firma_director_b64) {
    try {
      doc.addImage(datos.firma_director_b64, 'PNG', margin + tercio * 2 + 10, yFirmas - 2, 42, 16);
    } catch {}
  } else {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Pendiente Firma Dirección', margin + tercio * 2.5, yFirmas + 8, { align: 'center' });
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
  }
  doc.line(margin + tercio * 2 + 4, yFirmas + 15, margin + w - 4, yFirmas + 15);
  doc.text('Director de Operaciones', margin + tercio * 2.5, yFirmas + 19.5, { align: 'center' });

  doc.save(`Sancion_Administrativa_${cedSoloNum}_${datos.codigo_documento}.pdf`);
}
