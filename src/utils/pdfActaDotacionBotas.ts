import { jsPDF } from 'jspdf';

export interface DatosActaDotacionPDF {
  codigo_acta: string;
  fecha_entrega: string;
  cedula: string;
  nombre_completo: string;
  cargo: string;
  proyecto: string;
  talla_camisa: string;
  talla_pantalon: string;
  talla_botas: string;
  talla_gorra?: string;
  botas_nuevas: boolean;
  monto_total_botas_usd: number;
  cuotas_botas: number;
  monto_cuota_usd: number;
  observaciones?: string;
  entregado_por: string;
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
export async function generarPDFActaDotacionBotas(datos: DatosActaDotacionPDF) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const logoBase64 = await cargarLogoBase64();
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const w = pageWidth - margin * 2;
  let y = 12;

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.rect(margin - 2, 9, w + 4, 255);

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
  doc.text('RIF: J-29491549-3  |  DEPARTAMENTO DE LOGÍSTICA Y RECURSOS HUMANOS', margin + 22, y + 10);
  doc.text(`PROYECTO ASIGNADO: ${String(datos.proyecto || '').toUpperCase()}`, margin + 22, y + 15);

  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.3);
  doc.rect(margin + w - 58, y, 58, 17);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(`ACTA N°: ${datos.codigo_acta}`, margin + w - 55, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Caracas, ${datos.fecha_entrega}`, margin + w - 55, y + 12.5);

  y += 22;

  doc.setFillColor(15, 23, 42);
  doc.rect(margin, y, w, 8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('ACTA DE ENTREGA DE DOTACIÓN Y AUTORIZACIÓN DE DESCUENTO', margin + w / 2, y + 5.4, {
    align: 'center',
  });
  y += 13;

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9.2);
  doc.setFont('helvetica', 'normal');
  const cedNum = String(datos.cedula || '').replace(/^[VE]-?/i, '');
  const nac = String(datos.cedula || '').toUpperCase().startsWith('E') ? 'E-' : 'V-';

  const parrafoIntro = doc.splitTextToSize(
    `Yo, ${String(datos.nombre_completo || '').toUpperCase()}, titular de la Cédula de Identidad ${nac}${cedNum}, ingresando para desempeñar el cargo de ${String(datos.cargo || 'OFICIAL DE SEGURIDAD').toUpperCase()} en el proyecto ${String(datos.proyecto || '').toUpperCase()}, hago constar mediante la presente acta que recibo en este acto de manos de SEGURIDAD VIP 3000 C.A. la siguiente dotación reglamentaria de uniforme y equipo de protección:`,
    w - 4
  );
  doc.text(parrafoIntro, margin + 2, y);
  y += parrafoIntro.length * 4.8 + 5;

  doc.setFillColor(226, 232, 240);
  doc.rect(margin, y, w, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('PRENDA / IMPLEMENTO DE SEGURIDAD', margin + 3, y + 4.8);
  doc.text('TALLA / MEDIDA', margin + 105, y + 4.8);
  doc.text('CONDICIÓN / OBSERVACIÓN', margin + 142, y + 4.8);
  y += 7;

  const prendas = [
    ['Camisa Operativa Reglamentaria', datos.talla_camisa || 'M', 'Dotación Asignada'],
    ['Pantalón Operativo Reglamentario', datos.talla_pantalon || '32', 'Dotación Asignada'],
    ['Gorra / Kepi Institucional', datos.talla_gorra || 'ÚNICA', 'Dotación Asignada'],
    [
      'Calzado de Seguridad (Botas Tácticas)',
      datos.talla_botas || '41',
      datos.botas_nuevas ? 'NUEVAS (Sujetas a Cuotas)' : 'Usadas / Reasignadas (Sin costo)',
    ],
  ];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  prendas.forEach(([prenda, talla, cond]) => {
    doc.rect(margin, y, w, 7.5);
    doc.text(prenda, margin + 3, y + 5.1);
    doc.setFont('helvetica', 'bold');
    doc.text(String(talla), margin + 112, y + 5.1);
    doc.setFont('helvetica', 'normal');
    doc.text(cond, margin + 142, y + 5.1);
    y += 7.5;
  });

  y += 7;

  doc.setFillColor(254, 243, 199);
  doc.rect(margin, y, w, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(146, 64, 14);
  doc.text('AUTORIZACIÓN EXPRESA DE DESCUENTO POR CALZADO NUEVO', margin + 3, y + 4.8);
  y += 10;

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);

  const textoClausula = datos.botas_nuevas
    ? `Por medio de la presente, autorizo expresamente a SEGURIDAD VIP 3000 C.A. a descontar de mi remuneración quincenal el valor del par de botas tácticas nuevas recibidas, por un monto total de $${Number(datos.monto_total_botas_usd || 30).toFixed(2)} USD, dividido en ${datos.cuotas_botas || 4} cuotas quincenales consecutivas de $${Number(datos.monto_cuota_usd || 7.5).toFixed(2)} USD cada una, calculadas a la tasa referencial vigente al momento de cada pago de nómina. Asimismo, acepto que en caso de renuncia, abandono o terminación de la relación laboral antes de haber cancelado la totalidad de las cuotas, el saldo pendiente será deducido automáticamente de mi liquidación final de prestaciones sociales o, en su defecto, deberé reintegrar el calzado en óptimas condiciones.`
    : `El trabajador recibe calzado reasignado en buen estado de uso, por lo cual no aplica descuento quincenal por concepto de botas nuevas, comprometiéndose únicamente al buen uso, resguardo y devolución de toda la dotación institucional al finalizar su relación laboral.`;

  const lineasClausula = doc.splitTextToSize(textoClausula, w - 4);
  doc.text(lineasClausula, margin + 2, y);
  y += lineasClausula.length * 4.8 + 7;

  if (datos.observaciones) {
    doc.setFont('helvetica', 'bold');
    doc.text('Observaciones Adicionales:', margin + 2, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.text(datos.observaciones, margin + 2, y);
    y += 8;
  }

  const yFirmas = 212;
  const mitad = w / 2;

  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.35);
  doc.rect(margin + 6, yFirmas - 2, 22, 26);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Pulgar Derecho', margin + 17, yFirmas + 27, { align: 'center' });

  doc.setTextColor(15, 23, 42);
  doc.line(margin + 32, yFirmas + 22, margin + mitad + 6, yFirmas + 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text('FIRMA DEL TRABAJADOR (PUÑO Y LETRA)', margin + 32 + (mitad - 26) / 2, yFirmas + 26.5, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(`${String(datos.nombre_completo || '').toUpperCase()}`, margin + 32 + (mitad - 26) / 2, yFirmas + 30.5, {
    align: 'center',
  });
  doc.text(`C.I.: ${nac}${cedNum}`, margin + 32 + (mitad - 26) / 2, yFirmas + 34.5, {
    align: 'center',
  });

  doc.line(margin + mitad + 16, yFirmas + 22, margin + w - 6, yFirmas + 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text('ENTREGADO POR (FIRMA Y SELLO)', margin + mitad + 16 + (mitad - 22) / 2, yFirmas + 26.5, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(`${String(datos.entregado_por || '').toUpperCase()}`, margin + mitad + 16 + (mitad - 22) / 2, yFirmas + 30.5, {
    align: 'center',
  });
  doc.text('SEGURIDAD VIP 3000 C.A.', margin + mitad + 16 + (mitad - 22) / 2, yFirmas + 34.5, {
    align: 'center',
  });

  doc.save(`Acta_Dotacion_Botas_${cedNum}_${datos.codigo_acta}.pdf`);
}
