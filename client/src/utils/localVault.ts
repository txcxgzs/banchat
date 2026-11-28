const DB_NAME = 'banchat_local_vault';
const DB_VERSION = 1;
const STORE_IMAGES = 'images';
const STORE_CONVOS = 'conversations';

export type LocalImageRecord = {
  taskId: string;
  prompt: string;
  negativePrompt?: string;
  style?: string;
  modelId: string;
  size: string;
  quality: string;
  count: number;
  creditsCost: number;
  hasReferenceImage?: boolean;
  images: { url: string; revisedPrompt?: string | null; sizeBytes?: number }[];
  sizeBytes: number;
  createdAt: string;
  savedAt: string;
};

export type LocalMessageRecord = {
  messageId: string;
  sender?: string;
  text: string;
  isCreatedByUser: boolean;
  model?: string | null;
  tokenCount?: number | null;
  createdAt?: string;
};

export type LocalConversationRecord = {
  conversationId: string;
  title: string;
  model?: string;
  endpoint?: string;
  updatedAt: string;
  savedAt: string;
  messages: LocalMessageRecord[];
};

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('当前浏览器不支持 IndexedDB 本地存储'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_IMAGES)) {
        const imgStore = db.createObjectStore(STORE_IMAGES, { keyPath: 'taskId' });
        imgStore.createIndex('savedAt', 'savedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_CONVOS)) {
        const convoStore = db.createObjectStore(STORE_CONVOS, { keyPath: 'conversationId' });
        convoStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('打开本地档案库失败'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB 事务失败'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB 事务已中止'));
  });
}

export async function saveLocalImageTask(record: LocalImageRecord): Promise<void> {
  const db = await openVaultDb();
  const tx = db.transaction(STORE_IMAGES, 'readwrite');
  tx.objectStore(STORE_IMAGES).put({
    ...record,
    savedAt: record.savedAt || new Date().toISOString(),
  });
  await txDone(tx);
  db.close();
}

export async function listLocalImageTasks(): Promise<LocalImageRecord[]> {
  try {
    const db = await openVaultDb();
    const tx = db.transaction(STORE_IMAGES, 'readonly');
    const req = tx.objectStore(STORE_IMAGES).getAll();
    const items = await new Promise<LocalImageRecord[]>((resolve, reject) => {
      req.onsuccess = () => resolve((req.result as LocalImageRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort(
      (a, b) => new Date(b.createdAt || b.savedAt).getTime() - new Date(a.createdAt || a.savedAt).getTime(),
    );
  } catch {
    return [];
  }
}

export async function deleteLocalImageTask(taskId: string): Promise<void> {
  const db = await openVaultDb();
  const tx = db.transaction(STORE_IMAGES, 'readwrite');
  tx.objectStore(STORE_IMAGES).delete(taskId);
  await txDone(tx);
  db.close();
}

export async function getLocalImageStats(): Promise<{ count: number; totalBytes: number }> {
  const items = await listLocalImageTasks();
  return {
    count: items.length,
    totalBytes: items.reduce((sum, item) => sum + Number(item.sizeBytes || 0), 0),
  };
}

export async function saveLocalConversationsBulk(records: LocalConversationRecord[]): Promise<number> {
  if (!records.length) return 0;
  const db = await openVaultDb();
  const tx = db.transaction(STORE_CONVOS, 'readwrite');
  const store = tx.objectStore(STORE_CONVOS);
  const now = new Date().toISOString();
  for (const r of records) {
    if (!r.conversationId) continue;
    store.put({
      ...r,
      savedAt: r.savedAt || now,
    });
  }
  await txDone(tx);
  db.close();
  return records.length;
}

export async function listLocalConversations(): Promise<LocalConversationRecord[]> {
  try {
    const db = await openVaultDb();
    const tx = db.transaction(STORE_CONVOS, 'readonly');
    const req = tx.objectStore(STORE_CONVOS).getAll();
    const items = await new Promise<LocalConversationRecord[]>((resolve, reject) => {
      req.onsuccess = () => resolve((req.result as LocalConversationRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort(
      (a, b) => new Date(b.updatedAt || b.savedAt).getTime() - new Date(a.updatedAt || a.savedAt).getTime(),
    );
  } catch {
    return [];
  }
}

export async function deleteLocalConversation(conversationId: string): Promise<void> {
  const db = await openVaultDb();
  const tx = db.transaction(STORE_CONVOS, 'readwrite');
  tx.objectStore(STORE_CONVOS).delete(conversationId);
  await txDone(tx);
  db.close();
}

export async function exportVaultBackup(): Promise<{
  version: number;
  exportedAt: string;
  images: LocalImageRecord[];
  conversations: LocalConversationRecord[];
}> {
  const [images, conversations] = await Promise.all([
    listLocalImageTasks(),
    listLocalConversations(),
  ]);
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    images,
    conversations,
  };
}

export async function importVaultBackup(payload: {
  images?: LocalImageRecord[];
  conversations?: LocalConversationRecord[];
}): Promise<{ imagesCount: number; conversationsCount: number }> {
  let imagesCount = 0;
  let conversationsCount = 0;
  if (Array.isArray(payload?.images)) {
    for (const img of payload.images) {
      if (img?.taskId) {
        await saveLocalImageTask(img);
        imagesCount += 1;
      }
    }
  }
  if (Array.isArray(payload?.conversations)) {
    conversationsCount = await saveLocalConversationsBulk(payload.conversations);
  }
  return { imagesCount, conversationsCount };
}
