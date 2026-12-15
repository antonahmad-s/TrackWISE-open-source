
const tagRegex = /<[^>]*>/g;

function sanitize(text: string): string {
  if (!text || typeof text !== 'string') {
    return '';
  }
  return text.replace(tagRegex, '');
}

export function sanitizeRequest(data: any): any {
  if (!data) {
    return data;
  }

  if (Array.isArray(data)) {
    return data.map(item => sanitizeRequest(item));
  }

  if (typeof data === 'object') {
    const sanitizedObject: { [key: string]: any } = {};
    for (const key in data) {
      if (Object.prototype.hasOwnProperty.call(data, key)) {
        sanitizedObject[key] = sanitizeRequest(data[key]);
      }
    }
    return sanitizedObject;
  }

  if (typeof data === 'string') {
    return sanitize(data);
  }

  return data;
}

const fileSignatures: { [key: string]: string[] } = {
  'ffd8ffe0': ['jpg', 'jpeg'],
  '89504e47': ['png'],
  '25504446': ['pdf'],
  '504b0304': ['zip'],
};

export function isValidFileType(buffer: Buffer): boolean {
  const signature = buffer.toString('hex', 0, 4);
  for (const sig in fileSignatures) {
    if (signature.startsWith(sig)) {
      return true;
    }
  }
  return false;
}
