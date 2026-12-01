// Private governance documents (policy / financial report PDFs).
// Files live in Cloudinary as `authenticated` raw assets; the browser never receives a Cloudinary URL.
// The public site views them only through GET /api/policies/:id/file (server-side proxy).
import { createFetchFile, sniffMime, FILE_PROXY_TIMEOUT_MS } from './loanFiles.js';
import { createIntakeLimiter, isAllowedLoanRemoteUrl } from './loanIntake.js';

export const POLICY_PRIVATE_FOLDER = 'scm_policies_private';
export const POLICY_MAX_BYTES = 30 * 1024 * 1024;
export const POLICY_URL_TTL_SECONDS = 120;
export const POLICY_CATEGORIES = ['policy', 'report'];
const OBJECT_ID_RE = /^[a-f\d]{24}$/i;
const PDF_MIME = 'application/pdf';

export const isPrivatePolicy = policy => policy?.deliveryType === 'authenticated'
  && typeof policy.publicId === 'string' && policy.publicId.startsWith(`${POLICY_PRIVATE_FOLDER}/`) && !policy.publicId.includes('..');
export const isLegacyPolicy = policy => !isPrivatePolicy(policy) && isAllowedLoanRemoteUrl(policy?.fileUrl);
export const policySourceOf = policy => (isPrivatePolicy(policy) ? 'private' : isLegacyPolicy(policy) ? 'legacy' : null);
export const policyViewPath = id => `/api/policies/${encodeURIComponent(String(id))}/file`;
export const isPdfBuffer = buffer => sniffMime(buffer) === PDF_MIME;

const flag = value => value !== false;

// Public shape: nothing that identifies the storage object.
export function toPublicPolicy(policy) {
  return { _id: String(policy._id), title: policy.title || '', category: policy.category, uploadDate: policy.uploadDate, displayOnWeb: flag(policy.displayOnWeb), viewUrl: policyViewPath(policy._id) };
}

// Admin shape: management flags and the display name, still no Cloudinary URL / publicId.
export function toAdminPolicy(policy) {
  return {
    ...toPublicPolicy(policy), fileName: policy.fileName || '',
    useInComplianceAgent: flag(policy.useInComplianceAgent), useInLoanAgent: flag(policy.useInLoanAgent),
    isPrivate: isPrivatePolicy(policy), hasFile: policySourceOf(policy) !== null,
    needsMigration: isLegacyPolicy(policy), cleanupPending: Boolean(policy.legacyFileUrl),
  };
}

// Legacy asset parsed from its delivery URL. Raw ids keep their extension; image ids do not.
export function legacyAssetOf(fileUrl) {
  try {
    const match = /\/(raw|image)\/upload\/(?:v\d+\/)?(.+)$/.exec(new URL(fileUrl).pathname);
    return match ? { resourceType: match[1], publicId: decodeURIComponent(match[2]) } : null;
  } catch { return null; }
}
export const legacyPublicIdOf = fileUrl => legacyAssetOf(fileUrl)?.publicId || '';

export function privateDownloadUrl(cloudinary, policy, { now = new Date(), ttlSeconds = POLICY_URL_TTL_SECONDS } = {}) {
  // The format argument is deliberately '': raw uploads made from a stream have no extension in their public_id,
  // and private_download_url appends the format to it, which would point at a non-existent asset.
  return cloudinary.utils.private_download_url(policy.publicId, '', {
    resource_type: 'raw', type: 'authenticated', attachment: false, expires_at: Math.floor(now.getTime() / 1000) + ttlSeconds,
  });
}

// Bytes of a policy document, whichever storage generation it uses. Throws when it is not retrievable.
export function createPolicyFetcher({ cloudinary, http, fetchFile = createFetchFile(http), fetchLegacy, now = () => new Date() }) {
  return async function fetchPolicyBuffer(policy, { maxBytes = POLICY_MAX_BYTES } = {}) {
    const source = policySourceOf(policy);
    if (source === 'private') return fetchFile(privateDownloadUrl(cloudinary, policy, { now: now() }), { maxBytes, timeout: FILE_PROXY_TIMEOUT_MS });
    if (source === 'legacy') {
      if (fetchLegacy) {
        const buffer = Buffer.from(await fetchLegacy(policy.fileUrl, { maxBytes }));
        if (buffer.length > maxBytes) throw Object.assign(new Error('too large'), { code: 'ERR_FR_MAX_BODY_LENGTH_EXCEEDED' });
        return buffer;
      }
      return fetchFile(policy.fileUrl, { maxBytes, timeout: FILE_PROXY_TIMEOUT_MS });
    }
    throw Object.assign(new Error('no source'), { code: 'POLICY_NO_SOURCE' });
  };
}

