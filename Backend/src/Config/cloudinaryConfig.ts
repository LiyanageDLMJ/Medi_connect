import { v2 as cloudinary } from 'cloudinary';
import { getConfig } from './env';

const { cloudName, apiKey, apiSecret } = getConfig().cloudinary;

cloudinary.config({
  cloud_name: cloudName,
  api_key: apiKey,
  api_secret: apiSecret,
  secure: true,
});

export default cloudinary;
