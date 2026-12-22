use super::model::LyricsResult;
use rusqlite::{params, Connection, OptionalExtension};
use std::path::Path;

const HIT_TTL_MS: i64 = 30 * 24 * 3600 * 1000;
const MISS_TTL_MS: i64 = 24 * 3600 * 1000;

pub fn open(path: &Path) -> rusqlite::Result<Connection> {
    let c = Connection::open(path)?;
    c.execute_batch(
        "PRAGMA journal_mode=WAL;
         CREATE TABLE IF NOT EXISTS lyrics (
           track_id TEXT PRIMARY KEY,
           isrc TEXT,
           source TEXT,
           found INTEGER NOT NULL,
           json TEXT NOT NULL,
           fetched_at INTEGER NOT NULL
         );
         CREATE INDEX IF NOT EXISTS lyrics_isrc ON lyrics(isrc);
         CREATE TABLE IF NOT EXISTS picks (
           track_id TEXT PRIMARY KEY,
           json TEXT NOT NULL,
           picked_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS translations (
           key TEXT PRIMARY KEY,
           json TEXT NOT NULL,
           fetched_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS plays (
           id INTEGER PRIMARY KEY AUTOINCREMENT,
           track_id TEXT NOT NULL,
           title TEXT NOT NULL,
           artist TEXT NOT NULL,
           art_url TEXT,
           started_at INTEGER NOT NULL,
           listened_ms INTEGER NOT NULL,
           duration_ms INTEGER NOT NULL
         );
         CREATE INDEX IF NOT EXISTS plays_track ON plays(track_id);",
    )?;
    // 1: LRCLIB came first and gained word timing, so everything found before is looked up again.
    if c.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))? < 1 {
        c.execute_batch("UPDATE lyrics SET fetched_at = 0; PRAGMA user_version = 1;")?;
    }
    // 2: Spotify and Musixmatch are no longer sources; drop what they gave.
    if c.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))? < 2 {
        c.execute_batch("DELETE FROM lyrics WHERE source IN ('spotify', 'musixmatch'); PRAGMA user_version = 2;")?;
    }
    Ok(c)
}

