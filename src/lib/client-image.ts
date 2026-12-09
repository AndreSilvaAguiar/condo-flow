"use client";

export const MAX_SERVER_ACTION_PAYLOAD_BYTES = 4 * 1024 * 1024; // 4 MB (seguro para limite 4.5 MB da Vercel)
const IMAGE_COMPRESS_THRESHOLD_BYTES = 900 * 1024; // Comprime imagens acima de 900 KB
const MAX_IMAGE_DIMENSION = 1600;

/**
 * Redimensiona/comprime imagens grandes no navegador antes de enviar via Server Action,
 * evitando estouro do limite de payload (4.5 MB na Vercel) em fotos de celular.
 * PDFs e imagens pequenas são retornados intactos.
 */
export async function prepareUploadFile(file: File): Promise<File> {
  if (
    !file.type.startsWith("image/") ||
    file.type === "image/gif" ||
    file.size <= IMAGE_COMPRESS_THRESHOLD_BYTES
  ) {
    return file;
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Falha ao carregar imagem para compressão."));
        el.src = objectUrl;
      });

      const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;

      ctx.drawImage(img, 0, 0, width, height);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.82)
      );
      if (!blob || blob.size >= file.size) return file;

      const baseName = file.name.replace(/\.[^.]+$/, "") || "imagem";
      return new File([blob], `${baseName}.jpg`, {
        type: "image/jpeg",
        lastModified: file.lastModified,
      });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return file;
  }
}

export async function prepareUploadFiles(files: File[]): Promise<File[]> {
  return Promise.all(files.map((f) => prepareUploadFile(f)));
}

export function validateTotalUploadPayload(files: File[]): string | null {
  const totalBytes = files.reduce((acc, f) => acc + f.size, 0);
  if (totalBytes > MAX_SERVER_ACTION_PAYLOAD_BYTES) {
    const totalMb = (totalBytes / (1024 * 1024)).toFixed(1);
    return `O total dos arquivos (${totalMb} MB) ultrapassa o limite de 4 MB por envio. Reduza o tamanho do arquivo ou envie menos arquivos por vez.`;
  }
  return null;
}
