const { ActivityType } = require('discord.js');
const { bootAllClones, startCloneAutoRefresh } = require('../utils/cloneManager');

module.exports = {
    name: 'ready',
    once: true,
    async execute(client) {
        console.log(`[PremierFusion] Logged in successfully as ${client.user.tag}`);

        const updateStatus = () => {
            client.user.setPresence({
                activities: [
                    {
                        name: 'Back to Business',
                        type: ActivityType.Playing,
                    },
                ],
                status: 'online',
            });
        };

        updateStatus();
        // Refresh status setiap 10 menit agar tidak hilang saat Discord reconnect
        setInterval(updateStatus, 10 * 60 * 1000);

        // Nyalakan semua bot kloningan & jalankan auto-refresh setiap 60 detik
        await bootAllClones(client);
        startCloneAutoRefresh(client, 60_000);
    }
};