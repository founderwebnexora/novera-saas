import { createElement } from 'react';
import { QRCodeSVG } from 'qrcode.react';

// Keep the enrollment URI local. A solid quiet zone must survive dashboard theme changes.
export function AuthenticatorQR({ uri }: { uri: string }) {
  return createElement(QRCodeSVG, {
    value: uri,
    title: 'Private authenticator setup code',
    size: 288,
    level: 'M',
    marginSize: 5,
    bgColor: '#ffffff',
    fgColor: '#000000',
    style: { display: 'block', margin: '0 auto', maxWidth: '100%', height: 'auto', background: '#fff' },
  });
}
