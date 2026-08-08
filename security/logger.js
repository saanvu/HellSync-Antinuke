const { EmbedBuilder, ChannelType, PermissionsBitField } = require('discord.js');

async function getLogChannel(guild, client) {
  let channel = guild.channels.cache.find((item) => item.type === ChannelType.GuildText && item.name === 'hellsync-logs');
  if (channel) return channel;
  try {
    return await guild.channels.create({ name: 'hellsync-logs', type: ChannelType.GuildText, permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [PermissionsBitField.Flags.ViewChannel] },
      { id: guild.members.me?.id || client.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages] },
    ] });
  } catch (error) { console.error('Could not provision the security log channel:', error); return null; }
}

async function logIncident(client, guild, incident) {
  const channel = await getLogChannel(guild, client);
  if (!channel) return;
  const executor = incident.executorTag ? `${incident.executorTag} (${incident.executorId})` : incident.executorId;
  const embed = new EmbedBuilder().setTitle('HellSync security incident').setColor(incident.punishment === 'ban' ? 0xed4245 : 0xfaa61a)
    .addFields(
      { name: 'Executor', value: executor || 'Unknown', inline: false },
      { name: 'Target', value: incident.targetId || 'Not applicable', inline: true },
      { name: 'Action', value: incident.action, inline: true },
      { name: 'Risk score', value: `${incident.risk} (+${incident.points})`, inline: true },
      { name: 'Response', value: incident.punishment, inline: true },
      { name: 'Audit log', value: incident.auditLogId || 'Verified event without entry ID', inline: true },
      { name: 'Rollback', value: incident.rollback || 'Not applicable', inline: true },
    ).setTimestamp(incident.createdAt);
  await channel.send({ embeds: [embed] }).catch((error) => console.error('Could not send security log:', error));
}
module.exports = { getLogChannel, logIncident };
