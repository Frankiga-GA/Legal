/**
 * Extrae una imagen del evento `onPaste` del portapapeles como File con nombre.
 * Devuelve null si el portapapeles solo contiene texto u otros datos no imagen.
 */
export const extractImageFromClipboard = (event) => {
  const clipboard = event?.clipboardData;
  if (!clipboard) return null;

  const items = Array.from(clipboard.items || []);
  const imageItem = items.find(
    (item) => item.kind === 'file' && typeof item.type === 'string' && item.type.startsWith('image/')
  );

  let blob = imageItem ? imageItem.getAsFile() : null;
  if (!blob && clipboard.files?.length) {
    blob = Array.from(clipboard.files).find((f) => typeof f.type === 'string' && f.type.startsWith('image/')) || null;
  }
  if (!blob) return null;

  const rawExt = (blob.type || 'image/png').split('/')[1] || 'png';
  const ext = rawExt.toLowerCase().replace('jpeg', 'jpg').replace(/[^a-z0-9]/g, '') || 'png';
  const fileName = blob.name && blob.name !== 'image.png'
    ? blob.name
    : `captura_${Date.now()}.${ext}`;

  return new File([blob], fileName, { type: blob.type || 'image/png' });
};

export default extractImageFromClipboard;
