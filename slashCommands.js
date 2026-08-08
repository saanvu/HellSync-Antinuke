const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { addTrusted, removeTrusted, getGuildTrusted } = require('./trustedStore');
const { guild, persist } = require('./security/store');

const definitions = [
  new SlashCommandBuilder().setName('help').setDescription('Show HellSync commands and security guidance'),
  new SlashCommandBuilder().setName('config').setDescription('Show the active HellSync configuration'),
  new SlashCommandBuilder().setName('trustedlist').setDescription('Show trusted users for this server'),
  new SlashCommandBuilder().setName('securityhistory').setDescription('Show a user\'s security history')
    .addUserOption((option) => option.setName('user').setDescription('User to inspect')),
  new SlashCommandBuilder().setName('addtrusted').setDescription('Add a user to the trusted list')
    .addUserOption((option) => option.setName('user').setDescription('User to trust').setRequired(true)),
  new SlashCommandBuilder().setName('removetrusted').setDescription('Remove a user from the trusted list')
    .addUserOption((option) => option.setName('user').setDescription('User to remove').setRequired(true)),
  new SlashCommandBuilder().setName('antinuke').setDescription('Enable or disable the HellSync Risk Engine')
    .addStringOption((option) => option.setName('state').setDescription('New setting').setRequired(true).addChoices({ name: 'On', value: 'on' }, { name: 'Off', value: 'off' })),
  new SlashCommandBuilder().setName('antispam').setDescription('Enable or disable built-in anti-spam')
    .addStringOption((option) => option.setName('state').setDescription('New setting').setRequired(true).addChoices({ name: 'On', value: 'on' }, { name: 'Off', value: 'off' })),
  new SlashCommandBuilder().setName('untimeout').setDescription('Remove a member timeout')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((option) => option.setName('user').setDescription('Member to untimeout').setRequired(true))
    .addStringOption((option) => option.setName('reason').setDescription('Reason for removing the timeout')),
];

function helpEmbed(guildName) {
  return new EmbedBuilder().setTitle('HellSync help').setColor(0x5865f2)
    .setDescription('HellSync verifies sensitive actions through Discord audit logs before adding risk or applying anti-nuke responses.')
    .addFields(
      { name: 'Security', value: '`/antinuke`, `/securityhistory`, `/config`', inline: false },
      { name: 'Trust', value: '`/addtrusted`, `/removetrusted`, `/trustedlist`', inline: false },
      { name: 'Moderation', value: '`/antispam`, `/untimeout`', inline: false },
      { name: 'Legacy prefix', value: 'Existing `hs!` commands remain available.', inline: false },
    ).setFooter({ text: guildName });
}

async function executeSlash(interaction) {
  if (!interaction.inGuild()) return interaction.reply({ content: 'HellSync commands can only be used in a server.', ephemeral: true });
  const { guild: guildObject, member, user, commandName, options } = interaction;
  const record = guild(guildObject.id);
  const ownerOnly = ['addtrusted', 'removetrusted', 'antinuke', 'antispam'];
  if (ownerOnly.includes(commandName) && user.id !== guildObject.ownerId) return interaction.reply({ content: 'Only the server owner can use this command.', ephemeral: true });

  if (commandName === 'help') return interaction.reply({ embeds: [helpEmbed(guildObject.name)], ephemeral: true });
  if (commandName === 'config') {
    const config = record.config;
    return interaction.reply({ embeds: [new EmbedBuilder().setTitle('HellSync configuration').setColor(0x5865f2).addFields(
      { name: 'Risk Engine', value: config.enabled ? 'Enabled' : 'Disabled', inline: true },
      { name: 'Correlation', value: `${config.correlationWindowMs / 1000}s`, inline: true },
      { name: 'Risk decay', value: `${config.riskDecayAmount} / ${config.riskDecayIntervalMs / 1000}s`, inline: true },
    )] });
  }
  if (commandName === 'trustedlist') {
    const trusted = getGuildTrusted(guildObject.id);
    return interaction.reply({ content: trusted.length ? `Trusted users:\n${trusted.map((id) => `<@${id}>`).join('\n')}` : 'No trusted users are configured.', ephemeral: true });
  }
  if (commandName === 'addtrusted' || commandName === 'removetrusted') {
    const target = options.getUser('user', true); const trusted = getGuildTrusted(guildObject.id);
    if (commandName === 'addtrusted') {
      if (trusted.includes(target.id)) return interaction.reply({ content: 'That user is already trusted.', ephemeral: true });
      addTrusted(guildObject.id, target.id); return interaction.reply(`Added ${target} to the trusted list.`);
    }
    if (!trusted.includes(target.id)) return interaction.reply({ content: 'That user is not trusted.', ephemeral: true });
    removeTrusted(guildObject.id, target.id); return interaction.reply(`Removed ${target} from the trusted list.`);
  }
  if (commandName === 'antinuke' || commandName === 'antispam') {
    const enabled = options.getString('state', true) === 'on';
    if (commandName === 'antinuke') record.config.enabled = enabled; else record.settings.antispamEnabled = enabled;
    persist(); return interaction.reply(`${commandName} is now **${enabled ? 'ON' : 'OFF'}**.`);
  }
  if (commandName === 'securityhistory') {
    const target = options.getUser('user') || user; const history = record.users[target.id];
    return interaction.reply(history ? `<@${target.id}> — risk: **${history.risk}**, peak: **${history.highestRisk}**, incidents: **${history.totalIncidents}**, punishments: **${history.punishments.length}**.` : 'No security history found.');
  }
  if (commandName === 'untimeout') {
    if (!member.permissions.has(PermissionFlagsBits.ModerateMembers)) return interaction.reply({ content: 'You need the Moderate Members permission.', ephemeral: true });
    const target = options.getMember('user'); if (!target?.moderatable) return interaction.reply({ content: 'I cannot moderate that member due to role hierarchy or permissions.', ephemeral: true });
    await target.timeout(null, `Timeout removed: ${options.getString('reason') || 'No reason provided'}`);
    return interaction.reply(`Removed timeout for ${target.user.tag}.`);
  }
}

module.exports = { definitions: definitions.map((command) => command.toJSON()), executeSlash };
