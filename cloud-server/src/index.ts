import 'dotenv/config';
import path from 'path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { db } from './db';
import { createServer } from './server';
import { discoverAllPhraseSets } from './util/phraseSetDiscovery';

const PORT = parseInt(process.env.PORT ?? '3001', 10);

async function main() {
    // Run DB migrations
    const migrationsFolder = path.join(__dirname, 'drizzle');
    try {
        // Log the migration files found so we can verify they're present in the image
        const fs = await import('fs');
        const migrationFiles = fs.readdirSync(migrationsFolder).filter(f => f.endsWith('.sql'));
        console.log(`[db] Found ${migrationFiles.length} migration file(s): ${migrationFiles.join(', ')}`);
        await migrate(db, { migrationsFolder });
        console.log('[db] Migrations applied');
    } catch (err) {
        console.error('[db] Migration failed:', err);
        process.exit(1);
    }

    // Auto-discover GCP phrase sets for all configured admin credential profiles.
    // Runs silently; errors per profile are caught inside discoverAllPhraseSets.
    discoverAllPhraseSets().catch(err =>
        console.error('[phrase-sets] Unexpected discovery error:', err)
    );

    const server = createServer();
    server.listen(PORT, () => {
        console.log(`Live Captions Cloud Server running on port ${PORT}`);
        console.log(`Admin panel: http://localhost:${PORT}/admin`);
    });
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
