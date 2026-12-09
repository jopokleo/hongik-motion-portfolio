'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

type Media = {id: string; size: number; mime: string};
export default function MigrationBackup({disabled}: {disabled: boolean}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function download() {
    setBusy(true);
    try {
      const { Zip, ZipPassThrough, strToU8 } = await import('fflate');
      const read = async () => {
        const response = await fetch('/api/admin/migration', {cache: 'no-store'});
        if (!response.ok) throw Error('백업 정보를 읽지 못했습니다. 관리자 로그인을 확인해 주세요.');
        return await response.json() as {revision: number; media: Media[]};
      };
      const snapshot = await read();
      const parts: Blob[] = [];
      const archive = new Zip((error, chunk) => {
        if (error) throw error;
        parts.push(new Blob([new Uint8Array(chunk)]));
      });
      const add = (name: string, bytes: Uint8Array) => {
        const entry = new ZipPassThrough(name);
        archive.add(entry);
        entry.push(bytes, true);
      };
      add('portfolio-backup.json', strToU8(JSON.stringify(snapshot)));
      const manifest = [];
      for (const item of snapshot.media as Media[]) {
        setMessage('이미지 ' + (manifest.length + 1) + ' / ' + snapshot.media.length);
        const res = await fetch('/api/admin/media/' + encodeURIComponent(item.id), {cache: 'no-store'});
        const bytes = await res.arrayBuffer();
        if (!res.ok || res.headers.get('content-type') !== item.mime || bytes.byteLength !== item.size) throw Error('이미지 백업 실패 · ' + item.id);
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        manifest.push({...item, sha256: Array.from(hash, x => x.toString(16).padStart(2, '0')).join('')});
        add('media/' + item.id, new Uint8Array(bytes));
      }
      const check = await read();
      if (check.revision !== snapshot.revision || JSON.stringify(check.media) !== JSON.stringify(snapshot.media)) throw Error('백업 중 내용이 바뀌었습니다. 다시 내려받아 주세요.');
      add('media.json', strToU8(JSON.stringify(manifest)));
      archive.end();
      const blob = new Blob(parts, {type: 'application/zip'});
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'portfolio-backup-r' + snapshot.revision + '.zip';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setMessage('백업 ZIP을 생성했습니다.');
    } catch (error) { setMessage(error instanceof Error ? error.message : '백업에 실패했습니다.'); }
    finally { setBusy(false); }
  }
  return <div><Button type="button" variant="outline" disabled={disabled || busy} onClick={download}>이전용 백업 ZIP</Button><small role="status">{message}</small></div>;
}