pub fn get(c: &Connection, track_id: &str, now_ms: i64) -> Option<LyricsResult> {
    let row: Option<(i64, String, i64)> = c
        .query_row(
            "SELECT found, json, fetched_at FROM lyrics WHERE track_id = ?1",
            params![track_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()
        .ok()?;
    let (found, json, at) = row?;
    let ttl = if found == 1 { HIT_TTL_MS } else { MISS_TTL_MS };
    if now_ms - at > ttl {
        return None;
    }
    let mut r: LyricsResult = serde_json::from_str(&json).ok()?;
    r.cached = true;
    Some(r)
}

pub fn put(c: &Connection, isrc: Option<&str>, r: &LyricsResult, now_ms: i64) -> rusqlite::Result<()> {
    let json = serde_json::to_string(r).unwrap_or_default();
    c.execute(
        "INSERT OR REPLACE INTO lyrics (track_id, isrc, source, found, json, fetched_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            r.track_id,
            isrc,
            r.lyrics.as_ref().map(|l| l.source.clone()),
            r.lyrics.is_some() as i64,
            json,
            now_ms
        ],
    )?;
    Ok(())
}

/// Is there a fresh entry, and did it find lyrics? None = not cached.
pub fn found(c: &Connection, track_id: &str, now_ms: i64) -> Option<bool> {
    if c.query_row("SELECT 1 FROM picks WHERE track_id = ?1", params![track_id], |_| Ok(())).optional().ok()?.is_some() {
        return Some(true);
    }
    get(c, track_id, now_ms).map(|r| r.lyrics.is_some())
}

/// A lyrics result the user picked by hand. It wins over the automatic chain until a forced refetch.
pub fn get_pick(c: &Connection, track_id: &str) -> Option<LyricsResult> {
    let json: String = c
        .query_row("SELECT json FROM picks WHERE track_id = ?1", params![track_id], |r| r.get(0))
        .optional()
        .ok()??;
    let mut r: LyricsResult = serde_json::from_str(&json).ok()?;
    r.cached = true;
    Some(r)
}

pub fn put_pick(c: &Connection, r: &LyricsResult, now_ms: i64) -> rusqlite::Result<()> {
    c.execute(
        "INSERT OR REPLACE INTO picks (track_id, json, picked_at) VALUES (?1, ?2, ?3)",
        params![r.track_id, serde_json::to_string(r).unwrap_or_default(), now_ms],
    )?;
    Ok(())
}

pub fn delete_pick(c: &Connection, track_id: &str) {
    let _ = c.execute("DELETE FROM picks WHERE track_id = ?1", params![track_id]);
}

pub fn get_translation(c: &Connection, key: &str) -> Option<String> {
    c.query_row("SELECT json FROM translations WHERE key = ?1", params![key], |r| r.get(0)).optional().ok()?
}

pub fn put_translation(c: &Connection, key: &str, json: &str, now_ms: i64) {
    let _ = c.execute(
        "INSERT OR REPLACE INTO translations (key, json, fetched_at) VALUES (?1, ?2, ?3)",
        params![key, json, now_ms],
    );
}

pub fn clear(c: &Connection) -> rusqlite::Result<()> {
    c.execute("DELETE FROM lyrics", [])?;
    c.execute("DELETE FROM translations", [])?;
    let _ = c.execute_batch("VACUUM;");
    Ok(())
}

pub fn stats(c: &Connection) -> (i64, i64) {
    c.query_row("SELECT COUNT(*), COALESCE(SUM(LENGTH(json)),0) FROM lyrics", [], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap_or((0, 0))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::lyrics::model::*;
    #[test]
    fn ttl() {
        let c = open(Path::new(":memory:")).unwrap();
        let hit = LyricsResult {
            track_id: "a".into(),
            lyrics: Some(Lyrics::plain("lrclib", "x")),
            attempts: vec![],
            cached: false,
        };
        let miss = LyricsResult { track_id: "b".into(), lyrics: None, attempts: vec![], cached: false };
        put(&c, None, &hit, 0).unwrap();
        put(&c, None, &miss, 0).unwrap();
        assert!(get(&c, "a", 10 * 24 * 3600 * 1000).unwrap().cached);
        assert!(get(&c, "b", 2 * 3600 * 1000).is_some());
        assert!(get(&c, "b", 2 * 24 * 3600 * 1000).is_none());
        assert!(get(&c, "a", 31 * 24 * 3600 * 1000).is_none());
    }
    #[test]
    fn older_caches_expire_once() {
        let p = std::env::temp_dir().join(format!("topnote-cache-test-{}.db", std::process::id()));
        let _ = std::fs::remove_file(&p);
        let now = 100 * 24 * 3600 * 1000;
        let r = LyricsResult { track_id: "a".into(), lyrics: Some(Lyrics::plain("lrclib", "x")), attempts: vec![], cached: false };
        let gone = LyricsResult { track_id: "s".into(), lyrics: Some(Lyrics::plain("spotify", "x")), ..r.clone() };
        let c = open(&p).unwrap();
        put(&c, None, &r, now).unwrap();
        put(&c, None, &gone, now).unwrap();
        put_pick(&c, &LyricsResult { track_id: "p".into(), ..r.clone() }, now).unwrap();
        c.execute_batch("PRAGMA user_version = 0;").unwrap();
        drop(c);
        let c = open(&p).unwrap();
        assert!(get(&c, "a", now).is_none());
        assert!(get_pick(&c, "p").is_some());
        assert_eq!(stats(&c).0, 1); // the Spotify one is gone
        put(&c, None, &r, now).unwrap();
        drop(c);
        let c = open(&p).unwrap();
        assert!(get(&c, "a", now).is_some());
        drop(c);
        let _ = std::fs::remove_file(&p);
    }
    #[test]
    fn picks_override() {
        let c = open(Path::new(":memory:")).unwrap();
        let r = LyricsResult { track_id: "p".into(), lyrics: Some(Lyrics::plain("lrclib", "x")), attempts: vec![], cached: false };
        assert_eq!(found(&c, "p", 0), None);
        put_pick(&c, &r, 0).unwrap();
        assert_eq!(found(&c, "p", 0), Some(true));
        assert!(get_pick(&c, "p").unwrap().cached);
        delete_pick(&c, "p");
        assert!(get_pick(&c, "p").is_none());
    }
}
