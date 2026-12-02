// src/utils/qrcodeMesa.ts
import QRCode from 'qrcode';

const CHAVE_DISPOSITIVO_STORAGE = 'tsystem_qr_device_key';

function escaparHtml(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function desenharRetanguloArredondado(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  largura: number,
  altura: number,
  raio: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + raio, y);
  ctx.arcTo(x + largura, y, x + largura, y + altura, raio);
  ctx.arcTo(x + largura, y + altura, x, y + altura, raio);
  ctx.arcTo(x, y + altura, x, y, raio);
  ctx.arcTo(x, y, x + largura, y, raio);
  ctx.closePath();
}

export function obterUrlCardapioMesa(qrToken: string): string {
  const tokenLimpo = (qrToken || '').trim();
  const baseEnv = (import.meta.env.VITE_SITE_URL as string | undefined)?.trim();
  const origem =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : baseEnv || '';
  return `${origem.replace(/\/+$/, '')}/m/${encodeURIComponent(tokenLimpo)}`;
}

export function obterOuCriarChaveDispositivoQr(): string {
  if (typeof window === 'undefined') return '';

  try {
    const existente = localStorage.getItem(CHAVE_DISPOSITIVO_STORAGE)?.trim() || '';
    if (existente.length >= 24) return existente;
  } catch {
    // Segue para geração em memória
  }

  let gerada: string;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    gerada = `${crypto.randomUUID()}_${crypto.randomUUID().slice(0, 12)}`;
  } else if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    gerada = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } else {
    gerada = `qrdev_${Date.now()}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;
  }

  try {
    localStorage.setItem(CHAVE_DISPOSITIVO_STORAGE, gerada);
  } catch {
    // Modo privado sem storage persistente
  }
  return gerada;
}

export async function gerarSvgQrCode(url: string): Promise<string> {
  return QRCode.toString(url, {
    type: 'svg',
    errorCorrectionLevel: 'H',
    margin: 2,
    color: {
      dark: '#0f172a',
      light: '#ffffff'
    }
  });
}

export async function gerarDataUrlQrCode(url: string, largura = 512): Promise<string> {
  return QRCode.toDataURL(url, {
    errorCorrectionLevel: 'H',
    margin: 2,
    width: largura,
    color: {
      dark: '#0f172a',
      light: '#ffffff'
    }
  });
}

const FONT_STACK_PLAQUINHA =
  'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';

function ajustarFonteTexto(
  ctx: CanvasRenderingContext2D,
  texto: string,
  peso: number,
  tamanhoInicial: number,
  tamanhoMinimo: number,
  larguraMaxima: number
): { font: string; largura: number; tamanho: number } {
  let tamanho = tamanhoInicial;
  while (tamanho > tamanhoMinimo) {
    ctx.font = `${peso} ${tamanho}px ${FONT_STACK_PLAQUINHA}`;
    const largura = ctx.measureText(texto).width;
    if (largura <= larguraMaxima) {
      return { font: ctx.font, largura, tamanho };
    }
    tamanho -= 2;
  }
  ctx.font = `${peso} ${tamanhoMinimo}px ${FONT_STACK_PLAQUINHA}`;
  return {
    font: ctx.font,
    largura: ctx.measureText(texto).width,
    tamanho: tamanhoMinimo
  };
}

function desenharCantoneirasQr(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  largura: number,
  altura: number,
  comprimento = 48
): void {
  ctx.save();
  ctx.strokeStyle = '#059669';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Superior esquerdo
  ctx.beginPath();
  ctx.moveTo(x, y + comprimento);
  ctx.lineTo(x, y);
  ctx.lineTo(x + comprimento, y);
  ctx.stroke();

  // Superior direito
  ctx.beginPath();
  ctx.moveTo(x + largura - comprimento, y);
  ctx.lineTo(x + largura, y);
  ctx.lineTo(x + largura, y + comprimento);
  ctx.stroke();

  // Inferior esquerdo
  ctx.beginPath();
  ctx.moveTo(x, y + altura - comprimento);
  ctx.lineTo(x, y + altura);
  ctx.lineTo(x + comprimento, y + altura);
  ctx.stroke();

  // Inferior direito
  ctx.beginPath();
  ctx.moveTo(x + largura - comprimento, y + altura);
  ctx.lineTo(x + largura, y + altura);
  ctx.lineTo(x + largura, y + altura - comprimento);
  ctx.stroke();

  ctx.restore();
}

export async function baixarPlaquinhaPngMesa(params: {
  nomeEstabelecimento: string;
  numeroMesa: number;
  qrToken: string;
}): Promise<void> {
  const url = obterUrlCardapioMesa(params.qrToken);
  const numeroFormatado = String(params.numeroMesa).padStart(2, '0');
  const tituloEstab = (params.nomeEstabelecimento || 'Cardápio Digital').trim().toUpperCase();

  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 1680;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Navegador sem suporte para gerar imagem da plaquinha.');

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Fundo externo suave
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Cartão branco principal com borda sutil
  desenharRetanguloArredondado(ctx, 52, 52, 1096, 1576, 56);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#e2e8f0';
  ctx.stroke();

  // Moldura interna discreta
  desenharRetanguloArredondado(ctx, 72, 72, 1056, 1536, 44);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ecfdf5';
  ctx.stroke();

  // Cabeçalho em degradê esmeralda
  const gradienteTopo = ctx.createLinearGradient(92, 92, 1108, 302);
  gradienteTopo.addColorStop(0, '#064e3b');
  gradienteTopo.addColorStop(1, '#047857');
  desenharRetanguloArredondado(ctx, 92, 92, 1016, 210, 40);
  ctx.fillStyle = gradienteTopo;
  ctx.fill();

  ctx.fillStyle = '#a7f3d0';
  ctx.font = `600 26px ${FONT_STACK_PLAQUINHA}`;
  ctx.fillText('🏖️  CARDÁPIO DIGITAL  🥥', canvas.width / 2, 156);

  const ajusteTitulo = ajustarFonteTexto(ctx, tituloEstab, 800, 44, 28, 940);
  ctx.fillStyle = '#ffffff';
  ctx.font = ajusteTitulo.font;
  ctx.fillText(tituloEstab, canvas.width / 2, 232);

  // Pílula central da mesa com largura dinâmica perfeitamente alinhada
  const textoMesa = `⛱️  MESA / GUARDA-SOL ${numeroFormatado}`;
  const ajusteMesa = ajustarFonteTexto(ctx, textoMesa, 800, 42, 30, 880);
  const larguraPilula = Math.min(1000, Math.max(540, ajusteMesa.largura + 104));
  const alturaPilula = 104;
  const xPilula = (canvas.width - larguraPilula) / 2;
  const yPilula = 342;

  desenharRetanguloArredondado(ctx, xPilula, yPilula, larguraPilula, alturaPilula, 52);
  ctx.fillStyle = '#ecfdf5';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#6ee7b7';
  ctx.stroke();

  ctx.fillStyle = '#065f46';
  ctx.font = ajusteMesa.font;
  ctx.fillText(textoMesa, canvas.width / 2, yPilula + alturaPilula / 2);

  // Moldura do QR Code com cantoneiras de scanner
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, url, {
    errorCorrectionLevel: 'H',
    margin: 2,
    width: 640,
    color: {
      dark: '#0f172a',
      light: '#ffffff'
    }
  });

  desenharRetanguloArredondado(ctx, 220, 486, 760, 760, 48);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#e2e8f0';
  ctx.stroke();

  desenharCantoneirasQr(ctx, 250, 516, 700, 700, 48);
  ctx.drawImage(qrCanvas, 280, 546, 640, 640);

  // Selo central compacto (seguro para correção de erro nível H)
  const centroQrX = 600;
  const centroQrY = 866;
  ctx.beginPath();
  ctx.arc(centroQrX, centroQrY, 44, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#10b981';
  ctx.stroke();

  ctx.font = `400 44px ${FONT_STACK_PLAQUINHA}`;
  ctx.fillText('🥥', centroQrX, centroQrY + 2);

  // Rodapé intuitivo em 3 passos
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 38px ${FONT_STACK_PLAQUINHA}`;
  ctx.fillText('Aponte a câmera do seu celular', canvas.width / 2, 1320);

  ctx.fillStyle = '#475569';
  ctx.font = `500 27px ${FONT_STACK_PLAQUINHA}`;
  ctx.fillText('Cardápio ao vivo · Faça seu pedido direto da mesa', canvas.width / 2, 1374);

  const textoPassos = '📷 1. Escaneie    ·    🍹 2. Escolha    ·    ✨ 3. Receba na mesa';
  const ajustePassos = ajustarFonteTexto(ctx, textoPassos, 600, 24, 18, 920);
  const larguraPassos = Math.min(1000, ajustePassos.largura + 72);
  const alturaPassos = 64;
  const xPassos = (canvas.width - larguraPassos) / 2;
  const yPassos = 1424;

  desenharRetanguloArredondado(ctx, xPassos, yPassos, larguraPassos, alturaPassos, 32);
  ctx.fillStyle = '#f1f5f9';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#e2e8f0';
  ctx.stroke();

  ctx.fillStyle = '#334155';
  ctx.font = ajustePassos.font;
  ctx.fillText(textoPassos, canvas.width / 2, yPassos + alturaPassos / 2);

  ctx.fillStyle = '#94a3b8';
  ctx.font = `500 22px ${FONT_STACK_PLAQUINHA}`;
  ctx.fillText('Comandas individuais disponíveis na mesma mesa', canvas.width / 2, 1548);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((resultado) => resolve(resultado), 'image/png')
  );
  if (!blob) throw new Error('Falha ao exportar a imagem da plaquinha.');

  const urlBlob = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = urlBlob;
  link.download = `plaquinha-mesa-${numeroFormatado}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(urlBlob), 1500);
}

export async function imprimirPlaquinhasMesas(params: {
  nomeEstabelecimento: string;
  mesas: Array<{ numero: number; qrToken: string }>;
}): Promise<void> {
  if (params.mesas.length === 0) {
    throw new Error('Nenhuma mesa selecionada para impressão.');
  }

  const nomeSeguro = escaparHtml((params.nomeEstabelecimento || 'Cardápio Digital').trim().toUpperCase());

  const cardsHtml = await Promise.all(
    params.mesas.map(async (mesa) => {
      const numeroFormatado = String(mesa.numero).padStart(2, '0');
      const url = obterUrlCardapioMesa(mesa.qrToken);
      const svg = await gerarSvgQrCode(url);
      return `
        <article class="plaquinha">
          <div class="topo">
            <span class="sub">🏖️ CARDÁPIO DIGITAL 🥥</span>
            <strong class="marca">${nomeSeguro}</strong>
          </div>
          <div class="mesa-badge">⛱️ MESA / GUARDA-SOL ${numeroFormatado}</div>
          <div class="qr-box">
            ${svg}
            <span class="qr-selo" aria-hidden="true">🥥</span>
          </div>
          <p class="cta">Aponte a câmera para pedir</p>
          <p class="hint">Cardápio ao vivo · Comanda individual</p>
        </article>
      `;
    })
  );

  const janela = window.open('', '_blank', 'width=960,height=720');
  if (!janela) {
    throw new Error('O navegador bloqueou a janela de impressão. Permita pop-ups para imprimir.');
  }

  janela.document.write(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Plaquinhas QR Code — ${nomeSeguro}</title>
  <style>
    @page { size: A4; margin: 10mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: ${FONT_STACK_PLAQUINHA};
      background: #ffffff;
      color: #0f172a;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 8mm;
    }
    .plaquinha {
      border: 1.5px dashed #cbd5e1;
      border-radius: 18px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      break-inside: avoid;
      page-break-inside: avoid;
      background: #ffffff;
    }
    .topo {
      width: 100%;
      background: linear-gradient(135deg, #064e3b, #047857);
      color: #ffffff;
      border-radius: 14px;
      padding: 10px 12px;
      margin-bottom: 12px;
    }
    .sub {
      display: block;
      font-size: 10px;
      letter-spacing: 0.12em;
      color: #a7f3d0;
      font-weight: 700;
      margin-bottom: 3px;
    }
    .marca {
      display: block;
      font-size: 15px;
      font-weight: 800;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .mesa-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      background: #ecfdf5;
      color: #065f46;
      border: 1px solid #6ee7b7;
      border-radius: 999px;
      padding: 6px 16px;
      font-size: 13px;
      font-weight: 800;
      letter-spacing: 0.03em;
      margin-bottom: 12px;
    }
    .qr-box {
      position: relative;
      width: 54mm;
      height: 54mm;
      padding: 7px;
      border: 1.5px solid #cbd5e1;
      border-radius: 16px;
      background: #ffffff;
      margin-bottom: 12px;
    }
    .qr-box svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    .qr-selo {
      position: absolute;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%);
      width: 28px;
      height: 28px;
      border-radius: 999px;
      background: #ffffff;
      border: 2px solid #10b981;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 15px;
      line-height: 1;
    }
    .cta {
      font-size: 13px;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 3px;
    }
    .hint {
      font-size: 11px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <main class="grid">${cardsHtml.join('')}</main>
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () { window.print(); }, 250);
    });
  </script>
</body>
</html>`);
  janela.document.close();
}
