// Builds a vertical share image from a scene screenshot plus the current greeting.
// Everything is drawn locally on a canvas; nothing is uploaded.

const W = 1080;
const H = 1920;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image failed to load'));
    image.src = src;
  });
}

function wrapText(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const char of text) {
    if (char === '\n') { lines.push(line); line = ''; continue; }
    const next = line + char;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line); line = char;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function cover(ctx, image, x, y, width, height) {
  const ratio = Math.max(width / image.width, height / image.height);
  const w = image.width * ratio, h = image.height * ratio;
  ctx.drawImage(image, x + (width - w) / 2, y + (height - h) / 2, w, h);
}

export async function createShareCard({ sceneDataUrl, title, copy }) {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#07121d';
  ctx.fillRect(0, 0, W, H);

  const scene = await loadImage(sceneDataUrl);
  cover(ctx, scene, 0, 0, W, 1320);

  const fade = ctx.createLinearGradient(0, 820, 0, 1320);
  fade.addColorStop(0, 'rgba(7,18,29,0)');
  fade.addColorStop(1, 'rgba(7,18,29,1)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 820, W, 500);

  ctx.fillStyle = '#e8c58c';
  ctx.font = '500 34px "Cormorant Garamond", Georgia, serif';
  ctx.letterSpacing = '8px';
  ctx.fillText('NOËL', 80, 120);
  ctx.font = '26px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillStyle = '#a9bfcb';
  ctx.fillText('冬 夜 来 信', 80, 164);
  ctx.letterSpacing = '0px';

  ctx.strokeStyle = 'rgba(232,197,140,.5)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(80, 1400); ctx.lineTo(W - 80, 1400); ctx.stroke();

  ctx.fillStyle = '#f5ead8';
  ctx.font = '500 62px "PingFang SC", "Microsoft YaHei", serif';
  const titleLines = wrapText(ctx, title, W - 160).slice(0, 2);
  titleLines.forEach((line, i) => ctx.fillText(line, 80, 1520 + i * 82));

  ctx.fillStyle = '#bfd0da';
  ctx.font = '34px "PingFang SC", "Microsoft YaHei", sans-serif';
  const copyLines = wrapText(ctx, copy, W - 160).slice(0, 3);
  copyLines.forEach((line, i) => ctx.fillText(line, 80, 1680 + i * 54));

  ctx.fillStyle = '#7d94a3';
  ctx.font = '24px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('把喜欢的人，放在有光的地方。', 80, 1840);

  return canvas.toDataURL('image/png');
}
