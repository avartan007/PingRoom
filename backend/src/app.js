import express from "express";
import { createServer } from "node:http";
import mongoose from "mongoose";
import cors from "cors";
import { connectToSocket } from "./controllers/socketManager.js";
import userRoutes from "./routes/users.routes.js";

const app = express();
app.disable("x-powered-by");
const server = createServer(app);
connectToSocket(server);

const port = Number(process.env.PORT || 8000);
const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:5173,http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

const rateBuckets = new Map();
const apiRateLimiter = (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    const now = Date.now();
    const windowMs = 60_000;
    const maxRequests = 100;
    const entry = rateBuckets.get(ip);
    if (!entry || now > entry.resetAt) {
        rateBuckets.set(ip, { count: 1, resetAt: now + windowMs });
        return next();
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
        return res.status(429).json({ message: "Too many requests. Please try again later." });
    }
    return next();
};

app.use(cors({
    origin: allowedOrigins,
    credentials: true
}));
app.use(express.json({ limit: "40kb" }));
app.use(express.urlencoded({ limit: "40kb", extended: true }));

app.get("/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
});

app.use("/api/v1/users", apiRateLimiter, userRoutes);

const start = async () => {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
        throw new Error("MONGODB_URI is not configured");
    }

    const connectionDb = await mongoose.connect(mongoUri);
    console.log(`MONGO Connected DB Host: ${connectionDb.connection.host}`);
    server.listen(port, () => {
        console.log(`LISTENING ON PORT ${port}`);
    });
};

start().catch((error) => {
    console.error("Backend failed to start:", error);
    process.exitCode = 1;
});
