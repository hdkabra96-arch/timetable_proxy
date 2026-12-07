import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { stringify } from 'csv-stringify/sync';

export interface TabularReport {
  title: string;
  subtitle?: string;
  columns: Array<{ key: string; header: string; width?: number }>;
  rows: Array<Record<string, string | number | boolean | null | undefined>>;
}

export function generateCsvBuffer(report: TabularReport): Buffer {
  const headerRow = report.columns.map((c) => c.header);
  const dataRows = report.rows.map((r) => report.columns.map((c) => r[c.key] ?? ''));
  const csv = stringify([headerRow, ...dataRows]);
  return Buffer.from(csv, 'utf8');
}

export async function generateExcelBuffer(report: TabularReport): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SchoolFlow';
  wb.created = new Date();
  const ws = wb.addWorksheet(report.title.slice(0, 31));

  ws.mergeCells(1, 1, 1, Math.max(1, report.columns.length));
  const titleCell = ws.getCell(1, 1);
  titleCell.value = report.title;
  titleCell.font = { bold: true, size: 14, color: { argb: 'FF0F172A' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };

  if (report.subtitle) {
    ws.mergeCells(2, 1, 2, Math.max(1, report.columns.length));
    const subCell = ws.getCell(2, 1);
    subCell.value = report.subtitle;
    subCell.font = { size: 10, color: { argb: 'FF475569' } };
  }

  const headerRowIndex = report.subtitle ? 4 : 3;
  const headerRow = ws.getRow(headerRowIndex);
  report.columns.forEach((col, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = col.header;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
    ws.getColumn(idx + 1).width = col.width ?? Math.max(15, col.header.length + 5);
  });

  report.rows.forEach((r, rIdx) => {
    const row = ws.getRow(headerRowIndex + 1 + rIdx);
    report.columns.forEach((col, cIdx) => {
      row.getCell(cIdx + 1).value = (r[col.key] ?? '') as ExcelJS.CellValue;
    });
  });

  const arrayBuf = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuf);
}

export async function generatePdfBuffer(report: TabularReport): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc.rect(0, 0, doc.page.width, 64).fill('#EFF6FF');
    doc.fillColor('#2563EB').fontSize(18).font('Helvetica-Bold').text(report.title, 36, 18);
    if (report.subtitle) {
      doc.fillColor('#475569').fontSize(10).font('Helvetica').text(report.subtitle, 36, 42);
    }

    let y = 82;
    const usableWidth = doc.page.width - 72;
    const colWidth = usableWidth / Math.max(1, report.columns.length);

    const drawHeader = () => {
      doc.rect(36, y, usableWidth, 22).fill('#2563EB');
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(9);
      report.columns.forEach((c, idx) => {
        doc.text(c.header, 40 + idx * colWidth, y + 6, { width: colWidth - 8, ellipsis: true, lineBreak: false });
      });
      y += 22;
    };

    drawHeader();

    doc.font('Helvetica').fontSize(8.5);
    report.rows.forEach((r, rowIdx) => {
      if (y > doc.page.height - 54) {
        doc.addPage({ size: 'A4', layout: 'landscape', margin: 36 });
        y = 36;
        drawHeader();
        doc.font('Helvetica').fontSize(8.5);
      }

      if (rowIdx % 2 === 1) {
        doc.rect(36, y, usableWidth, 20).fill('#F8FAFC');
      }
      doc.fillColor('#0F172A');
      report.columns.forEach((c, idx) => {
        const text = String(r[c.key] ?? '');
        doc.text(text, 40 + idx * colWidth, y + 5, { width: colWidth - 8, ellipsis: true, lineBreak: false });
      });
      y += 20;
    });

    doc.end();
  });
}