const sizeError = error => error?.code === 'ERR_FR_MAX_BODY_LENGTH_EXCEEDED' || (error?.code === 'ERR_BAD_RESPONSE' && /maxContentLength/i.test(error?.message || ''));

const uploadPrivatePdf = (cloudinary, buffer) => new Promise((resolve, reject) => {
  const stream = cloudinary.uploader.upload_stream({ folder: POLICY_PRIVATE_FOLDER, resource_type: 'raw', type: 'authenticated' }, (error, result) => (error ? reject(error) : resolve(result)));
  stream.end(buffer);
});

// Removes a stored asset; returns true when Cloudinary confirmed it (or it was already gone).
// `invalidate` purges the CDN copy so a removed public file stops resolving.
export async function destroyPolicyAsset(cloudinary, policy) {
  if (isPrivatePolicy(policy)) {
    const result = await cloudinary.uploader.destroy(policy.publicId, { resource_type: 'raw', type: 'authenticated', invalidate: true });
    return result?.result === 'ok' || result?.result === 'not found';
  }
  const asset = legacyAssetOf(policy?.fileUrl);
  if (!asset) return false;
  const candidates = [asset.publicId];
  const dot = asset.publicId.lastIndexOf('.');
  if (asset.resourceType === 'raw' && dot > 0) candidates.push(asset.publicId.slice(0, dot));
  let allMissing = true;
  for (const id of candidates) {
    const result = await cloudinary.uploader.destroy(id, { resource_type: asset.resourceType, type: 'upload', invalidate: true });
    if (result?.result === 'ok') return true;
    if (result?.result !== 'not found') allMissing = false;
  }
  return allMissing; // already gone counts as cleaned up
}

