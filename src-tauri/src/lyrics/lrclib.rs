use super::lrc::parse_lrc;
use super::model::*;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::cmp::Reverse;
use std::time::Duration;

const UA: &str = "TopNote/1.0.2 (https://github.com/imad-mahm/TopNote)";

/// The parts of a Lyricsfile (LRCLIB's YAML format) that carry timing.
#[derive(Deserialize)]
struct Lyricsfile {
    lines: Option<Vec<FileLine>>,
}

#[derive(Deserialize)]
struct FileLine {
    text: Option<String>,
    start_ms: Option<i64>,
    end_ms: Option<i64>,
    words: Option<Vec<FileWord>>,
}

#[derive(Deserialize)]
struct FileWord {
    text: String,
    start_ms: i64,
}

/// Lines with word timing, or None if the file has none (or can't be read).
fn parse_lyricsfile(src: &str) -> Option<Vec<Line>> {
    let file: Lyricsfile = serde_saphyr::from_str(src).ok()?;
    let mut lines: Vec<Line> = file
        .lines?
        .into_iter()
        .filter_map(|l| {
            let words: Vec<Word> =
                l.words.unwrap_or_default().into_iter().map(|w| Word { start_ms: w.start_ms, text: w.text }).collect();
            let text = l.text.unwrap_or_else(|| words.iter().map(|w| w.text.as_str()).collect());
            Some(Line { start_ms: l.start_ms?, end_ms: l.end_ms, text, words: (!words.is_empty()).then_some(words) })
        })
        .collect();
    lines.sort_by_key(|l| l.start_ms);
    lines.iter().any(|l| l.words.is_some()).then_some(lines)
}

pub fn to_lyrics(v: &Value, duration_ms: i64) -> Option<Lyrics> {
    if v["instrumental"].as_bool() == Some(true) {
        return Some(Lyrics::instrumental("lrclib"));
    }
    if v["hasWordSync"].as_bool() == Some(true) {
        if let Some(mut lines) = v["lyricsfile"].as_str().and_then(parse_lyricsfile) {
            fill_ends(&mut lines, duration_ms);
            return Some(Lyrics::new("lrclib", SyncType::Word, lines));
        }
    }
    if let Some(s) = v["syncedLyrics"].as_str().filter(|s| !s.trim().is_empty()) {
        let mut lines = parse_lrc(s);
        if !lines.is_empty() {
            fill_ends(&mut lines, duration_ms);
            return Some(Lyrics::new("lrclib", SyncType::Line, lines));
        }
    }
    v["plainLyrics"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .map(|s| Lyrics::plain("lrclib", s))
}

/// How good an entry is: 3 word-timed, 2 line-timed, 1 plain or instrumental, 0 nothing.
fn rank(v: &Value) -> u8 {
    let has = |k: &str| v[k].as_str().is_some_and(|s| !s.trim().is_empty());
    if v["hasWordSync"].as_bool() == Some(true) {
        3
    } else if has("syncedLyrics") {
        2
    } else if has("plainLyrics") || v["instrumental"].as_bool() == Some(true) {
        1
    } else {
        0
    }
}

fn same_title(a: &str, b: &str) -> bool {
    let norm = |s: &str| s.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect::<String>();
    norm(a) == norm(b)
}

/// The best search hit within ±2 s of the song. It replaces an exact match only when it is better timed and
/// has the same title.
fn pick(exact: Option<Value>, list: Vec<Value>, title: &str, dur: i64) -> Option<Value> {
    let diff = |v: &Value| (v["duration"].as_f64().unwrap_or(0.0).round() as i64 - dur).abs();
    let best = list
        .into_iter()
        .filter(|v| dur <= 0 || diff(v) <= 2)
        .filter(|v| exact.is_none() || same_title(v["trackName"].as_str().unwrap_or_default(), title))
        .min_by_key(|v| (Reverse(rank(v)), diff(v)));
    match (exact, best) {
        (Some(e), Some(b)) => Some(if rank(&b) > rank(&e) { b } else { e }),
        (e, b) => e.or(b),
    }
}

async fn search_list(http: &reqwest::Client, query: &[(&str, &str)], limit: Duration) -> PResult<Vec<Value>> {
    let resp =
        http.get("https://lrclib.net/api/search").header("User-Agent", UA).query(query).timeout(limit).send().await?;
    if !resp.status().is_success() {
        return Err(ProviderError::new(format!("LRCLIB search {}", resp.status())));
    }
    Ok(resp.json().await?)
}

pub async fn fetch(http: &reqwest::Client, meta: &TrackMeta, word_sync: bool) -> PResult<Option<Lyrics>> {
    let dur = (meta.duration_ms as f64 / 1000.0).round() as i64;
    let resp = http
        .get("https://lrclib.net/api/get")
        .header("User-Agent", UA)
        .query(&[
            ("track_name", meta.title.as_str()),
            ("artist_name", meta.artist()),
            ("album_name", meta.album.as_str()),
            ("duration", &dur.to_string()),
        ])
        .send()
        .await?;
    let exact = match resp.status().as_u16() {
        200 => Some(resp.json::<Value>().await?).filter(|v| rank(v) > 0),
        s if s >= 500 => return Err(ProviderError::new(format!("LRCLIB {s}"))),
        _ => None,
    };
    if let Some(v) = &exact {
        if v["instrumental"].as_bool() == Some(true) || rank(v) >= if word_sync { 3 } else { 2 } {
            return Ok(to_lyrics(v, meta.duration_ms));
        }
    }

    // Another upload of the same song may be better timed. With an exact match in hand, don't wait long for it.
    let limit = Duration::from_millis(if exact.is_some() { 2000 } else { 4000 });
    let query = [("track_name", meta.title.as_str()), ("artist_name", meta.artist())];
    let list = match search_list(http, &query, limit).await {
        Ok(l) => l,
        Err(_) if exact.is_some() => vec![],
        Err(e) => return Err(e),
    };
    Ok(pick(exact, list, &meta.title, dur).and_then(|v| to_lyrics(&v, meta.duration_ms)))
}

/// A search hit the user can pick by hand.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Candidate {
    pub provider: String,
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: i64,
    pub synced: bool,
    pub has_plain: bool,
    pub instrumental: bool,
    /// First couple of lyric lines, to tell versions apart.
    pub preview: String,
}

