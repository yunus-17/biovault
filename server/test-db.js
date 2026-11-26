
import 'dotenv/config';
import mongoose from 'mongoose';

async function testConnection() {
    try {
        console.log('Connecting to MongoDB Atlas...');

        if (!process.env.MONGODB_URI) {
            throw new Error('MONGODB_URI is missing. Check server/.env');
        }

        await mongoose.connect(process.env.MONGODB_URI, {
            serverSelectionTimeoutMS: 10000
        });

        console.log('SUCCESS: Connected to MongoDB Atlas!');
        console.log('Database:', mongoose.connection.name);

    } catch (error) {
        console.error('CONNECTION FAILED:', error.message);
    } finally {
        await mongoose.disconnect();
    }
}

testConnection();
