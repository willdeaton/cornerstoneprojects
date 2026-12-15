'use client';

/**
 * Save the rendered quote document (`#quote-document`) as a PDF, client-side.
 * Shared by the print page and the version page, which draw the same document
 * component — one from the live quote, one from a saved snapshot.
 */
export async function downloadQuotePdf(fileName: string): Promise<void> {
  const el = document.getElementById('quote-document');
  if (!el) return;
  // Loaded lazily and client-side only — html2pdf touches window/document.
  const html2pdf = (await import('html2pdf.js')).default;
  await html2pdf()
    .set({
      margin: 0,
      filename: `${fileName}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
      jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'] },
    })
    .from(el)
    .save();
}
