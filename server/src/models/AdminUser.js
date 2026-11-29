import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';

export const ADMIN_ROLES = ['superadmin', 'admin'];
const BCRYPT_SALT_ROUNDS = 12;

const adminUserSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: [true, 'Username is required.'],
      unique: true,
      trim: true,
      lowercase: true,
      minlength: [3, 'Username must be at least 3 characters.'],
      maxlength: [60, 'Username cannot exceed 60 characters.'],
      match: [/^[a-z0-9_.-]+$/, 'Username may only contain letters, numbers, underscores, periods, and hyphens.'],
    },
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required.'],
      select: false,
    },
    role: {
      type: String,
      enum: {
        values: ADMIN_ROLES,
        message: 'Invalid admin role.',
      },
      default: 'admin',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    lastLoginIp: {
      type: String,
      default: null,
      maxlength: 64,
    },
  },
  {
    timestamps: true,
  },
);

adminUserSchema.statics.hashPassword = async function (plainPassword) {
  if (!plainPassword || typeof plainPassword !== 'string' || plainPassword.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }
  return bcrypt.hash(plainPassword, BCRYPT_SALT_ROUNDS);
};

adminUserSchema.methods.verifyPassword = async function (candidatePassword) {
  if (!candidatePassword || !this.passwordHash) {
    return false;
  }
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

const AdminUser = mongoose.model('AdminUser', adminUserSchema);
export default AdminUser;
