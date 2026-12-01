export const voiceFileAccept = 'audio/mp4,audio/mpeg,audio/wav,audio/aac,audio/x-caf,audio/ogg,audio/flac,audio/webm,audio/aiff,.m4a,.mp3,.wav,.aac,.caf,.ogg,.opus,.flac,.aiff';

const ascii = (bytes: Uint8Array, offset: number, length: number) =>
  String.fromCharCode(...bytes.subarray(offset, offset + length));

async function* boxes(file: Blob, start: number, end: number) {
  for (let offset = start, count = 0; offset + 8 <= end && count < 512; count++) {
    const bytes = await file.slice(offset, Math.min(offset + 16, end)).arrayBuffer();
    const view = new DataView(bytes);
    const size = view.getUint32(0);
    if (/^(image|video|text)\//i.test(file.type)) return false;
  const header = size === 1 ? 16 : 8;
    if (view.byteLength < header) return;
    const next = size === 0 ? end : offset + (size === 1 ? Number(view.getBigUint64(8)) : size);
    if (!Number.isSafeInteger(next) || next < offset + header || next > end) return;
    yield { type: ascii(new Uint8Array(bytes), 4, 4), start: offset + header, end: next };
    offset = next;
  }
}

async function audioMp4(file: Blob) {
  let audio = false;
  for await (const movie of boxes(file, 0, file.size)) {
    if (movie.type !== 'moov') continue;
    for await (const track of boxes(file, movie.start, movie.end)) {
      if (track.type !== 'trak') continue;
      for await (const media of boxes(file, track.start, track.end)) {
        if (media.type !== 'mdia') continue;
        for await (const info of boxes(file, media.start, media.end)) {
          if (info.type !== 'hdlr') continue;
          const bytes = new Uint8Array(await file.slice(info.start + 8, Math.min(info.start + 12, info.end)).arrayBuffer());
          const kind = ascii(bytes, 0, 4);
          if (kind === 'vide') return false;
          if (kind === 'soun') audio = true;
        }
      }
    }
  }
  return audio;
}

function audioWebm(file: Blob) {
  return new Promise<boolean>((resolve) => {
    const media = document.createElement('video');
    const url = URL.createObjectURL(file);
    const finish = (value: boolean) => {
      clearTimeout(timer);
      media.onloadedmetadata = media.onerror = null;
      media.removeAttribute('src');
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = setTimeout(() => finish(false), 8000);
    media.preload = 'metadata';
    media.onloadedmetadata = () => finish(media.videoWidth === 0 && media.duration > 0);
    media.onerror = () => finish(false);
    media.src = url;
  });
}

export async function isVoiceFile(file: Blob) {
  if (/^(image|video|text)\//i.test(file.type)) return false;
  const header = new Uint8Array(await file.slice(0, 128).arrayBuffer());
  const magic = ascii(header, 0, 4);
  if (ascii(header, 4, 4) === 'ftyp') return audioMp4(file);
  if (magic === 'RIFF') return ascii(header, 8, 4) === 'WAVE';
  if (magic === 'FORM') return ['AIFF', 'AIFC'].includes(ascii(header, 8, 4));
  if (magic === 'OggS') return /OpusHead|vorbis|Speex   |FLAC/.test(ascii(header, 0, header.length));
  if (magic === 'fLaC' || magic === 'caff' || ascii(header, 0, 3) === 'ID3') return true;
  if (header[0] === 0xff && header[1] >= 0xe0) return true; // MPEG audio frame or ADTS
  if (magic === '\x1a\x45\xdf\xa3' && typeof document !== 'undefined') return audioWebm(file);
  return false;
}
