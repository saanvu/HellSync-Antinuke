const { PermissionFlagsBits } = require('discord.js');

const ACTION_RISK = Object.freeze({
  CHANNEL_CREATE: 10, CHANNEL_DELETE: 35, CHANNEL_UPDATE: 15,
  CATEGORY_CREATE: 10, CATEGORY_DELETE: 35, CATEGORY_UPDATE: 15,
  ROLE_CREATE: 15, ROLE_DELETE: 40, ROLE_UPDATE: 20, ROLE_POSITION_CHANGE: 20,
  ADMIN_PERMISSION_GRANTED: 80, WEBHOOK_CREATE: 30, WEBHOOK_DELETE: 30, WEBHOOK_UPDATE: 15,
  BOT_INVITED: 100, MEMBER_BAN: 25, MEMBER_KICK: 20, TIMEOUT_MEMBER: 10,
  EMOJI_CREATE: 10, EMOJI_DELETE: 10, EMOJI_UPDATE: 10,
  STICKER_CREATE: 10, STICKER_DELETE: 10, STICKER_UPDATE: 10,
  INTEGRATION_CREATE: 25, INTEGRATION_DELETE: 25, GUILD_UPDATE: 40,
  VANITY_URL_CHANGE: 150, SELF_ROLE_ESCALATION: 100, REMOVE_BOT_PERMISSIONS: 120,
  DELETE_LOG_CHANNEL: 120, THREAD_CREATE: 8, THREAD_DELETE: 20, THREAD_UPDATE: 10,
});

const DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  correlationWindowMs: 10_000,
  auditLogMaxAgeMs: 12_000,
  auditLogCooldownMs: 1_000,
  riskDecayIntervalMs: 30_000,
  riskDecayAmount: 8,
  ignoredUsers: [], ignoredRoles: [], ignoredChannels: [], ignoredCategories: [], ignoredBots: [],
  actionRisk: ACTION_RISK,
  levels: [
    { min: 200, action: 'ban' },
    { min: 160, action: 'strip_roles' },
    { min: 120, action: 'timeout' },
    { min: 80, action: 'warn' },
    { min: 50, action: 'log' },
  ],
  timeoutMs: 86_400_000,
  protectedChannelNames: ['hellsync-logs', 'mod-logs', 'audit-logs', 'backups'],
  dangerousPermissions: [
    PermissionFlagsBits.Administrator, PermissionFlagsBits.ManageRoles,
    PermissionFlagsBits.ManageChannels, PermissionFlagsBits.BanMembers,
    PermissionFlagsBits.KickMembers, PermissionFlagsBits.ManageWebhooks,
    PermissionFlagsBits.ManageGuild,
  ].map(String),
});

module.exports = { ACTION_RISK, DEFAULT_CONFIG };
