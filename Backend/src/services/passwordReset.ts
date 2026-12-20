import crypto from 'crypto';
import User from '../models/UserModel';

export const RESET_LINK_LIFETIME_MINUTES = 30;

const TOKEN_BYTES = 32;
const TOKEN_FORMAT = /^[0-9a-f]{64}$/;

// The token is 256 random bits, so a fast hash is enough.
const hashResetToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

// Also keeps query operators such as {"$ne": ""} out of the database query.
export const isResetTokenFormat = (token: unknown): token is string =>
  typeof token === 'string' && TOKEN_FORMAT.test(token);

export const createResetToken = async (userId: unknown): Promise<string> => {
  const token = crypto.randomBytes(TOKEN_BYTES).toString('hex');
  await User.updateOne(
    { _id: userId },
    {
      $set: {
        resetPasswordToken: hashResetToken(token),
        resetPasswordExpires: new Date(Date.now() + RESET_LINK_LIFETIME_MINUTES * 60 * 1000),
      },
    }
  );
  return token;
};

// One atomic update, so a link cannot be used twice, even at the same moment.
export const redeemResetToken = async (token: string, newPasswordHash: string): Promise<boolean> => {
  const user = await User.findOneAndUpdate(
    { resetPasswordToken: hashResetToken(token), resetPasswordExpires: { $gt: new Date() } },
    { $set: { password: newPasswordHash }, $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 } }
  );
  return user !== null;
};
