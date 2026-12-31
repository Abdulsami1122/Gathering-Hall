import crypto from "node:crypto";
import { prisma } from "../config/prisma.js";

export interface SystemSettingsDto {
  id: string;
  platformName: string;
  supportPhone: string;
  supportWhatsApp: string;
  supportEmail: string;
  maintenanceMode: boolean;
  instantHallApproval: boolean;
  minPasswordLength: number;
  sessionTimeoutDays: number;
  updatedAt: Date;
}

const DEFAULT_SYSTEM_SETTINGS = {
  platformName: "HallSphere",
  supportPhone: "+92 300 1234567",
  supportWhatsApp: "+92 300 1234567",
  supportEmail: "support@hallsphere.com",
  maintenanceMode: false,
  instantHallApproval: true,
  minPasswordLength: 6,
  sessionTimeoutDays: 30,
};

export interface SecurityPolicy {
  maintenanceMode: boolean;
  minPasswordLength: number;
}

export class SettingsService {
  private tableInitialized = false;
  private policyCache: { value: SecurityPolicy; at: number } | null = null;

  /** Maintenance flag + password policy, cached briefly so every request doesn't hit the DB. */
  async getSecurityPolicy(): Promise<SecurityPolicy> {
    if (this.policyCache && Date.now() - this.policyCache.at < 10_000) {
      return this.policyCache.value;
    }
    const s = await this.getSystemSettings();
    const value = {
      maintenanceMode: Boolean(s.maintenanceMode),
      minPasswordLength: Number(s.minPasswordLength) || 6,
    };
    this.policyCache = { value, at: Date.now() };
    return value;
  }

  /** Throws a 400 error if the password is shorter than the configured minimum. */
  async assertPasswordPolicy(password: string): Promise<void> {
    const { minPasswordLength } = await this.getSecurityPolicy();
    if (!password || password.length < minPasswordLength) {
      throw Object.assign(
        new Error(`Password must be at least ${minPasswordLength} characters long.`),
        { statusCode: 400 }
      );
    }
  }

  private async ensureSystemSettingsTable(): Promise<void> {
    if (this.tableInitialized) return;
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "system_settings" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "platformName" TEXT NOT NULL DEFAULT 'HallSphere',
        "supportPhone" TEXT NOT NULL DEFAULT '+92 300 1234567',
        "supportWhatsApp" TEXT NOT NULL DEFAULT '+92 300 1234567',
        "supportEmail" TEXT NOT NULL DEFAULT 'support@hallsphere.com',
        "maintenanceMode" BOOLEAN NOT NULL DEFAULT false,
        "instantHallApproval" BOOLEAN NOT NULL DEFAULT true,
        "minPasswordLength" INTEGER NOT NULL DEFAULT 6,
        "sessionTimeoutDays" INTEGER NOT NULL DEFAULT 30,
        "updatedBy" TEXT,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    this.tableInitialized = true;
  }

  async getSystemSettings(): Promise<SystemSettingsDto> {
    await this.ensureSystemSettingsTable();

    const rows = await prisma.$queryRaw<SystemSettingsDto[]>`
      SELECT "id", "platformName", "supportPhone", "supportWhatsApp", "supportEmail",
             "maintenanceMode", "instantHallApproval", "minPasswordLength", "sessionTimeoutDays", "updatedAt"
      FROM "system_settings"
      LIMIT 1
    `;

    if (rows.length > 0) {
      return rows[0];
    }

    const newId = crypto.randomUUID();
    await prisma.$executeRaw`
      INSERT INTO "system_settings" (
        "id", "platformName", "supportPhone", "supportWhatsApp", "supportEmail",
        "maintenanceMode", "instantHallApproval", "minPasswordLength", "sessionTimeoutDays", "updatedAt"
      )
      VALUES (
        ${newId},
        ${DEFAULT_SYSTEM_SETTINGS.platformName},
        ${DEFAULT_SYSTEM_SETTINGS.supportPhone},
        ${DEFAULT_SYSTEM_SETTINGS.supportWhatsApp},
        ${DEFAULT_SYSTEM_SETTINGS.supportEmail},
        ${DEFAULT_SYSTEM_SETTINGS.maintenanceMode},
        ${DEFAULT_SYSTEM_SETTINGS.instantHallApproval},
        ${DEFAULT_SYSTEM_SETTINGS.minPasswordLength},
        ${DEFAULT_SYSTEM_SETTINGS.sessionTimeoutDays},
        NOW()
      )
    `;

    const created = await prisma.$queryRaw<SystemSettingsDto[]>`
      SELECT "id", "platformName", "supportPhone", "supportWhatsApp", "supportEmail",
             "maintenanceMode", "instantHallApproval", "minPasswordLength", "sessionTimeoutDays", "updatedAt"
      FROM "system_settings"
      WHERE "id" = ${newId}
      LIMIT 1
    `;

    return created[0];
  }

