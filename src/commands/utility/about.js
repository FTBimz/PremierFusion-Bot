const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { getEmojis, DEFAULT_ACCENT_COLOR } = require('../../utils/cloneManager');

module.exports = {
    cooldown: 5,
    data: new SlashCommandBuilder()
        .setName('about')
        .setDescription('About PremierFusion Bot'),

    async execute(interaction) {
        const botUser = interaction.client.user;
        const emojis = getEmojis(interaction.client);
        const embedColor = interaction.client.cloneConfig?.accentColor || DEFAULT_ACCENT_COLOR;

        const embed = new EmbedBuilder()
            .setColor(embedColor)
            .setAuthor({
                name: botUser.username,
                iconURL: botUser.displayAvatarURL()
            })
            .setTitle('About')
            .setDescription('**PremierFusion - v4.0.5**\nPremierFusion is a multi-purpose Discord bot designed for server management, automated utilities, ticket systems, and interactive tools.')
            .addFields(
                {
                    name: 'Social Media:',
                    value: `${emojis.youtube} [PremierPro](https://www.youtube.com/channel/UCa1P_LAq4FA5OQOW1UFoZ7A)\n${emojis.instagram} [@bimamauluta](https://www.instagram.com/bimamauluta?igsh=MW4yYnpyMTlhNnNjbw==)\n${emojis.tiktok} [@premier_pro](https://www.tiktok.com/@premier_pro?_r=1&_t=ZS-97wXQhPNoRt)\n${emojis.discord_animated} **Support:** [Fusion Pro](https://discord.gg/AwYnSzUE9P)`
                },
                {
                    name: 'Support Us:',
                    value: `${emojis.sociabuzz} [SociaBuzz](https://sociabuzz.com/bimame/tribe)\n${emojis.saweria} [Saweria](https://saweria.co/bimame)\n${emojis.paypal} [PayPal](https://www.paypal.com/paypalme/bimamauluta)`
                },
                {
                    name: 'Source:',
                    value: `${emojis.github} [GitHub Repository](https://github.com/FTBimz/PremierFusion-Bot)\n\n[Terms of Service](https://drive.google.com/file/d/1KsddlSnrmDW6sbIqoKChEWobLuoxZCC8/view?usp=drive_link) | [Privacy Policy](https://drive.google.com/file/d/1pUAHpJGQqQ6HwHjJecVg93T6e1st8s0-/view?usp=drive_link)`
                }
            )
            .setFooter({
                text: 'Built with Node.js, JavaScript, & TypeScript from Indonesia 🇮🇩'
            });

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setLabel('Invite Bot')
                .setURL(`https://discord.com/oauth2/authorize?client_id=${botUser.id}`)
                .setStyle(ButtonStyle.Link),
            new ButtonBuilder()
                .setCustomId('support_server_btn')
                .setLabel('Support Server')
                .setStyle(ButtonStyle.Secondary)
        );

        await interaction.reply({ embeds: [embed], components: [row] });
    }
};