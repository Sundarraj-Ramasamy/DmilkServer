import 'dotenv/config';
import bcrypt from 'bcryptjs';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { authRouter } from './routes/auth.js';
import { dashboardRouter } from './routes/dashboard.js';
import { entriesRouter } from './routes/entries.js';
import { reportsRouter } from './routes/reports.js';
import { shopsRouter } from './routes/shops.js';
import { requireAuth } from './middleware/auth.js';
import { Admin } from './models/Admin.js';
import { Shop } from './models/Shop.js';
import { todayLocal } from './utils/date.js';
const app = express();
const port = Number(process.env.PORT ?? 4000);
const allowedOrigins = (process.env.CLIENT_ORIGIN ?? 'http://localhost:5173,http://localhost:5174')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
app.use(helmet());
app.use(cors({
    origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
            callback(null, true);
            return;
        }
        callback(new Error('This origin is not allowed to access the MilkRoute API.'));
    },
}));
app.use(express.json({ limit: '100kb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30 }), authRouter);
app.get('/api/health', (_req, res) => res.json({ status: 'ok', date: todayLocal() }));
app.use('/api', requireAuth);
app.use('/api/shops', shopsRouter);
app.use('/api/entries', entriesRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/reports', reportsRouter);
app.use((error, _req, res, _next) => {
    if (error instanceof mongoose.Error.ValidationError || error instanceof mongoose.Error.CastError) {
        res.status(400).json({ message: 'Some saved values are invalid. Please check the form and try again.' });
        return;
    }
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) {
        res.status(409).json({ message: 'A record with these details already exists.' });
        return;
    }
    console.error('API request failed:', error);
    res.status(500).json({ message: 'The request could not be completed. Please try again.' });
});
function requiredEnvironment(name) {
    const value = process.env[name]?.trim();
    if (!value)
        throw new Error(`Set ${name} in server/.env before starting the API.`);
    return value;
}
async function seedInitialData() {
    const email = requiredEnvironment('ADMIN_EMAIL').toLowerCase();
    const password = requiredEnvironment('ADMIN_PASSWORD');
    if (password.length < 12)
        throw new Error('ADMIN_PASSWORD must contain at least 12 characters.');
    if (!await Admin.exists({ email })) {
        await Admin.create({ email, passwordHash: await bcrypt.hash(password, 12) });
        console.log(`Created initial administrator account for ${email}`);
    }
    if (await Shop.countDocuments() === 0) {
        await Shop.insertMany([
            { name: 'Aavin New Tup', route: 'Town route', creditLimit: 5000, rates: { fcmRate: 63, tonedCurdRate: 65, dtcCurdRate: 60, pack10Rate: 8.5, fcm500Rate: 34 } },
            { name: 'Cotton Blossom', route: 'Town route', creditLimit: 8000, rates: { fcmRate: 65, tonedCurdRate: 65, dtcCurdRate: 60, pack10Rate: 8.5, fcm500Rate: 34 } },
            { name: 'Sendhur Coffee Bar', route: 'Market route', creditLimit: 4000, rates: { fcmRate: 66, tonedCurdRate: 65, dtcCurdRate: 60, pack10Rate: 8.5, fcm500Rate: 34 } },
            { name: 'New Royal', route: 'Market route', creditLimit: 10000, rates: { fcmRate: 68, tonedCurdRate: 65, dtcCurdRate: 60, pack10Rate: 8.5, fcm500Rate: 34 } },
        ]);
        console.log('Seeded four sample shops with tiered FCM rates.');
    }
}
async function start() {
    const mongoUri = requiredEnvironment('MONGODB_URI');
    const jwtSecret = requiredEnvironment('JWT_SECRET');
    if (jwtSecret.length < 32)
        throw new Error('JWT_SECRET must contain at least 32 characters.');
    await mongoose.connect(mongoUri);
    await seedInitialData();
    app.listen(port, () => console.log(`MilkRoute API listening on http://localhost:${port}`));
}
start().catch((error) => {
    console.error('Could not start MilkRoute API:', error);
    process.exitCode = 1;
});
