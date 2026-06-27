// Runs DB migrations on server startup (idempotent).
// Keeps the schema in sync without needing a separate deploy step.
import pool from "./db";

const MIGRATIONS: { id: string; sql: string }[] = [
  {
    id: "0001_initial",
    sql: `
      CREATE EXTENSION IF NOT EXISTS pgcrypto;

      DO $$ BEGIN
        CREATE TYPE gamemode AS ENUM ('casual','ranked_1v1','ranked_ffa','private','public');
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN
        CREATE TYPE gamestatus AS ENUM ('lobby','active','finished','abandoned','completed');
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN
        CREATE TYPE timermode AS ENUM ('none','blitz','rapid','classical');
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;

      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        clerk_id VARCHAR(128) NOT NULL UNIQUE,
        username VARCHAR(32) NOT NULL UNIQUE,
        display_name VARCHAR(64) NOT NULL,
        created_at TIMESTAMP DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS ix_users_clerk_id ON users(clerk_id);

      CREATE TABLE IF NOT EXISTS games (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        mode gamemode NOT NULL DEFAULT 'private',
        status gamestatus NOT NULL DEFAULT 'lobby',
        timer_mode timermode DEFAULT 'none',
        invite_code VARCHAR(8) UNIQUE,
        rng_seed INTEGER,
        max_players INTEGER,
        created_at TIMESTAMP DEFAULT NOW(),
        started_at TIMESTAMP,
        ended_at TIMESTAMP,
        winner_id UUID REFERENCES users(id),
        turn_number INTEGER
      );
      CREATE INDEX IF NOT EXISTS ix_games_invite_code ON games(invite_code);

      CREATE TABLE IF NOT EXISTS game_players (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        game_id UUID NOT NULL REFERENCES games(id),
        user_id UUID REFERENCES users(id),
        seat_index INTEGER NOT NULL,
        display_name VARCHAR(64) NOT NULL,
        is_bot BOOLEAN,
        bot_difficulty VARCHAR(32),
        is_bankrupt BOOLEAN,
        final_net_worth INTEGER
      );

      CREATE TABLE IF NOT EXISTS game_events (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        game_id UUID NOT NULL REFERENCES games(id),
        sequence_number INTEGER NOT NULL,
        player_id INTEGER,
        event_type VARCHAR(64) NOT NULL,
        payload JSON NOT NULL,
        created_at TIMESTAMP DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS ix_game_events_game_id ON game_events(game_id);

      CREATE TABLE IF NOT EXISTS game_state_snapshots (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        game_id UUID NOT NULL REFERENCES games(id) UNIQUE,
        turn_number INTEGER NOT NULL,
        state_json JSON NOT NULL,
        updated_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS ratings (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id),
        mode VARCHAR(32) NOT NULL,
        rating FLOAT,
        rd FLOAT,
        volatility FLOAT,
        games_played INTEGER,
        wins INTEGER,
        updated_at TIMESTAMP DEFAULT NOW()
      );
    `,
  },
  {
    id: "0002_matchmaking",
    sql: `
      -- Add enum values if missing
      ALTER TYPE gamemode ADD VALUE IF NOT EXISTS 'public';
      ALTER TYPE gamestatus ADD VALUE IF NOT EXISTS 'completed';

      CREATE TABLE IF NOT EXISTS matchmaking_queue (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        display_name VARCHAR(64) NOT NULL,
        clerk_id VARCHAR(128),
        mode VARCHAR(16) NOT NULL DEFAULT 'ffa4',
        joined_at TIMESTAMP DEFAULT NOW(),
        matched_game_id UUID,
        matched_seat INTEGER,
        matched_secret VARCHAR(64)
      );
      ALTER TABLE matchmaking_queue ADD COLUMN IF NOT EXISTS matched_game_id UUID;
      ALTER TABLE matchmaking_queue ADD COLUMN IF NOT EXISTS matched_seat INTEGER;
      ALTER TABLE matchmaking_queue ADD COLUMN IF NOT EXISTS matched_secret VARCHAR(64);

      DO $$ BEGIN
        ALTER TABLE ratings ADD CONSTRAINT ratings_user_mode_key UNIQUE (user_id, mode);
      EXCEPTION WHEN duplicate_table THEN NULL;
               WHEN duplicate_object THEN NULL; END $$;
    `,
  },
  {
    id: "0003_queue_match_columns",
    sql: `
      ALTER TABLE matchmaking_queue ADD COLUMN IF NOT EXISTS matched_game_id UUID;
      ALTER TABLE matchmaking_queue ADD COLUMN IF NOT EXISTS matched_seat INTEGER;
      ALTER TABLE matchmaking_queue ADD COLUMN IF NOT EXISTS matched_secret VARCHAR(64);
    `,
  },
  {
    id: "0004_game_players_ready",
    sql: `
      ALTER TABLE game_players ADD COLUMN IF NOT EXISTS is_ready BOOLEAN DEFAULT false;
    `,
  },
  {
    id: "0006_player_piece",
    sql: `ALTER TABLE game_players ADD COLUMN IF NOT EXISTS piece VARCHAR(10);`,
  },
  {
    id: "0005_seat_secrets",
    sql: `
      CREATE TABLE IF NOT EXISTS game_seat_secrets (
        game_id UUID NOT NULL,
        seat_index INTEGER NOT NULL,
        secret VARCHAR(64) NOT NULL,
        PRIMARY KEY (game_id, seat_index)
      );
    `,
  },
  {
    id: "0007_user_token",
    sql: `
      ALTER TABLE users ADD COLUMN IF NOT EXISTS user_token UUID UNIQUE;
      ALTER TABLE users ALTER COLUMN clerk_id DROP NOT NULL;
      ALTER TABLE users ALTER COLUMN username DROP NOT NULL;
      ALTER TABLE users ALTER COLUMN display_name DROP NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS ix_users_user_token ON users(user_token) WHERE user_token IS NOT NULL;
    `,
  },
  {
    id: "0008_bot_strategy",
    sql: `
      CREATE TABLE IF NOT EXISTS bot_strategy (
        key VARCHAR(64) PRIMARY KEY,
        value FLOAT NOT NULL DEFAULT 1.0,
        sample_size INT NOT NULL DEFAULT 0,
        updated_at TIMESTAMP DEFAULT NOW()
      );
      INSERT INTO bot_strategy (key, value, sample_size) VALUES ('aggression', 1.0, 0)
        ON CONFLICT (key) DO NOTHING;
    `,
  },
  {
    id: "0009_queue_user_id",
    sql: `
      ALTER TABLE matchmaking_queue ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id);
      CREATE INDEX IF NOT EXISTS ix_matchmaking_queue_user_id ON matchmaking_queue(user_id);
    `,
  },
  {
    id: "0010_features_afk_tournament",
    sql: `
      ALTER TABLE users ADD COLUMN IF NOT EXISTS afk_banned_until TIMESTAMP;
      ALTER TABLE matchmaking_queue ADD COLUMN IF NOT EXISTS timer_mode timermode DEFAULT 'none';
      ALTER TABLE games ADD COLUMN IF NOT EXISTS format VARCHAR(16) DEFAULT 'ffa';
      ALTER TABLE games ADD COLUMN IF NOT EXISTS tournament_id UUID;

      CREATE TABLE IF NOT EXISTS tournaments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        slug VARCHAR(64) UNIQUE NOT NULL,
        name VARCHAR(128) NOT NULL,
        format VARCHAR(16) NOT NULL DEFAULT 'ffa4',
        timer_mode timermode DEFAULT 'rapid',
        status VARCHAR(32) NOT NULL DEFAULT 'registration',
        max_players INTEGER,
        organizer_key VARCHAR(64),
        starts_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS tournament_entries (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
        user_id UUID REFERENCES users(id),
        display_name VARCHAR(64) NOT NULL,
        score INTEGER DEFAULT 0,
        eliminated BOOLEAN DEFAULT false,
        registered_at TIMESTAMP DEFAULT NOW(),
        UNIQUE(tournament_id, user_id)
      );

      CREATE INDEX IF NOT EXISTS ix_tournament_entries_tournament ON tournament_entries(tournament_id);
    `,
  },
  {
    id: "0011_rules_tournament_rounds",
    sql: `
      ALTER TABLE games ADD COLUMN IF NOT EXISTS rules_json JSONB;
      ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS current_round INTEGER DEFAULT 0;

      CREATE TABLE IF NOT EXISTS tournament_rounds (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
        round_number INTEGER NOT NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT NOW(),
        UNIQUE(tournament_id, round_number)
      );

      CREATE TABLE IF NOT EXISTS tournament_tables (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        round_id UUID NOT NULL REFERENCES tournament_rounds(id) ON DELETE CASCADE,
        table_number INTEGER NOT NULL,
        game_id UUID REFERENCES games(id),
        entry_ids UUID[] NOT NULL DEFAULT '{}'
      );

      CREATE INDEX IF NOT EXISTS ix_tournament_tables_round ON tournament_tables(round_id);
    `,
  },
  {
    id: "0012_queue_popularity",
    sql: `
      CREATE TABLE IF NOT EXISTS queue_popularity (
        mode VARCHAR(16) NOT NULL,
        timer_mode timermode NOT NULL,
        match_count INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMP DEFAULT NOW(),
        PRIMARY KEY (mode, timer_mode)
      );
    `,
  },
];

export async function runMigrations() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS _migrations (
        id VARCHAR(64) PRIMARY KEY,
        applied_at TIMESTAMP DEFAULT NOW()
      )
    `);

    for (const m of MIGRATIONS) {
      const row = await client.query("SELECT id FROM _migrations WHERE id = $1", [m.id]);
      if (row.rows.length > 0) continue;
      console.log(`[Migration] Applying ${m.id}…`);
      await client.query(m.sql);
      await client.query("INSERT INTO _migrations (id) VALUES ($1)", [m.id]);
      console.log(`[Migration] ${m.id} done`);
    }
  } catch (e) {
    console.error("[Migration] Failed:", e);
    // Don't crash server on migration failure — let it boot and report via /api/health
  } finally {
    client.release();
  }
}
