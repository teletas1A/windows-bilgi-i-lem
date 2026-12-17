/* Ekran görüntüsü yakalar (Electron desktopCapturer) */
const { desktopCapturer, screen } = require('electron');

async function capture() {
  const primary = screen.getPrimaryDisplay();
  const { width, height } = primary.size;
  const scale = primary.scaleFactor || 1;
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: Math.round(width * scale), height: Math.round(height * scale) },
  });
  if (!sources || !sources.length) throw new Error('Ekran kaynağı bulunamadı');
  // Birincil ekranı seç (yoksa ilki)
  let src = sources.find(s => String(s.display_id) === String(primary.id)) || sources[0];
  const png = src.thumbnail.toPNG();
  if (!png || !png.length) throw new Error('Ekran görüntüsü boş');
  return png; // Buffer
}

module.exports = { capture };
