export function validWriteOrigin(requestUrl: string, origin: string | null, marker: string | null) {
  return marker === '1' && origin === new URL(requestUrl).origin;
}
