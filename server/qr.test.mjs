import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import sharp from 'sharp';
import jsQR from 'jsqr';
import { AuthenticatorQR } from '../src/components/AuthenticatorQR.ts';

// Synthetic data only. No live enrollment or network calls.
for (const [index, size] of [180, 208, 240, 288, 576].entries()) {
  const uri = 'otpauth://totp/Novera%20HQ:tester' + index +
    '%40example.test?algorithm=SHA1&digits=6&issuer=Novera%20HQ&period=30&secret=JBSWY3DPEHPK3PXP' + 'ABCDE'[index].repeat(16);
  const svg = renderToStaticMarkup(createElement(AuthenticatorQR, { uri }));
  const buffer = await sharp(Buffer.from(svg)).resize(size, size).ensureAlpha().raw().toBuffer();
  assert.equal(jsQR(new Uint8ClampedArray(buffer), size, size)?.data, uri);
}
console.log('Decoded five fictional authenticator QR codes at mobile and desktop sizes');