fn candidate(v: &Value) -> Option<Candidate> {
    let synced = v["syncedLyrics"].as_str().map(|s| !s.trim().is_empty()).unwrap_or(false);
    let plain = v["plainLyrics"].as_str().unwrap_or_default();
    let preview = plain.lines().filter(|l| !l.trim().is_empty()).take(2).collect::<Vec<_>>().join(" / ");
    Some(Candidate {
        provider: "lrclib".into(),
        id: v["id"].as_i64()?.to_string(),
        title: v["trackName"].as_str().unwrap_or_default().into(),
        artist: v["artistName"].as_str().unwrap_or_default().into(),
        album: v["albumName"].as_str().unwrap_or_default().into(),
        duration_ms: (v["duration"].as_f64().unwrap_or(0.0) * 1000.0).round() as i64,
        synced,
        has_plain: !plain.trim().is_empty(),
        instrumental: v["instrumental"].as_bool() == Some(true),
        preview,
    })
}

/// Free-text search, synced results first.
pub async fn search(http: &reqwest::Client, q: &str) -> PResult<Vec<Candidate>> {
    let list = search_list(http, &[("q", q)], Duration::from_secs(20)).await?;
    let mut out: Vec<Candidate> = list.iter().filter_map(candidate).collect();
    out.sort_by_key(|c| !c.synced);
    out.truncate(30);
    Ok(out)
}

pub async fn get_by_id(http: &reqwest::Client, id: &str, duration_ms: i64) -> PResult<Option<Lyrics>> {
    let id: i64 = id.parse().map_err(|_| ProviderError::new("bad LRCLIB id"))?;
    let resp = http.get(format!("https://lrclib.net/api/get/{id}")).header("User-Agent", UA).send().await?;
    if resp.status().as_u16() == 404 {
        return Ok(None);
    }
    if !resp.status().is_success() {
        return Err(ProviderError::new(format!("LRCLIB {}", resp.status())));
    }
    let v: Value = resp.json().await?;
    Ok(to_lyrics(&v, duration_ms))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn candidate_parse() {
        let v = serde_json::json!({"id": 7, "trackName": "T", "artistName": "A", "albumName": "B", "duration": 201.4,
            "instrumental": false, "plainLyrics": "one\n\ntwo\nthree", "syncedLyrics": "[00:01.00]one"});
        let c = candidate(&v).unwrap();
        assert_eq!(c.id, "7");
        assert_eq!(c.duration_ms, 201400);
        assert!(c.synced);
        assert_eq!(c.preview, "one / two");
    }

    #[test]
    fn word_timed_file() {
        let file = "version: '1.0'\nmetadata:\n  title: T\nlines:\n- text: I've been\n  start_ms: 1000\n  end_ms: 2000\n  words:\n  - text: 'I''ve '\n    start_ms: 1010\n  - text: been\n    start_ms: 1500\n- text: '1999'\n  start_ms: 3000\nplain: |-\n  I've been\n  1999\n";
        let v = serde_json::json!({"hasWordSync": true, "lyricsfile": file, "syncedLyrics": "[00:01.00]I've been"});
        let l = to_lyrics(&v, 5000).unwrap();
        assert_eq!(l.sync, SyncType::Word);
        assert_eq!(l.lines[0].words.as_ref().unwrap()[0], Word { start_ms: 1010, text: "I've ".into() });
        assert_eq!((l.lines[0].end_ms, l.lines[1].end_ms), (Some(2000), Some(5000)));
        assert!(l.lines[1].words.is_none());
        // unreadable file: the line-timed lyrics still work
        let v = serde_json::json!({"hasWordSync": true, "lyricsfile": "lines: [", "syncedLyrics": "[00:01.00]I've been"});
        assert_eq!(to_lyrics(&v, 5000).unwrap().sync, SyncType::Line);
    }

    #[test]
    fn better_timed_upload_replaces_the_exact_match() {
        let e = |id: i64, title: &str, dur: f64, synced: &str, word: bool| {
            serde_json::json!({"id": id, "trackName": title, "duration": dur, "plainLyrics": "x", "syncedLyrics": synced, "hasWordSync": word})
        };
        let id = |v: Option<Value>| v.unwrap()["id"].as_i64().unwrap();
        let plain = || Some(e(1, "Song", 200.0, "", false));
        let list = || vec![e(2, "Song", 201.0, "s", false), e(3, "song!", 202.0, "s", true), e(4, "Song", 230.0, "s", true), e(5, "Song (Remix)", 200.0, "s", true)];
        assert_eq!(id(pick(plain(), list(), "Song", 200)), 3); // word-timed, right length, same title
        assert_eq!(id(pick(plain(), vec![], "Song", 200)), 1);
        assert_eq!(id(pick(Some(e(9, "Song", 200.0, "s", false)), vec![e(2, "Song", 200.0, "s", false)], "Song", 200)), 9);
        assert_eq!(id(pick(None, vec![e(5, "Song (Remix)", 200.0, "s", false)], "Song", 200)), 5);
        assert!(pick(None, vec![e(4, "Song", 230.0, "s", true)], "Song", 200).is_none());
    }
}
