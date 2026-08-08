const { AuditLogEvent, ChannelType, PermissionsBitField } = require('discord.js');

const auditCache = new Map();
function auditTarget(entry) { return entry.targetId || entry.target?.id || null; }

class AuditDetector {
  constructor(client, engine) { this.client = client; this.engine = engine; }
  async verify(guild, type, targetId) {
    const config = require('./store').getConfig(guild.id);
    const key = `${guild.id}:${type}:${targetId || '*'}`; const cached = auditCache.get(key); const now = Date.now();
    if (cached && now - cached.at < config.auditLogCooldownMs) return cached.value;
    const me = guild.members.me || await guild.members.fetchMe().catch(() => null);
    if (!me?.permissions.has(PermissionsBitField.Flags.ViewAuditLog)) return null;
    const logs = await guild.fetchAuditLogs({ type, limit: 8 }).catch(() => null);
    const entry = logs?.entries.find((candidate) => candidate.executor && now - candidate.createdTimestamp <= config.auditLogMaxAgeMs && (!targetId || auditTarget(candidate) === targetId));
    const value = entry ? { executor: entry.executor, auditLogId: entry.id } : null;
    auditCache.set(key, { at: now, value }); return value;
  }
  async report(guild, type, targetId, action, metadata = {}) {
    const verified = await this.verify(guild, type, targetId); if (!verified) return null;
    return this.engine.report(guild, verified.executor, action, { ...metadata, targetId, auditLogId: verified.auditLogId });
  }
  bind() {
    const report = this.report.bind(this);
    this.client.on('channelCreate', (channel) => report(channel.guild, AuditLogEvent.ChannelCreate, channel.id, channel.type === ChannelType.GuildCategory ? 'CATEGORY_CREATE' : 'CHANNEL_CREATE'));
    this.client.on('channelDelete', (channel) => {
      const action = channel.type === ChannelType.GuildCategory ? 'CATEGORY_DELETE' : 'CHANNEL_DELETE';
      const protectedName = require('./store').getConfig(channel.guild.id).protectedChannelNames.includes(channel.name?.toLowerCase());
      report(channel.guild, AuditLogEvent.ChannelDelete, channel.id, protectedName ? 'DELETE_LOG_CHANNEL' : action, { rollback: () => restoreChannel(channel) });
    });
    this.client.on('channelUpdate', (before, after) => report(after.guild, AuditLogEvent.ChannelUpdate, after.id, after.type === ChannelType.GuildCategory ? 'CATEGORY_UPDATE' : 'CHANNEL_UPDATE', { rollback: () => rollbackChannel(before, after) }));
    this.client.on('roleCreate', (role) => report(role.guild, AuditLogEvent.RoleCreate, role.id, 'ROLE_CREATE'));
    this.client.on('roleDelete', (role) => report(role.guild, AuditLogEvent.RoleDelete, role.id, 'ROLE_DELETE', { rollback: () => restoreRole(role) }));
    this.client.on('roleUpdate', (before, after) => this.handleRoleUpdate(before, after));
    this.client.on('guildBanAdd', (ban) => report(ban.guild, AuditLogEvent.MemberBanAdd, ban.user.id, 'MEMBER_BAN'));
    this.client.on('guildMemberRemove', (member) => report(member.guild, AuditLogEvent.MemberKick, member.id, 'MEMBER_KICK'));
    this.client.on('guildMemberAdd', (member) => { if (member.user.bot) report(member.guild, AuditLogEvent.BotAdd, member.id, 'BOT_INVITED'); });
    this.client.on('guildMemberUpdate', (before, after) => this.handleMemberUpdate(before, after));
    this.client.on('emojiCreate', (emoji) => report(emoji.guild, AuditLogEvent.EmojiCreate, emoji.id, 'EMOJI_CREATE'));
    this.client.on('emojiDelete', (emoji) => report(emoji.guild, AuditLogEvent.EmojiDelete, emoji.id, 'EMOJI_DELETE'));
    this.client.on('emojiUpdate', (before, after) => report(after.guild, AuditLogEvent.EmojiUpdate, after.id, 'EMOJI_UPDATE'));
    this.client.on('stickerCreate', (sticker) => report(sticker.guild, AuditLogEvent.StickerCreate, sticker.id, 'STICKER_CREATE'));
    this.client.on('stickerDelete', (sticker) => report(sticker.guild, AuditLogEvent.StickerDelete, sticker.id, 'STICKER_DELETE'));
    this.client.on('stickerUpdate', (before, after) => report(after.guild, AuditLogEvent.StickerUpdate, after.id, 'STICKER_UPDATE'));
    this.client.on('guildUpdate', (before, after) => report(after, AuditLogEvent.GuildUpdate, after.id, before.vanityURLCode !== after.vanityURLCode ? 'VANITY_URL_CHANGE' : 'GUILD_UPDATE'));
  }
  async handleRoleUpdate(before, after) {
    const config = require('./store').getConfig(after.guild.id);
    const newlyDangerous = config.dangerousPermissions.some((permission) => !before.permissions.has(BigInt(permission)) && after.permissions.has(BigInt(permission)));
    return this.report(after.guild, AuditLogEvent.RoleUpdate, after.id, newlyDangerous ? 'ADMIN_PERMISSION_GRANTED' : 'ROLE_UPDATE', { rollback: () => after.edit({ permissions: before.permissions, name: before.name, color: before.color, hoist: before.hoist, mentionable: before.mentionable }, 'HellSync rollback') });
  }
  async handleMemberUpdate(before, after) {
    if (before.communicationDisabledUntilTimestamp !== after.communicationDisabledUntilTimestamp) return this.report(after.guild, AuditLogEvent.MemberUpdate, after.id, 'TIMEOUT_MEMBER');
    const added = after.roles.cache.filter((role) => !before.roles.cache.has(role.id));
    if (added.some((role) => role.permissions.has(PermissionsBitField.Flags.Administrator))) return this.report(after.guild, AuditLogEvent.MemberRoleUpdate, after.id, 'SELF_ROLE_ESCALATION');
  }
}

