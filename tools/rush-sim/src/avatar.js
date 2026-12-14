const sharp = require('sharp');
const { hashInt } = require('./fake');

const COLORS = ['#2f5d8a', '#8a4f2f', '#2f8a6b', '#6b2f8a', '#8a2f4f', '#4f6b2f', '#2f7f8a', '#8a7a2f'];
const SIZE = 320;
const MAX_BYTES = 400 * 1024;

const initials = (firstName, lastName) => `${(firstName || '?')[0]}${(lastName || '')[0] || ''}`.toUpperCase();

const avatarJpeg = async (firstName, lastName) => {
  const color = COLORS[hashInt(`${firstName} ${lastName}`) % COLORS.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}"><rect width="100%" height="100%" fill="${color}"/><circle cx="160" cy="320" r="150" fill="rgba(255,255,255,0.15)"/><text x="50%" y="46%" font-family="DejaVu Sans, Arial, sans-serif" font-size="120" font-weight="700" fill="#ffffff" text-anchor="middle" dominant-baseline="middle">${initials(firstName, lastName)}</text></svg>`;
  const buffer = await sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toBuffer();
  if (buffer.length > MAX_BYTES) throw new Error('Avatar came out over 400 KB.');
  return buffer;
};

const tinyPdf = (title) => {
  const body = `BT /F1 18 Tf 72 720 Td (${title.replace(/[()\\]/g, '')}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((obj, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
};

module.exports = { avatarJpeg, tinyPdf };
