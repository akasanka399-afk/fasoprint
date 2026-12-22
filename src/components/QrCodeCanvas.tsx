import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeCanvasProps {
  value: string;
  size?: number;
  className?: string;
  alt?: string;
  onDataUrl?: (url: string) => void;
}

export function QrCodeCanvas({
  value,
  size = 240,
  className = '',
  alt = 'QR code du secrétariat',
  onDataUrl,
}: QrCodeCanvasProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!active) return;
        setDataUrl(url);
        onDataUrl?.(url);
      })
      .catch((err) => {
        console.error('Erreur génération QR:', err);
      });
    return () => {
      active = false;
    };
  }, [value, size, onDataUrl]);

  if (!dataUrl) {
    return (
      <div
        className={`bg-slate-100 rounded-lg animate-pulse ${className}`}
        style={{ width: size, height: size }}
        aria-label="Génération du QR code"
      />
    );
  }

  return (
    <img
      src={dataUrl}
      width={size}
      height={size}
      alt={alt}
      referrerPolicy="no-referrer"
      className={`block select-none ${className}`}
    />
  );
}
