import app from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { ensureStaffSchema } from "./utils/staffSchema.js";
import { verifyMailer } from "./utils/mailer.js";
import { startTrialEmailScheduler } from "./services/trialEmail.service.js";

const PORT = env.PORT;

async function bootstrap() {
  console.log("\n==================================================");
  console.log(" Chamkani Gathering Hall — Backend Server");
  console.log("==================================================");

  // Check Prisma database connectivity
  try {
    await prisma.$queryRaw`SELECT 1`;
    await ensureStaffSchema();
    console.log("✓ PostgreSQL Database (Prisma): Connected");
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`⚠ PostgreSQL Database: Not reachable (${msg})`);
    console.warn("  Ensure PostgreSQL is running on port 5432.");
  }

  // Holds no longer expire. Clear any old countdowns left on existing HOLD bookings.
  try {
    const cleared = await prisma.booking.updateMany({
      where: { status: "HOLD", holdExpiresAt: { not: null } },
      data: { holdExpiresAt: null },
    });
    if (cleared.count > 0) console.log(`✓ Cleared hold countdown on ${cleared.count} existing HOLD booking(s)`);
  } catch {
    // database not reachable yet; nothing to clear
  }

  const mail = await verifyMailer();
  console.log(mail.ok ? `✓ Email (SMTP): Ready (${mail.message})` : `⚠ Email (SMTP): Not working (${mail.message})`);
  startTrialEmailScheduler();

  const server = app.listen(PORT, () => {
    console.log(`✓ Server running: http://localhost:${PORT}`);
    console.log(`✓ Health endpoint: http://localhost:${PORT}/api/health`);
    console.log(`✓ Allowed origins: ${env.CORS_ORIGINS}`);
    console.log(`✓ Environment: ${env.NODE_ENV}\n`);
  });

  // Graceful Shutdown
  const shutdown = async (signal: string) => {
    console.log(`\nReceived ${signal}. Shutting down gracefully...`);
    server.close(async () => {
      console.log("HTTP server closed.");
      await prisma.$disconnect();
      console.log("Prisma disconnected. Exit complete.");
      process.exit(0);
    });

    setTimeout(() => {
      console.error("Forcing shutdown after timeout.");
      process.exit(1);
    }, 10000);
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

bootstrap().catch((err) => {
  console.error("Fatal error during server startup:", err);
  process.exit(1);
});