export function registerPolicyRoutes({
  app, multer, Policy, cloudinary, http, authenticateUser, requireAdmin, isAdminRequest,
  fetchLegacy, fetchFile = createFetchFile(http), now = () => new Date(), logger = console,
  limiter = createIntakeLimiter({ max: 120 }), maxBytes = POLICY_MAX_BYTES, maxConcurrent = 4,
}) {
  let inflight = 0;
  let migrating = false;
  const fetchPolicyBuffer = createPolicyFetcher({ cloudinary, http, fetchFile, fetchLegacy, now });
  const adminOf = async req => { try { return Boolean(await isAdminRequest(req)); } catch { return false; } };
  const fail = (res, error, message = 'Алдаа гарлаа. Дахин оролдоно уу.') => {
    logger.error?.(`[policies] ${error?.code || error?.name || 'Error'}`);
    return res.status(500).json({ message });
  };
  const parseUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxBytes, files: 1, fields: 8, fieldSize: 2000, parts: 12 } }).single('file');
  const handleUpload = (req, res, next) => parseUpload(req, res, error => {
    if (!error) return next();
    return res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ message: error.code === 'LIMIT_FILE_SIZE' ? 'Файл хэт том байна (дээд хэмжээ 30MB).' : 'Файл хүлээн авч чадсангүй.' });
  });

  const listPolicies = forceAdmin => async (req, res) => {
    try {
      const admin = forceAdmin || await adminOf(req);
      const filter = {};
      if (typeof req.query.category === 'string' && POLICY_CATEGORIES.includes(req.query.category)) filter.category = req.query.category;
      if (!admin || String(req.query.displayOnWeb || '').toLowerCase() === 'true') filter.displayOnWeb = { $ne: false };
      if (String(req.query.useInComplianceAgent || '').toLowerCase() === 'true') filter.useInComplianceAgent = { $ne: false };
      if (String(req.query.useInLoanAgent || '').toLowerCase() === 'true') filter.useInLoanAgent = { $ne: false };
      const policies = await Policy.find(filter).sort({ uploadDate: -1 });
      res.set('Cache-Control', 'private, no-store');
      // Documents without a retrievable source are never advertised publicly.
      return res.json(admin ? policies.map(toAdminPolicy) : policies.filter(p => policySourceOf(p)).map(toPublicPolicy));
    } catch (error) { return fail(res, error, 'Баримтын жагсаалтыг ачаалж чадсангүй.'); }
  };
  app.get('/api/policies', listPolicies(false));
  // Admin-only listing: an expired token surfaces as 401 instead of silently degrading to the public view.
  app.get('/api/policies/admin', authenticateUser, requireAdmin, listPolicies(true));

  app.get('/api/policies/:id/file', limiter, async (req, res) => {
    try {
      const id = String(req.params.id || '');
      if (!OBJECT_ID_RE.test(id)) return res.status(400).json({ message: 'Баримтын ID буруу байна.' });
      const policy = await Policy.findById(id);
      const visible = policy && (policy.displayOnWeb !== false || await adminOf(req));
      if (!visible) return res.status(404).json({ message: 'Файл олдсонгүй.' });
      if (!policySourceOf(policy)) return res.status(404).json({ message: 'Файл олдсонгүй.' });
      if (inflight >= maxConcurrent) {
        res.set('Retry-After', '5');
        return res.status(503).json({ message: 'Сервер завгүй байна. Түр хүлээгээд дахин оролдоно уу.' });
      }
      let buffer;
      inflight += 1;
      try { buffer = await fetchPolicyBuffer(policy, { maxBytes }); } catch (error) {
        if (sizeError(error)) return res.status(413).json({ message: 'Файл хэт том байна.' });
        logger.error?.(`[policies] fetch failed id=${id} code=${error?.code || error?.name || 'Error'}`);
        return res.status(502).json({ message: 'Файлыг татаж чадсангүй. Дахин оролдоно уу.' });
      } finally { inflight -= 1; }
      if (!buffer || buffer.length === 0) return res.status(404).json({ message: 'Файл олдсонгүй.' });
      if (!isPdfBuffer(buffer)) return res.status(415).json({ message: 'Файлын төрөл дэмжигдэхгүй байна.' });
      res.set({
        'Content-Type': PDF_MIME, 'Content-Disposition': 'inline', 'Content-Length': String(buffer.length),
        'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store',
        'Content-Security-Policy': "default-src 'none'; sandbox", 'Access-Control-Expose-Headers': 'Content-Disposition, Content-Type',
      });
      return res.status(200).send(buffer);
    } catch (error) { return fail(res, error, 'Файлыг нээхэд алдаа гарлаа.'); }
  });

  app.post('/api/policies', authenticateUser, requireAdmin, handleUpload, async (req, res) => {
    let uploaded = null;
    try {
      const file = req.file;
      const category = req.body?.category;
      if (!file?.buffer?.length) return res.status(400).json({ message: 'PDF файл сонгоно уу.' });
      if (!POLICY_CATEGORIES.includes(category)) return res.status(400).json({ message: 'Ангилал буруу байна.' });
      if (!isPdfBuffer(file.buffer)) return res.status(400).json({ message: 'Зөвхөн PDF файл оруулна уу.' });
      uploaded = await uploadPrivatePdf(cloudinary, file.buffer);
      const policy = new Policy({
        title: typeof req.body.title === 'string' ? req.body.title.slice(0, 300) : '', category,
        fileName: String(file.originalname || 'document.pdf').slice(0, 200),
        publicId: uploaded.public_id, deliveryType: 'authenticated', resourceType: 'raw', format: 'pdf', bytes: file.buffer.length,
        displayOnWeb: req.body.displayOnWeb !== 'false',
        useInComplianceAgent: req.body.useInComplianceAgent !== 'false',
        useInLoanAgent: req.body.useInLoanAgent !== 'false',
      });
      await policy.save();
      return res.json(toAdminPolicy(policy));
    } catch (error) {
      if (uploaded?.public_id) { try { await cloudinary.uploader.destroy(uploaded.public_id, { resource_type: 'raw', type: 'authenticated', invalidate: true }); } catch { /* best effort */ } }
      return fail(res, error, 'Файл хадгалахад алдаа гарлаа.');
    }
  });

  app.patch('/api/policies/:id', authenticateUser, requireAdmin, async (req, res) => {
    try {
      if (!OBJECT_ID_RE.test(String(req.params.id || ''))) return res.status(400).json({ message: 'Баримтын ID буруу байна.' });
      const updates = {};
      if (typeof req.body?.title === 'string') updates.title = req.body.title.slice(0, 300);
      for (const key of ['displayOnWeb', 'useInComplianceAgent', 'useInLoanAgent']) {
        if (typeof req.body?.[key] === 'boolean') updates[key] = req.body[key];
      }
      const policy = await Policy.findByIdAndUpdate(req.params.id, updates, { new: true });
      if (!policy) return res.status(404).json({ message: 'Файл олдсонгүй' });
      return res.json(toAdminPolicy(policy));
    } catch (error) { return fail(res, error, 'Засахад алдаа гарлаа.'); }
  });

  app.delete('/api/policies/:id', authenticateUser, requireAdmin, async (req, res) => {
    try {
      if (!OBJECT_ID_RE.test(String(req.params.id || ''))) return res.status(400).json({ message: 'Баримтын ID буруу байна.' });
      const policy = await Policy.findById(req.params.id);
      if (!policy) return res.status(404).json({ message: 'Файл олдсонгүй' });
      try { await destroyPolicyAsset(cloudinary, policy); } catch { /* storage failure must not block the DB delete */ }
      await Policy.findByIdAndDelete(req.params.id);
      return res.json({ message: 'Файл амжилттай устлаа' });
    } catch (error) { return fail(res, error, 'Устгахад алдаа гарлаа.'); }
  });

  // Moves legacy public files into the private folder. The old asset is destroyed only after the DB points at the
  // new one; the old URL is kept in legacyFileUrl (never returned by any API) until that destroy is confirmed,
  // so a failed cleanup can be retried by re-running the migration.
  app.post('/api/policies/migrate-private', authenticateUser, requireAdmin, async (_req, res) => {
    if (migrating) return res.status(409).json({ message: 'Аль хэдийн ажиллаж байна' });
    migrating = true;
    const result = { migrated: 0, failed: [], skipped: 0, cleanupFailed: [] };
    const cleanup = async (id, policyId, url) => {
      try {
        if (await destroyPolicyAsset(cloudinary, { fileUrl: url })) {
          await Policy.updateOne({ _id: policyId }, { $unset: { legacyFileUrl: 1 } });
          return true;
        }
      } catch { /* reported below */ }
      logger.error?.(`[policies] legacy cleanup pending id=${id}`);
      result.cleanupFailed.push(id);
      return false;
    };
    try {
      // Retry cleanup for docs that are already private but still reference their old public asset.
      const pending = await Policy.find({ deliveryType: 'authenticated', legacyFileUrl: { $exists: true, $ne: '' } });
      for (const policy of pending) await cleanup(String(policy._id), policy._id, policy.legacyFileUrl);
      const policies = await Policy.find({ deliveryType: { $ne: 'authenticated' } });
      for (const policy of policies) {
        const id = String(policy._id);
        if (isPrivatePolicy(policy) || !isLegacyPolicy(policy)) { result.skipped += 1; continue; }
        let uploaded = null;
        try {
          const buffer = await fetchPolicyBuffer(policy, { maxBytes });
          if (!buffer?.length || !isPdfBuffer(buffer)) { result.failed.push({ id, reason: 'PDF биш файл' }); continue; }
          uploaded = await uploadPrivatePdf(cloudinary, buffer);
          const update = await Policy.updateOne(
            { _id: policy._id, deliveryType: { $ne: 'authenticated' } },
            { $set: { publicId: uploaded.public_id, deliveryType: 'authenticated', resourceType: 'raw', format: 'pdf', bytes: buffer.length, legacyFileUrl: policy.fileUrl }, $unset: { fileUrl: 1 } },
          );
          if (update?.matchedCount === 0 || update?.modifiedCount === 0) throw Object.assign(new Error('not updated'), { code: 'POLICY_NOT_UPDATED' });
          result.migrated += 1;
        } catch (error) {
          if (uploaded?.public_id) { try { await cloudinary.uploader.destroy(uploaded.public_id, { resource_type: 'raw', type: 'authenticated', invalidate: true }); } catch { /* best effort */ } }
          logger.error?.(`[policies] migrate failed id=${id} code=${error?.code || error?.name || 'Error'}`);
          result.failed.push({ id, reason: 'Шилжүүлж чадсангүй' });
          continue;
        }
        await cleanup(id, policy._id, policy.fileUrl);
      }
      return res.json(result);
    } catch (error) { return fail(res, error, 'Шилжүүлэхэд алдаа гарлаа.'); } finally { migrating = false; }
  });
}
