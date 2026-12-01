import mongoose from 'mongoose';

const policySchema = new mongoose.Schema({
  title: String,
  fileName: String,
  legacyFileUrl: String, // Old public URL kept only until its asset is confirmed destroyed (never exposed)
  fileUrl: String,   // Legacy public Cloudinary URL; unset once migrated to a private asset
  publicId: String,  // Private (authenticated) Cloudinary public_id
  deliveryType: { type: String, enum: ['upload', 'authenticated'] },
  resourceType: String,
  format: String,
  bytes: Number,
  category: { type: String, enum: ['policy', 'report'] },
  displayOnWeb: { type: Boolean, default: true },
  useInComplianceAgent: { type: Boolean, default: true },
  useInLoanAgent: { type: Boolean, default: true },
  uploadDate: { type: Date, default: Date.now }
});

export default mongoose.model('Policy', policySchema);
