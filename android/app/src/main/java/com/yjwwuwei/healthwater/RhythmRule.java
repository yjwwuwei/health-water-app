package com.yjwwuwei.healthwater;

import java.time.*;
import java.util.*;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Native adapter for contracts/reminder-rhythm.json. All clock and platform inputs are explicit.
 */
final class RhythmRule {
  private static final int WEEK = 7 * 1440;
  private final JSONObject input, facts, history;
  private final long now, generation;
  private int cooldown = 30, cap = 4;
  private final ZoneId zone;
  private final boolean[] awake = new boolean[WEEK],
      quiet = new boolean[WEEK],
      slots = new boolean[WEEK];

  RhythmRule(JSONObject input) throws JSONException {
    this.input = input;
    this.facts = input.getJSONObject("facts");
    this.history = input.getJSONObject("history");
    this.now = input.getLong("now");
    this.generation = input.getLong("generation");
    this.zone = ZoneId.of(input.getString("zone"));
  }

  private int minute(String text) {
    if (!text.matches("(?:[01][0-9]|2[0-3]):[0-5][0-9]"))
      throw new IllegalArgumentException("time");
    return LocalTime.parse(text).toSecondOfDay() / 60;
  }

  private void cover(JSONArray rows, boolean[] mask) throws JSONException {
    if (rows.length() > 8) throw new IllegalArgumentException("window limit");
    for (int r = 0; r < rows.length(); r++) {
      JSONObject row = rows.getJSONObject(r);
      int start = minute(row.getString("start")), end = minute(row.getString("end"));
      if (start == end) throw new IllegalArgumentException("empty interval");
      JSONArray days = row.getJSONArray("days");
      if (days.length() == 0 || days.length() > 7) throw new IllegalArgumentException("days");
      Set<Integer> seen = new HashSet<>();
      for (int d = 0; d < days.length(); d++) {
        int day = days.getInt(d);
        if (day < 1 || day > 7 || !seen.add(day)) throw new IllegalArgumentException("weekday");
        int first = (day - 1) * 1440 + start;
        for (int n = 0; n < (end - start + 1440) % 1440; n++) mask[(first + n) % WEEK] = true;
      }
    }
  }

  private void calendar() throws JSONException {
    if (input.has("guard")) {
      JSONObject guard = input.getJSONObject("guard");
      if (!(guard.get("cooldownMinutes") instanceof Number) || !(guard.get("dailyLimit") instanceof Number))
        throw new IllegalArgumentException("invalid guard type");
      double minutes = guard.getDouble("cooldownMinutes"), limit = guard.getDouble("dailyLimit");
      if (!(minutes == 30 || minutes == 60 || minutes == 120) || limit < 1 || limit > 4 || limit != Math.floor(limit))
        throw new IllegalArgumentException("invalid guard");
      cooldown = (int) minutes; cap = (int) limit;
    }
    JSONObject rhythm = input.getJSONObject("rhythm");
    int interval = input.getInt("interval");
    if (rhythm.getInt("version") != 1 || !Arrays.asList(30, 60, 90, 120).contains(interval))
      throw new IllegalArgumentException("unsupported rhythm");
    cover(rhythm.getJSONArray("awake"), awake);
    cover(rhythm.getJSONArray("quiet"), quiet);
    int first = 0, consecutive = 0;
    for (int i = 0; i < WEEK; i++)
      if (awake[i] && !awake[(i + WEEK - 1) % WEEK]) {
        first = i;
        break;
      }
    for (int n = 0; n < WEEK; n++) {
      int i = (first + n) % WEEK;
      if (!awake[i]) consecutive = 0;
      else if (consecutive++ % interval == 0 && !quiet[i]) slots[i] = true;
    }
  }

  private ZonedDateTime local(long at) {
    return Instant.ofEpochMilli(at).atZone(zone);
  }

  private String id(long at) {
    return facts.optString("scope") + "|" + generation + "|" + input.optString("zone") + "|" + at;
  }

