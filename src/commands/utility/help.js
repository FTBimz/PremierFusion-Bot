const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ComponentType,
    MessageFlags
} = require('discord.js');

module.exports = {
    cooldown: 5,
    data: new SlashCommandBuilder()
        .setName('help')
        .setDescription('Display the list of available PremierFusion commands'),

    async execute(interaction) {
        const botAvatar = interaction.client.user.displayAvatarURL();

        // Daftar semua kategori (6 kategori -> dibagi 3 kategori per halaman = 2 halaman)
        const categories = [
            {
                name: '<a:mod:1546416726084821054> Moderation',
                value: [
                    '`/ban` - Ban a user from the server',
                    '`/unban` - Unban a user by User ID',
                    '`/kick` - Kick a member from the server',
                    '`/mute` - Timeout a member',
                    '`/unmute` - Remove timeout from a member',
                    '`/warn` - Send an official warning to a member DM',
                    '`/purge` - Bulk delete messages (1 to 200)',
                    '`/addrole` - Assign a role to a member',
                    '`/mod-log` - Configure moderation logging settings'
                ].join('\n')
            },
            {
                name: '<:announcement:1570689814473474119> Utilities & Management',
                value: [
                    '`/announcement` - Send an announcement to a channel',
                    '`/send` - Send a custom message without pings',
                    '`/ticket setup` & `/ticket settings` - Support ticket system',
                    '`/trigger` - Custom auto-response triggers',
                    '`/note` - Personal private notes',
                    '`/reaction` - Add an emoji reaction via Message ID',
                    '`/branding` - Configure server branding settings',
                    '`/afk` - Set your AFK status and message',
                    '`/clone-bot` - Manage cloned bots'
                ].join('\n')
            },
            {
                name: '<:laptop:1546416722733703168> Information',
                value: [
                    '`/userinfo` - Display member information',
                    '`/serverinfo` - Display server statistics',
                    '`/servericon` - Display server icon',
                    '`/roleinfo` - Display detailed role information',
                    '`/avatar` - Display member avatar'
                ].join('\n')
            },
            {
                name: '<:ask:1546416728295219271> Fun & Interaction',
                value: [
                    '`/ask` - Ask AI a question or analyze files/links',
                    '`@Mention` / `Reply` - Chat with AI & analyze links/files',
                    '`/reset` - Clear your 15-minute AI conversation memory',
                    '`/attachment` - Toggle AI attachment processing in chat',
                    '`/giveaway` - Giveaway management system',
                    '`/dice` - Roll a dice',
                    '`/8ball` - Ask the Magic 8-Ball a question'
                ].join('\n')
            },
            {
                name: '<a:click_media:1570739499326119936> Search & Media',
                value: [
                    '`/google` - Search something on Google',
                    '`/maps` - Search a location on Google Maps',
                    '`/translate` - Translate text using Google Translate',
                    '`/youtube` - Search and fetch YouTube video player',
                    '`/weather` - Display global weather information'
                ].join('\n')
            },
            {
                name: '<a:yellow_gears:1570689808228155402> System',
                value: [
                    '`/calculator` - Simple and complex math calculator',
                    '`/ping` - Check bot network latency',
                    '`/help` - Display this command guide',
                    '`/about` - About PremierFusion Bot'
                ].join('\n')
            }
        ];

        const ITEMS_PER_PAGE = 3;
        const totalPages = Math.ceil(categories.length / ITEMS_PER_PAGE); // 2 halaman
        let currentPage = 0;

        const buildEmbed = (page) => {
            const start = page * ITEMS_PER_PAGE;
            const currentFields = categories.slice(start, start + ITEMS_PER_PAGE);

            return new EmbedBuilder()
                .setColor('#d8b8ff')
                .setTitle('<:blurple_slash_commands:1570689809947697242> PremierFusion Command Guide')
                .setDescription('Below is the complete list of commands available on this server:')
                .addFields(currentFields)
                .setFooter({
                    text: `Page ${page + 1}/${totalPages} • Use / (slash) to view command options.`,
                    iconURL: botAvatar
                })
                .setTimestamp();
        };

        const buildButtons = (page, disabled = false) => {
            return new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('help_prev')
                    .setLabel('◀ Previous')
                    .setStyle(ButtonStyle.Secondary)
                    .setDisabled(disabled || page === 0),
                new ButtonBuilder()
                    .setCustomId('help_next')
                    .setLabel('Next ▶')
                    .setStyle(ButtonStyle.Primary)
                    .setDisabled(disabled || page === totalPages - 1)
            );
        };

        const response = await interaction.reply({
            embeds: [buildEmbed(currentPage)],
            components: [buildButtons(currentPage)]
        });

        const collector = response.createMessageComponentCollector({
            componentType: ComponentType.Button,
            time: 60_000
        });

        collector.on('collect', async (btnInteraction) => {
            if (btnInteraction.user.id !== interaction.user.id) {
                await btnInteraction.reply({
                    content: 'Only the user who ran `/help` can use these navigation buttons.',
                    flags: MessageFlags.Ephemeral
                });
                return;
            }

            if (btnInteraction.customId === 'help_prev' && currentPage > 0) {
                currentPage--;
            } else if (btnInteraction.customId === 'help_next' && currentPage < totalPages - 1) {
                currentPage++;
            }

            await btnInteraction.update({
                embeds: [buildEmbed(currentPage)],
                components: [buildButtons(currentPage)]
            });
        });

        collector.on('end', async () => {
            try {
                await interaction.editReply({
                    components: [buildButtons(currentPage, true)]
                });
            } catch {
                // Abaikan jika pesan sudah dihapus
            }
        });
    }
};