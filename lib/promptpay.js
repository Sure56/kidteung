const QRCode = require('qrcode');

function tlv(id, value) {
  const str = String(value);
  const len = String(str.length).padStart(2, '0');
  return `${id}${len}${str}`;
}

function crc16ccitt(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function formatPromptPayTarget(rawTarget) {
  const digits = String(rawTarget || '').replace(/\D/g, '');
  if (digits.length === 10 && digits.startsWith('0')) {
    return { subId: '01', formatted: `0066${digits.slice(1)}` };
  }
  if (digits.length === 11 && digits.startsWith('66')) {
    return { subId: '01', formatted: `00${digits}` };
  }
  if (digits.length === 13) {
    return { subId: '02', formatted: digits };
  }
  return null;
}

function buildPromptPayPayload(target, amount) {
  const parsed = formatPromptPayTarget(target);
  if (!parsed) return null;

  const numAmount = Number(amount);
  const hasAmount = Number.isFinite(numAmount) && numAmount > 0 && numAmount <= 100000;

  const merchantInfo = tlv('00', 'A000000677010111') + tlv(parsed.subId, parsed.formatted);
  let payload =
    tlv('00', '01') +
    tlv('01', hasAmount ? '12' : '11') +
    tlv('29', merchantInfo) +
    tlv('53', '764') +
    (hasAmount ? tlv('54', numAmount.toFixed(2)) : '') +
    tlv('58', 'TH') +
    '6304';

  payload += crc16ccitt(payload);
  return payload;
}

async function generatePromptPayQrDataUrl(target, amount) {
  const payload = buildPromptPayPayload(target, amount);
  if (!payload) return null;
  const dataUrl = await QRCode.toDataURL(payload, {
    width: 280,
    margin: 2,
    color: { dark: '#1f1d1a', light: '#ffffff' },
  });
  return { payload, dataUrl };
}

module.exports = {
  buildPromptPayPayload,
  generatePromptPayQrDataUrl,
};
