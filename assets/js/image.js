/* 头像图片处理：本地裁剪压缩后再上传，避免把几 MB 的原图塞进数据库
 * 产出 192×192、约 20~60KB 的 JPEG data URL，直接写进 profiles.avatar_url。 */

function toDataUrl(img, dim, quality) {
  const canvas = document.createElement('canvas');
  canvas.width = dim;
  canvas.height = dim;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  /* 画白底：PNG 的透明区域转 JPEG 后会变黑，先铺白底更好看 */
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, dim, dim);
  const side = Math.min(img.width, img.height);
  ctx.drawImage(
    img,
    (img.width - side) / 2, (img.height - side) / 2, side, side,
    0, 0, dim, dim
  );
  return canvas.toDataURL('image/jpeg', quality);
}

/** 把用户选的文件压成头像 data URL */
export function fileToAvatar(file, { size = 160, maxBytes = 60 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('没有选择图片'));
    if (!/^image\//i.test(file.type || '')) return reject(new Error('请选择图片文件（JPG / PNG / WebP / GIF）'));
    if (file.size > 8 * 1024 * 1024) return reject(new Error('图片超过 8MB，请先压缩或换一张'));

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      if (!img.width || !img.height) return reject(new Error('图片尺寸异常，换一张试试'));
      let dim = size;
      let quality = 0.88;
      let out = '';
      for (let i = 0; i < 6; i += 1) {
        try {
          out = toDataUrl(img, dim, quality);
        } catch (e) {
          return reject(new Error('图片处理失败，换一张试试'));
        }
        /* base64 的实际字节数约等于长度 × 0.75 */
        if (out.length * 0.75 <= maxBytes) break;
        dim = Math.max(96, Math.round(dim * 0.84));
        quality = Math.max(0.55, quality - 0.07);
      }
      resolve(out);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('这张图片无法读取，换一张试试'));
    };
    img.src = url;
  });
}
