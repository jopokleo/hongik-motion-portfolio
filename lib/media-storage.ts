export const chunkBytes = 32 * 1024;
const pageSize = 16;

export async function storeMedia(db: D1Database, id: string, bytes: Uint8Array,
  owner: string, name: string, mime: string) {
  const insert = db.prepare('INSERT INTO portfolio_image_chunks(media_id, part, bytes) VALUES (?, ?, ?)');
  const metadata = db.prepare('INSERT INTO portfolio_media(id,owner_id,name,mime,size,created_at) VALUES (?,?,?,?,?,?)')
    .bind(id, owner, name, mime, bytes.length, new Date().toISOString());
  try {
    for (let offset = 0; offset < bytes.length;) {
      const batch: D1PreparedStatement[] = [];
      while (offset < bytes.length && batch.length < pageSize) {
        batch.push(insert.bind(id, Math.floor(offset / chunkBytes), bytes.slice(offset, offset + chunkBytes).buffer));
        offset += chunkBytes;
      }
      // The media route becomes visible only after all bytes are stored.
      if (offset >= bytes.length) batch.push(metadata);
      await db.batch(batch);
    }
  } catch (error) {
    // Keep a completed write intact if its acknowledgement was lost.
    await db.prepare('DELETE FROM portfolio_image_chunks WHERE media_id=? AND NOT EXISTS (SELECT 1 FROM portfolio_media WHERE id=?)').bind(id,id).run();
    throw error;
  }
}

export async function readMedia(db: D1Database, id: string, size: number) {
  const out = new Uint8Array(size);
  let offset = 0, part = 0;
  // Read BLOB values directly. HEX() doubles the payload size and requires
  // an additional CPU-intensive hex-string decode for every image chunk.
  const query = db.prepare('SELECT part, bytes FROM portfolio_image_chunks WHERE media_id=? AND part>=? ORDER BY part LIMIT ?');
  while (offset < size) {
    const {results} = await query.bind(id, part, pageSize).all<{part:number; bytes:ArrayBuffer}>();
    if (!results.length) throw Error('Image is incomplete');
    for (const row of results) {
      const bytes = new Uint8Array(row.bytes);
      if (row.part !== part++ || bytes.length !== Math.min(chunkBytes, size-offset)) throw Error('Invalid image chunk');
      out.set(bytes,offset);
      offset += bytes.length;
    }
  }
  return out;
}
