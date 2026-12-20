import QRCode from 'qrcode'

const QR_OPTIONS = {
  errorCorrectionLevel: 'M' as const,
  margin: 2,
  width: 900,
  color: {
    dark: '#04202e',
    light: '#f8fcfe',
  },
}

export async function generateQrDataUrl(value: string): Promise<string> {
  return QRCode.toDataURL(value, QR_OPTIONS)
}

export async function downloadQrPng(
  value: string,
  filename: string,
): Promise<void> {
  const dataUrl = await generateQrDataUrl(value)
  const anchor = document.createElement('a')
  anchor.href = dataUrl
  anchor.download = filename.endsWith('.png') ? filename : `${filename}.png`
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
}