  async getPublicSupport() {
    const settings = await this.getSystemSettings();
    // Only show what the Super Admin really entered, never the sample values a new database starts with
    const real = (value: string, sample: string) => (value === sample ? "" : value);
    return {
      supportEmail: real(settings.supportEmail, DEFAULT_SYSTEM_SETTINGS.supportEmail),
      supportPhone: real(settings.supportPhone, DEFAULT_SYSTEM_SETTINGS.supportPhone),
      supportWhatsApp: real(settings.supportWhatsApp, DEFAULT_SYSTEM_SETTINGS.supportWhatsApp),
    };
  }

  async updateSystemSettings(
    input: Partial<Omit<SystemSettingsDto, "id" | "updatedAt">>,
    adminId: string
  ): Promise<SystemSettingsDto> {
    const current = await this.getSystemSettings();

    const nextPlatformName =
      input.platformName !== undefined ? input.platformName : current.platformName;
    const nextSupportPhone =
      input.supportPhone !== undefined ? input.supportPhone : current.supportPhone;
    const nextSupportWhatsApp =
      input.supportWhatsApp !== undefined ? input.supportWhatsApp : current.supportWhatsApp;
    const nextSupportEmail =
      input.supportEmail !== undefined ? input.supportEmail : current.supportEmail;
    const nextMaintenanceMode =
      input.maintenanceMode !== undefined ? input.maintenanceMode : current.maintenanceMode;
    const nextInstantHallApproval =
      input.instantHallApproval !== undefined
        ? input.instantHallApproval
        : current.instantHallApproval;
    const nextMinPasswordLength =
      input.minPasswordLength !== undefined ? input.minPasswordLength : current.minPasswordLength;
    const nextSessionTimeoutDays =
      input.sessionTimeoutDays !== undefined
        ? input.sessionTimeoutDays
        : current.sessionTimeoutDays;

    await prisma.$executeRaw`
      UPDATE "system_settings"
      SET "platformName" = ${nextPlatformName},
          "supportPhone" = ${nextSupportPhone},
          "supportWhatsApp" = ${nextSupportWhatsApp},
          "supportEmail" = ${nextSupportEmail},
          "maintenanceMode" = ${nextMaintenanceMode},
          "instantHallApproval" = ${nextInstantHallApproval},
          "minPasswordLength" = ${nextMinPasswordLength},
          "sessionTimeoutDays" = ${nextSessionTimeoutDays},
          "updatedBy" = ${adminId},
          "updatedAt" = NOW()
      WHERE "id" = ${current.id}
    `;

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: "SYSTEM_SETTINGS_UPDATED",
        details: {
          platformName: nextPlatformName,
          supportPhone: nextSupportPhone,
          supportWhatsApp: nextSupportWhatsApp,
          supportEmail: nextSupportEmail,
        },
      },
    });

    const updated = await prisma.$queryRaw<SystemSettingsDto[]>`
      SELECT "id", "platformName", "supportPhone", "supportWhatsApp", "supportEmail",
             "maintenanceMode", "instantHallApproval", "minPasswordLength", "sessionTimeoutDays", "updatedAt"
      FROM "system_settings"
      WHERE "id" = ${current.id}
      LIMIT 1
    `;

    this.policyCache = null;
    return updated[0];
  }

  async getCommission() {
    let setting = await prisma.commissionSetting.findFirst();
    if (!setting) {
      setting = await prisma.commissionSetting.create({
        data: { rate: 5.0 },
      });
    }
    return {
      rate: Number(setting.rate),
      updatedAt: setting.updatedAt,
    };
  }

  async updateCommission(rate: number, adminId: string) {
    let setting = await prisma.commissionSetting.findFirst();
    if (!setting) {
      setting = await prisma.commissionSetting.create({
        data: { rate, updatedBy: adminId },
      });
    } else {
      setting = await prisma.commissionSetting.update({
        where: { id: setting.id },
        data: { rate, updatedBy: adminId },
      });
    }

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: "COMMISSION_RATE_UPDATED",
        details: { newRate: rate },
      },
    });

    return {
      rate: Number(setting.rate),
      updatedAt: setting.updatedAt,
    };
  }
}

export const settingsService = new SettingsService();
