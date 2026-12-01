/**
 * Encodes a browser `File` to a base64 string using fixed-size chunks so large binary
 * payloads never trigger call-stack overflow in `String.fromCharCode`.
 */
export async function readFileAsBase64Chunked(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
