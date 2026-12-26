import http from "http";
import express from "express";
import cors from "cors";
import { config, isGoogleOAuthConfigured } from "./config";
import { initDatabase, db } from "./db";
import { seedDatabase } from "./seed";
import { attachPartyWebSocketServer, getActivePartyRoomCount } from "./party";
import authRoutes from "./routes/auth";
import musicRoutes from "./routes/music";
import libraryRoutes from "./routes/library";
import partyRoutes from "./routes/party";
import adminRoutes from "./routes/admin";

initDatabase();
seedDatabase();

const app = express();
app.set("trust proxy", 1);

app.use(
  cors({
    origin: true,
    credentials: true,
    exposedHeaders: ["Content-Range", "Accept-Ranges", "Content-Length"],
  })
);
app.use(express.json({ limit: "2mb" }));

// Health check for Android app server verification & cloud load balancers
app.get("/api/health", (_req, res) => {
  const songCount = Number(db.prepare("SELECT COUNT(*) AS c FROM songs").get()?.c || 0);
  res.json({
    service: "SANGEET SATHI Cloud Backend",
    status: "ok",
    version: "1.0.0",
    songs: songCount,
    activePartyRooms: getActivePartyRoomCount(),
    gdriveOAuthConfigured: isGoogleOAuthConfigured(),
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/auth", authRoutes);
app.use("/api", musicRoutes);
app.use("/api/library", libraryRoutes);
app.use("/api/party", partyRoutes);
app.use("/api/admin", adminRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: "API endpoint not found" });
});

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("[API ERROR]", err.message);
  res.status(500).json({ error: err.message || "Internal server error" });
});

const server = http.createServer(app);
attachPartyWebSocketServer(server);

server.listen(config.port, config.host, () => {
  console.log(`SANGEET SATHI Cloud Backend listening on http://${config.host}:${config.port}`);
  console.log(`WebSocket Party Mode endpoint: ws://${config.host}:${config.port}/ws/party`);
  console.log(`Admin login: ${config.adminEmail}`);
});
