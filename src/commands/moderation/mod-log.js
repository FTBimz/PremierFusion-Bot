const {
    SlashCommandBuilder,
    EmbedBuilder,
    PermissionFlagsBits,
    ChannelType
} = require('discord.js');
const {
    getGuildConfig,
    setModLogChannel,
    disableModLog,
    resetCases
} = require('../../utils/modLogStorage');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('mod-log')
        .setDescription('Configure public moderation audit logs for this server')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .addSubcommand(sub =>
            sub
                .setName('enable')
                .setDescription('Enable moderation logs in a specific channel (max 1 channel per server)')
                .addChannelOption(option =>
                    option
                        .setName('channel')
                        .setDescription('Public text channel to send moderation logs')
                        .addChannelTypes(ChannelType.GuildText)
                        .setRequired(true)
                )
        )
        .addSubcommand(sub =>
            sub
                .setName('status')
                .setDescription('Check the current moderation log configuration in this server')
        )
        .addSubcommand(sub =>
            sub
                .setName('disable')
                .setDescription('Disable moderation logs and reset all case history in this server')
        )
        .addSubcommand(sub =>
            sub
                .setName('reset')
                .setDescription('Reset the moderation case counter back to #0 without disabling logs')
        ),

    async execute(interaction) {
        const subcommand = interaction.options.getSubcommand();
        const guildId = interaction.guild.id;

        try {
            if (subcommand === 'enable') {
                const channel = interaction.options.getChannel('channel');

                const botPerms = channel.permissionsFor(interaction.guild.members.me);
                if (!botPerms || !botPerms.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks])) {
                    return interaction.reply({
                        content: `Error: I do not have permission to view or send embeds in ${channel}.`,
                        ephemeral: true
                    });
                }

                if (!interaction.guild.members.me.permissions.has(PermissionFlagsBits.ViewAuditLog)) {
                    return interaction.reply({
                        content: 'Error: I need the **View Audit Log** permission to track moderation actions.',
                        ephemeral: true
                    });
                }

                const config = setModLogChannel(guildId, channel.id);

                const embed = new EmbedBuilder()
                    .setColor('#d8b8ff')
                    .setTitle('Moderation Log Enabled')
                    .setDescription(`Public moderation logs are now active and restricted to ${channel} (1 channel limit per server).`)
                    .addFields(
                        { name: 'Active Channel', value: `<#${config.channelId}> (\`${config.channelId}\`)`, inline: true },
                        { name: 'Current Case Counter', value: `#${config.caseCount}`, inline: true }
                    )
                    .setTimestamp();

                return interaction.reply({ embeds: [embed] });
            }

            if (subcommand === 'status') {
                const config = getGuildConfig(guildId);
                const hasAuditPerm = interaction.guild.members.me.permissions.has(PermissionFlagsBits.ViewAuditLog);

                const embed = new EmbedBuilder()
                    .setColor('#d8b8ff')
                    .setTitle('Moderation Log Status')
                    .addFields(
                        { name: 'Status', value: config.enabled ? 'Enabled' : 'Disabled', inline: true },
                        { name: 'Log Channel', value: config.channelId ? `<#${config.channelId}>` : 'Not set', inline: true },
                        { name: 'Total Cases', value: `#${config.caseCount}`, inline: true },
                        { name: 'Audit Log Access', value: hasAuditPerm ? 'Granted' : 'Missing View Audit Log Permission', inline: false }
                    )
                    .setTimestamp();

                return interaction.reply({ embeds: [embed] });
            }

            if (subcommand === 'disable') {
                const config = getGuildConfig(guildId);
                if (!config.enabled) {
                    return interaction.reply({
                        content: 'Error: Moderation logging is already disabled in this server.',
                        ephemeral: true
                    });
                }

                const previousCases = config.caseCount;
                disableModLog(guildId);

                const embed = new EmbedBuilder()
                    .setColor('#d8b8ff')
                    .setTitle('Moderation Log Disabled')
                    .setDescription('Public moderation logs have been turned off and all previous case history has been wiped.')
                    .addFields(
                        { name: 'Previous Cases Cleared', value: `${previousCases} case(s)`, inline: true },
                        { name: 'Current Counter', value: '#0', inline: true }
                    )
                    .setTimestamp();

                return interaction.reply({ embeds: [embed] });
            }

            if (subcommand === 'reset') {
                const config = getGuildConfig(guildId);

                if (!config.enabled && !config.channelId) {
                    return interaction.reply({
                        content: 'Error: Moderation logging has not been configured in this server yet. Use `/mod-log enable` first.',
                        ephemeral: true
                    });
                }

                if (config.caseCount === 0) {
                    return interaction.reply({
                        content: 'Error: The moderation case counter is already at `#0`. Nothing to reset.',
                        ephemeral: true
                    });
                }

                const clearedCount = config.caseCount;
                resetCases(guildId);

                const embed = new EmbedBuilder()
                    .setColor('#d8b8ff')
                    .setTitle('Moderation Case Counter Reset')
                    .setDescription('All previous case numbers have been cleared. The next moderation action will start from **Case #1**.')
                    .addFields(
                        { name: 'Cleared History', value: `${clearedCount} case(s)`, inline: true },
                        { name: 'Current Counter', value: '#0', inline: true }
                    )
                    .setTimestamp();

                return interaction.reply({ embeds: [embed] });
            }
        } catch (error) {
            console.error('[ModLog Command Error]:', error);
            const errorEmbed = new EmbedBuilder()
                .setColor('#ed4245')
                .setTitle('Moderation Log Error')
                .setDescription('Failed to update moderation log configuration due to an internal storage error.')
                .setTimestamp();

            if (interaction.replied || interaction.deferred) {
                return interaction.followUp({ embeds: [errorEmbed], ephemeral: true });
            }
            return interaction.reply({ embeds: [errorEmbed], ephemeral: true });
        }
    }
};