async function restoreChannel(channel) {
  if (!channel.guild.members.me?.permissions.has(PermissionsBitField.Flags.ManageChannels)) throw new Error('Missing Manage Channels');
  const overwrites = channel.permissionOverwrites.cache.map((overwrite) => ({ id: overwrite.id, allow: overwrite.allow.bitfield, deny: overwrite.deny.bitfield, type: overwrite.type }));
  await channel.guild.channels.create({ name: channel.name, type: channel.type, parent: channel.parentId, position: channel.rawPosition, topic: channel.topic || undefined, nsfw: channel.nsfw, rateLimitPerUser: channel.rateLimitPerUser, permissionOverwrites: overwrites, reason: 'HellSync rollback: deleted channel' });
}
async function restoreRole(role) {
  if (!role.guild.members.me?.permissions.has(PermissionsBitField.Flags.ManageRoles)) throw new Error('Missing Manage Roles');
  const restored = await role.guild.roles.create({ name: role.name, color: role.color, hoist: role.hoist, permissions: role.permissions, mentionable: role.mentionable, reason: 'HellSync rollback: deleted role' });
  if (restored.editable) await restored.setPosition(role.position).catch(() => {});
}
async function rollbackChannel(before, after) {
  await after.edit({ name: before.name, topic: before.topic || null, nsfw: before.nsfw, rateLimitPerUser: before.rateLimitPerUser, parent: before.parentId, permissionOverwrites: before.permissionOverwrites.cache.map((overwrite) => ({ id: overwrite.id, allow: overwrite.allow.bitfield, deny: overwrite.deny.bitfield, type: overwrite.type })) }, 'HellSync rollback');
  await after.setPosition(before.rawPosition).catch(() => {});
}
module.exports = { AuditDetector };
