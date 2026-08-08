// config.js
const { EmbedBuilder } = require('discord.js');

module.exports = async (client, message, args) => {
  const guildIcon = message.guild.iconURL();
  const { getConfig } = require('./security/store');
  const config = getConfig(message.guild.id);

  const embed = new EmbedBuilder()
    .setAuthor({ name: message.author.tag, iconURL: message.author.displayAvatarURL() })
    .setDescription('HellSync security configuration is persistent. Owner controls: `hs!antinuke on|off`, `hs!antispam on|off`.')
    .addFields(
      { name: 'Risk engine', value: config.enabled ? 'Enabled' : 'Disabled', inline: true },
      { name: 'Correlation window', value: `${config.correlationWindowMs / 1000}s`, inline: true },
      { name: 'Risk decay', value: `${config.riskDecayAmount} every ${config.riskDecayIntervalMs / 1000}s`, inline: true }
    )
    .setFooter({ text: message.guild.name, iconURL: guildIcon });

  return message.channel.send({ embeds: [embed] });
};
