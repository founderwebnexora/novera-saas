export const assetFields = [
  ['page', 'Facebook Page link or ID', 'facebook.com/yourpage'],
  ['whatsapp', 'WhatsApp Business number', 'Include country code'],
  ['account', 'Meta business account', ['Unknown', 'Already set up', 'Needs setup']],
  ['access', 'Page admin access', ['Unknown', 'Owner has access', 'Another admin', 'Needs recovery']],
  [
    'channel',
    'WhatsApp setup',
    ['Unknown', 'Personal WhatsApp', 'Business app', 'Cloud API', 'Other provider', 'New number'],
  ],
  [
    'verification',
    'Business verification',
    ['Unknown', 'Verified', 'Pending', 'Not started', 'Needs attention'],
  ],
  ['portfolio', 'Business portfolio ID', 'Digits only'],
  ['waba', 'WhatsApp Business Account ID', 'Digits only'],
  ['phoneId', 'Phone number ID', 'Digits only'],
  ['app', 'Meta app ID', 'Digits only'],
  ['catalogue', 'Catalogue ID', 'Digits only'],
  [
    'catalogueStatus',
    'Catalogue connection',
    ['Unknown', 'Connected', 'Exists but unlinked', 'Needs setup', 'Not needed'],
  ],
] as const;
export function parseAssets(input: Record<string, unknown>) {
  const out: Record<string, string> = {};
  for (const [key, label, options] of assetFields) {
    const raw = input[key];
    if (raw == null || raw === '') continue;
    if (typeof raw !== 'string' || raw.length > 180) throw Error('Check ' + label + '.');
    let value = raw.trim();
    if (!value || value === 'Unknown') continue;
    if (typeof options !== 'string') {
      if (!options.some((v) => v === value)) throw Error('Check ' + label + '.');
    } else if (key === 'page') {
      if (!/^\d{4,25}$/.test(value)) {
        const match = value.match(
          /^(?:https?:\/\/)?(?:(?:www|m)\.)?facebook\.com\/([a-z0-9._-]{1,60}|profile\.php\?id=\d{4,25}|(?:pages|people)\/[\p{L}\d._-]{1,80}\/\d{4,25})\/?$/iu,
        );
        if (
          !match ||
          ['.', '..', 'profile.php', 'login', 'share', 'groups', 'watch'].includes(match[1].toLowerCase())
        )
          throw Error('Use a public Facebook Page link without tracking parameters, or a numeric Page ID.');
        value = 'https://www.facebook.com/' + match[1];
      }
    } else if (key === 'whatsapp') {
      value = value.replace(/[ ()-]/g, '');
      if (!/^\+?[1-9]\d{6,14}$/.test(value)) throw Error('Enter the WhatsApp number with country code.');
      value = '+' + value.replace(/^\+/, '');
    } else if (!/^\d{4,25}$/.test(value)) throw Error('Use digits only for ' + label + '.');
    out[key] = value;
  }
  return out;
}
