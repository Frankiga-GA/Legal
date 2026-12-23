const MARKER = /\n\n\[lusti-pdf:([a-zA-Z0-9_-]+)\]$/;

const openDatabase = () => new Promise((resolve, reject) => {
  const request = indexedDB.open('lusti-chat-pdfs', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('files');
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function transaction(mode, operation) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', mode);
    const request = operation(tx.objectStore('files'));
    tx.oncomplete = () => { db.close(); resolve(request?.result); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('No se pudo guardar el PDF.')); };
  });
}

export const saveChatPdf = (owner, id, artifact) =>
  transaction('readwrite', (store) => store.put(artifact, owner + ':' + id));
export const loadChatPdf = (owner, id) =>
  transaction('readonly', (store) => store.get(owner + ':' + id));
export const removeChatPdf = (owner, id) =>
  transaction('readwrite', (store) => store.delete(owner + ':' + id));
export const pdfMessageMarker = (id) => '\n\n[lusti-pdf:' + id + ']';
export const parsePdfMessage = (content) => {
  const match = String(content || '').match(MARKER);
  return { content: match ? content.slice(0, match.index) : content, id: match?.[1] || null };
};
