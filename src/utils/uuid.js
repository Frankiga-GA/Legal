/**
 * Generador de UUID compatible con entornos seguros (HTTPS/localhost)
 * y contextos no seguros (HTTP local o navegadores sin crypto.randomUUID).
 */
export const safeUUID = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try {
      return crypto.randomUUID();
    } catch {
      // Fallback si lanza excepción en contextos restringidos
    }
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

export default safeUUID;