  private String gate(long at) throws JSONException {
    ZonedDateTime wall = local(at);
    String day = wall.toLocalDate().toString();
    int index =
        (wall.getDayOfWeek().getValue() - 1) * 1440 + wall.toLocalTime().toSecondOfDay() / 60;
    if (at < history.getLong("pausedUntil")) return "PAUSED";
    if (quiet[index]) return "QUIET";
    if (!awake[index]) return "ASLEEP";
    String fact = facts.getJSONObject("days").optString(day, "");
    if (fact.isEmpty()) return "STALE";
    if (fact.equals("medical")) return "MEDICAL";
    if (fact.equals("reached")) return "GOAL";
    if (!fact.equals("open")) return "UNKNOWN";
    long last = facts.getLong("lastRecordAt");
    if (last != 0 && at < last + cooldown * 60000L) return "COOLDOWN";
    if (day.equals(history.getString("countDay")) && history.getInt("count") >= cap) return "CAP";
    return null;
  }

  private SortedSet<Long> candidates(LocalDate day) throws JSONException {
    SortedSet<Long> times = new TreeSet<>();
    int first = (day.getDayOfWeek().getValue() - 1) * 1440;
    for (int m = 0; m < 1440; m++) {
      if (!slots[first + m]) continue;
      LocalDateTime wall = day.atTime(m / 60, m % 60);
      List<ZoneOffset> offsets = zone.getRules().getValidOffsets(wall);
      if (!offsets.isEmpty()) times.add(wall.toInstant(offsets.get(0)).toEpochMilli());
    }
    long snooze = history.getLong("snoozeAt");
    if (snooze > 0 && local(snooze).toLocalDate().equals(day) && gate(snooze) == null)
      times.add(snooze);
    return times;
  }

  private JSONObject result(String action, String reason, Long at) throws JSONException {
    return new JSONObject()
        .put("action", action)
        .put("reason", reason)
        .put("generation", generation)
        .put("nextAt", at == null ? JSONObject.NULL : at)
        .put("eventId", at == null ? JSONObject.NULL : id(at));
  }

  private JSONObject stop(String reason) throws JSONException {
    return result("suppress", reason, null);
  }

  JSONObject decide() throws JSONException {
    if (facts.getBoolean("hold")) return stop("MEDICAL");
    if (!input.getBoolean("enabled")) return stop("DISABLED");
    if (!input.getBoolean("permission")) return stop("PERMISSION");
    if (!input.getBoolean("channel")) return stop("CHANNEL");
    if (facts.optString("scope").isEmpty()) return stop("STALE");
    try {
      calendar();
    } catch (IllegalArgumentException | JSONException invalid) {
      return stop("VERSION");
    }
    long lastSentAt = history.getLong("lastSentAt");
    boolean rolledBack = lastSentAt > now;
    LocalDate today = local(now).toLocalDate();
    String current = rolledBack ? "CLOCK" : gate(now);
    JSONObject event = input.optJSONObject("event");
    if (event != null) {
      if (rolledBack) return stop("CLOCK");
      long at = event.getLong("at");
      if (!event.getString("id").equals(id(at))) return stop("OLD_EVENT");
      if (history.getString("lastId").equals(id(at)) || at <= history.getLong("lastSentAt"))
        return stop("DUPLICATE");
      if (now - at > 10 * 60000L) return stop("EXPIRED");
      if (at <= now) {
        if (current != null) return stop(current);
        if (at < history.getLong("snoozeAt")) return stop("PAUSED");
        if (!candidates(today).contains(at) || gate(at) != null) return stop("OLD_EVENT");
        return result("send", "DUE", at);
      }
    }
    for (int d = 0; d < 7; d++) {
      for (long at : candidates(today.plusDays(d))) {
        if (at > Math.max(now, lastSentAt) && at >= history.getLong("snoozeAt") && gate(at) == null)
          return result("defer", current == null ? "WAIT" : current, at);
      }
    }
    if (!facts.getJSONObject("days").has(today.toString())) return stop("STALE");
    return stop(
        current == null || current.equals("ASLEEP") || current.equals("QUIET")
            ? "NO_SLOT"
            : current);
  }
}
