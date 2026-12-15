import { mkdirSync, existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';

const DATA_URL_RE = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/;

function safeId(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '');
}

function readManifest(manifestPath) {
  if (!existsSync(manifestPath)) return [];
  try {
    const parsed = JSON.parse(readFileSync(manifestPath, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeDataUrlFile(dir, baseName, dataUrl) {
  const m = DATA_URL_RE.exec(dataUrl || '');
  if (!m) return null;
  const extRaw = m[1].toLowerCase().replace('jpeg', 'jpg').replace('svg+xml', 'svg');
  const ext = /^[a-z0-9]{1,5}$/.test(extRaw) ? extRaw : 'png';
  const fileName = `${baseName}.${ext}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, fileName), Buffer.from(m[2], 'base64'));
  return `/catalog/uploads/${fileName}`;
}

function readJsonBody(req) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (e) {
        rejectBody(e);
      }
    });
    req.on('error', rejectBody);
  });
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readPlacements(placementsPath) {
  const empty = { overrides: {}, updatedAt: {} };
  if (!existsSync(placementsPath)) return empty;
  try {
    const parsed = JSON.parse(readFileSync(placementsPath, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return empty;
    return {
      overrides: parsed.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {},
      updatedAt: parsed.updatedAt && typeof parsed.updatedAt === 'object' ? parsed.updatedAt : {},
      ...(parsed.options && typeof parsed.options === 'object' ? { options: parsed.options } : {}),
      ...(typeof parsed.optionsUpdatedAt === 'number' ? { optionsUpdatedAt: parsed.optionsUpdatedAt } : {}),
    };
  } catch {
    return empty;
  }
}

/** Vite dev middleware that persists user-uploaded jewellery cutouts and saved placement adjustments in public/. */
export function uploadStoragePlugin() {
  return {
    name: 'dikshi-upload-storage',
    configureServer(server) {
      const publicDir = resolve(server.config.root, 'public');
      const uploadDir = join(publicDir, 'catalog', 'uploads');
      const manifestPath = join(publicDir, 'uploads-manifest.json');
      const placementsPath = join(publicDir, 'placement-overrides.json');

      server.middlewares.use('/api/placements', async (req, res, next) => {
        const url = (req.url || '/').split('?')[0];

        if (req.method === 'GET' && (url === '/' || url === '')) {
          return sendJson(res, 200, readPlacements(placementsPath));
        }

        if (req.method === 'POST' && (url === '/' || url === '')) {
          try {
            const body = await readJsonBody(req);
            const current = readPlacements(placementsPath);
            const now = Date.now();

            if (body && typeof body.id === 'string' && body.placement && typeof body.placement === 'object') {
              const id = safeId(body.id);
              if (!id) return sendJson(res, 400, { error: 'Invalid item id' });
              current.overrides[id] = body.placement;
              current.updatedAt[id] = typeof body.updatedAt === 'number' ? body.updatedAt : now;
            }

            if (body && typeof body.resetId === 'string') {
              const id = safeId(body.resetId);
              if (id) {
                delete current.overrides[id];
                current.updatedAt[id] = typeof body.updatedAt === 'number' ? body.updatedAt : now;
              }
            }

            if (body && body.options && typeof body.options === 'object') {
              current.options = body.options;
              current.optionsUpdatedAt = typeof body.optionsUpdatedAt === 'number' ? body.optionsUpdatedAt : now;
            }

            mkdirSync(publicDir, { recursive: true });
            writeFileSync(placementsPath, JSON.stringify(current, null, 2));
            return sendJson(res, 200, { ok: true, data: current });
          } catch (e) {
            return sendJson(res, 500, { error: e?.message || 'Could not save placement' });
          }
        }

        if (req.method === 'DELETE' && url.length > 1) {
          const id = safeId(decodeURIComponent(url.slice(1)));
          if (!id) return sendJson(res, 400, { error: 'Invalid item id' });
          const current = readPlacements(placementsPath);
          delete current.overrides[id];
          current.updatedAt[id] = Date.now();
          mkdirSync(publicDir, { recursive: true });
          writeFileSync(placementsPath, JSON.stringify(current, null, 2));
          return sendJson(res, 200, { ok: true });
        }

        next();
      });

      server.middlewares.use('/api/uploads', async (req, res, next) => {
        const url = (req.url || '/').split('?')[0];

        if (req.method === 'GET' && (url === '/' || url === '')) {
          return sendJson(res, 200, readManifest(manifestPath));
        }

        if (req.method === 'POST' && (url === '/' || url === '')) {
          try {
            const item = await readJsonBody(req);
            const id = safeId(item?.id);
            if (!id) return sendJson(res, 400, { error: 'Invalid upload id' });

            const savedImage =
              typeof item.image === 'string' && item.image.startsWith('data:image/')
                ? writeDataUrlFile(uploadDir, id, item.image)
                : item.image;

            let uploadMeta = item.upload;
            if (uploadMeta && typeof uploadMeta.source === 'string' && uploadMeta.source.startsWith('data:image/')) {
              const savedSrc = writeDataUrlFile(uploadDir, `${id}-source`, uploadMeta.source);
              if (savedSrc) uploadMeta = { ...uploadMeta, source: savedSrc };
            }

            const persisted = {
              ...item,
              id,
              image: savedImage || item.image,
              ...(uploadMeta ? { upload: uploadMeta } : {}),
            };

            const existing = readManifest(manifestPath).filter((x) => x.id !== id);
            mkdirSync(publicDir, { recursive: true });
            writeFileSync(manifestPath, JSON.stringify([persisted, ...existing], null, 2));
            return sendJson(res, 200, { ok: true, item: persisted });
          } catch (e) {
            return sendJson(res, 500, { error: e?.message || 'Could not save upload' });
          }
        }

        if (req.method === 'DELETE' && url.length > 1) {
          const id = safeId(decodeURIComponent(url.slice(1)));
          if (!id) return sendJson(res, 400, { error: 'Invalid upload id' });
          const nextItems = readManifest(manifestPath).filter((x) => x.id !== id);
          mkdirSync(publicDir, { recursive: true });
          writeFileSync(manifestPath, JSON.stringify(nextItems, null, 2));
          for (const candidate of [`${id}.png`, `${id}-source.png`, `${id}-source.jpg`, `${id}-source.webp`]) {
            const fp = join(uploadDir, candidate);
            if (existsSync(fp)) {
              try { unlinkSync(fp); } catch { /* ignore */ }
            }
          }
          return sendJson(res, 200, { ok: true });
        }

        next();
      });
    },
  };
}
