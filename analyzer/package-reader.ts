/** Reads extension packages (CRX3 or plain ZIP) without running anything. */

export type PackageFiles = Map<string, Uint8Array>;

export interface ExtensionPackage {
  files: PackageFiles;
  // The ID the package was signed for; null for a plain ZIP.
  id: string | null;
}

// Packages come from the people we suspect, so bound what they can unpack to.
const MAX_FILE_BYTES = 64 * 1024 * 1024;
const MAX_TOTAL_BYTES = 512 * 1024 * 1024;

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;

export async function readPackage(bytes: Uint8Array): Promise<ExtensionPackage> {
  const isCrx = new TextDecoder().decode(bytes.subarray(0, 4)) === "Cr24";
  if (!isCrx) return { files: await unzip(bytes), id: null };

  const view = viewOf(bytes);
  const version = view.getUint32(4, true);
  if (version !== 3) throw new Error(`Unsupported CRX version ${version}`);
  const headerEnd = 12 + view.getUint32(8, true);
  return {
    files: await unzip(bytes.subarray(headerEnd)),
    id: readCrxId(bytes.subarray(12, headerEnd)),
  };
}

/** CrxFileHeader.signed_header_data (10000) → SignedData.crx_id (1). */
function readCrxId(header: Uint8Array): string {
  const signedData = protobufField(header, 10000);
  const id = signedData && protobufField(signedData, 1);
  if (id?.length !== 16) throw new Error("CRX header has no extension ID");
  // Chrome writes IDs in hexadecimal with the digits a to p.
  return [...id]
    .flatMap((byte) => [byte >> 4, byte & 15])
    .map((digit) => String.fromCharCode(97 + digit))
    .join("");
}

/** The first length-delimited field with this number, or null. */
function protobufField(data: Uint8Array, wanted: number): Uint8Array | null {
  let offset = 0;
  const varint = (): number => {
    let value = 0;
    for (let shift = 0; shift < 35; shift += 7) {
      const byte = data[offset++];
      if (byte === undefined) throw new Error("Truncated CRX header");
      value += (byte & 127) * 2 ** shift;
      if (byte < 128) return value;
    }
    throw new Error("Malformed CRX header");
  };
  while (offset < data.length) {
    const tag = varint();
    if ((tag & 7) !== 2) throw new Error("Unexpected field in CRX header");
    const length = varint();
    if (tag >>> 3 === wanted) return data.subarray(offset, offset + length);
    offset += length;
  }
  return null;
}

async function unzip(zip: Uint8Array): Promise<PackageFiles> {
  const view = viewOf(zip);
  let end = zip.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== END_OF_DIRECTORY) end--;
  if (end < 0) throw new Error("Not a ZIP archive");

  const files: PackageFiles = new Map();
  let entry = view.getUint32(end + 16, true);
  let total = 0;
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    if (view.getUint32(entry, true) !== DIRECTORY_ENTRY) {
      throw new Error("Corrupt ZIP directory");
    }
    const method = view.getUint16(entry + 10, true);
    const compressedSize = view.getUint32(entry + 20, true);
    const nameLength = view.getUint16(entry + 28, true);
    const local = view.getUint32(entry + 42, true);
    const name = new TextDecoder().decode(
      zip.subarray(entry + 46, entry + 46 + nameLength)
    );
    entry +=
      46 +
      nameLength +
      view.getUint16(entry + 30, true) +
      view.getUint16(entry + 32, true);
    if (name.endsWith("/")) continue;

    const start =
      local +
      30 +
      view.getUint16(local + 26, true) +
      view.getUint16(local + 28, true);
    const data = zip.subarray(start, start + compressedSize);
    if (method !== 0 && method !== 8) {
      throw new Error(`Unsupported ZIP compression ${method} in ${name}`);
    }
    const content = method === 0 ? data : await inflate(data, name);
    total += content.length;
    if (total > MAX_TOTAL_BYTES) throw new Error("Package unpacks too large");
    files.set(name, content);
  }
  return files;
}

async function inflate(data: Uint8Array, name: string): Promise<Uint8Array> {
  const stream = new Blob([data as Uint8Array<ArrayBuffer>])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_FILE_BYTES) throw new Error(`${name} unpacks too large`);
    chunks.push(value);
  }
  const content = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    content.set(chunk, offset);
    offset += chunk.length;
  }
  return content;
}

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
