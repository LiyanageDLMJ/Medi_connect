import mongoose from 'mongoose';
import { getConfig } from './env';

const connectDB = async () => {
  await mongoose.connect(getConfig().mongoUri, { serverSelectionTimeoutMS: 5000 });
  console.log('MongoDB connected');
};

export default connectDB;
