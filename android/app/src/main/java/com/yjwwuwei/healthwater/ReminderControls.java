package com.yjwwuwei.healthwater;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.SystemClock;
import android.provider.Settings;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.UUID;
import org.json.*;

/** Mutations run under the same monitor as alarm delivery. A receipt and its state commit together. */
final class ReminderControls {
  static final long HOUR = 3_600_000L;
  private ReminderControls() {}

  static void validate(SharedPreferences p) {
    if (p.getInt("controlVersion", 1) != 1 ||
        (!p.contains("controlVersion") && p.contains("controlRevision")))
      throw new IllegalStateException("未知控制状态版本");
    if (p.getLong("pausedUntil", 0) < 0 || p.getLong("snoozeAt", 0) < 0 ||
        p.getInt("count", 0) < 0 || p.getLong("controlRevision", 0) < 0)
      throw new IllegalStateException("控制状态损坏");
    if (p.contains("controlVersion") && !p.contains("controlRevision"))
      throw new IllegalStateException("控制修订缺失");
    if (p.contains("pauseKind") && !(p.contains("pauseZone") && p.contains("pausedUntil") &&
        java.util.Arrays.asList("hour","today","until").contains(p.getString("pauseKind", ""))))
      throw new IllegalStateException("暂停来源缺失");
    if ("hour".equals(p.getString("pauseKind", "")) &&
        !(p.contains("pausedUntil") && p.contains("pauseElapsed") && p.contains("pauseBoot")))
      throw new IllegalStateException("时长暂停状态不完整");
  }

  static String canonicalZone(ZoneId zone) {
    String id = android.icu.util.TimeZone.getCanonicalID(zone.getId());
    // WebView's Intl reports UTC for both zero-offset TZDB groups.
    if ("Etc/GMT".equals(id)) return "Etc/UTC";
    return id != null ? id : zone.getId();
  }

  static long effectiveUntil(long wallEnd, long elapsedEnd, int savedBoot, long now, long elapsed, int boot) {
    if (savedBoot >= 0 && savedBoot == boot) return now + Math.max(0, elapsedEnd - elapsed);
    return Math.min(wallEnd, now + HOUR);
  }

  static long pausedUntil(Context c, long now) {
    SharedPreferences p = ReminderReceiver.prefs(c);
    validate(p);
    long end = p.getLong("pausedUntil", 0);
    if (end != 0 && "hour".equals(p.getString("pauseKind", "")))
      end = effectiveUntil(end, p.getLong("pauseElapsed", 0), p.getInt("pauseBoot", -1), now,
          SystemClock.elapsedRealtime(), boot(c));
    return end > now ? end : 0;
  }

  private static int boot(Context c) {
    return Settings.Global.getInt(c.getContentResolver(), Settings.Global.BOOT_COUNT, -1);
  }

  static SharedPreferences.Editor clearPause(SharedPreferences.Editor e) {
    return e.remove("pausedUntil").remove("pauseKind").remove("pauseZone").remove("pauseElapsed").remove("pauseBoot");
  }

  static void settleClock(Context c, long now) {
    SharedPreferences p = ReminderReceiver.prefs(c);
    long until = pausedUntil(c, now);
    if (!p.contains("pausedUntil")) return;
    if (until == 0) {
      ReminderJournal.record(c, "control", "EXPIRED", false);
      RhythmAlarms.commit(clearPause(p.edit()).putLong("controlRevision", p.getLong("controlRevision", 0) + 1)
          .putInt("controlVersion", 1));
    } else if ("hour".equals(p.getString("pauseKind", ""))) {
      int boot = boot(c);
      if (boot != p.getInt("pauseBoot", -1) || Math.abs(until - p.getLong("pausedUntil", 0)) > 1000)
        RhythmAlarms.commit(p.edit().putLong("pausedUntil", until).putInt("pauseBoot", boot)
            .putLong("pauseElapsed", SystemClock.elapsedRealtime() + until - now));
    }
  }

  static JSONObject projection(Context c) throws JSONException {
    SharedPreferences p = ReminderReceiver.prefs(c);
    validate(p);
    return new JSONObject().put("revision", p.getLong("controlRevision", 0))
        .put("zone", p.getString("pauseZone", "")).put("kind", p.getString("pauseKind", ""))
        .put("event", p.getString("shownId", p.getString("nextId", "")));
  }

  static JSONObject snoozeFromNotification(SharedPreferences p, String event) throws JSONException {
    return new JSONObject().put("kind", "snooze").put("event", event)
        .put("id", UUID.nameUUIDFromBytes(event.getBytes(StandardCharsets.UTF_8)).toString())
        .put("scope", p.getString("rhythmScope", "")).put("generation", p.getLong("generation", 0))
        .put("revision", p.getLong("shownRevision", 0));
  }

  static long execute(Context c, JSONObject command) throws JSONException {
    synchronized (RhythmAlarms.class) {
      SharedPreferences p = ReminderReceiver.prefs(c);
      validate(p);
      String scope = command.getString("scope"), id = command.getString("id"), kind = command.getString("kind");
      if (!RhythmAlarms.unlocked(c) || scope.isEmpty() || !scope.equals(p.getString("rhythmScope","")) ||
          !id.matches("[A-Za-z0-9_-]{1,100}")) throw new IllegalArgumentException("资料或命令标识无效");
      long revision = command.getLong("revision"), generation = command.getLong("generation");
      String zone = command.optString("zone", ""), event = command.optString("event", "");
      long end = command.optLong("until", 0), now = System.currentTimeMillis();
      String signature = new JSONArray().put(generation).put(revision).put(kind).put(end).put(zone).put(event).toString();
      JSONArray receipts = new JSONArray(p.getString("controlReceipts", "[]"));
      for (int i = 0; i < receipts.length(); i++) {
        JSONObject prior = receipts.getJSONObject(i);
        if (id.equals(prior.getString("id"))) {
          if (!signature.equals(prior.getString("signature"))) throw new IllegalArgumentException("命令标识重复且内容不同");
          return prior.getLong("result");
        }
      }
      if (p.getBoolean("dirty", false) || generation != p.getLong("generation", 0) ||
          revision != p.getLong("controlRevision", 0)) throw new IllegalStateException("控制或作息已变化，请刷新");
      SharedPreferences.Editor edit = p.edit();
      switch (kind) {
        case "hour": case "today": case "until":
          ZoneId source = ZoneId.of(zone);
          if (!canonicalZone(source).equals(canonicalZone(ZoneId.systemDefault())))
            throw new IllegalStateException("时区已变化，请重新预览");
          if (kind.equals("hour")) end = now + HOUR;
          if (kind.equals("today") && end != Instant.ofEpochMilli(now).atZone(source).toLocalDate()
              .plusDays(1).atStartOfDay(source).toInstant().toEpochMilli())
            throw new IllegalArgumentException("当地日期已变化，请重新预览");
          if (end <= now || end > now + 366L * 24 * HOUR) throw new IllegalArgumentException("暂停时间超出未来一年");
          clearPause(edit).putLong("pausedUntil", end).putString("pauseKind", kind).putString("pauseZone", zone)
              .remove("snoozeAt");
          if (kind.equals("hour")) edit.putLong("pauseElapsed", SystemClock.elapsedRealtime() + HOUR)
              .putInt("pauseBoot", boot(c));
          break;
        case "resume":
          clearPause(edit);
          break;
        case "snooze":
          boolean shown = !event.isEmpty() && event.equals(p.getString("shownId", ""));
          if ((!shown && (event.isEmpty() || !event.equals(p.getString("nextId", "")))) ||
              !p.getBoolean("enabled", false) || pausedUntil(c, now) > 0 || !ReminderReceiver.allowed(c)
              || new JSONObject(p.getString("rhythmFacts", "{}")).getBoolean("hold"))
            throw new IllegalStateException("稍后动作已失效");
          edit.putLong("snoozeAt", (shown ? now : Math.max(now, p.getLong("nextAt", 0))) + 15 * 60000L);
          break;
        case "cancelSnooze":
          edit.remove("snoozeAt"); break;
        default: throw new IllegalArgumentException("未知控制");
      }
      long result = revision + 1;
      while (receipts.length() >= 32) receipts.remove(0);
      receipts.put(new JSONObject().put("id", id).put("signature", signature).put("result", result));
      try {
        RhythmAlarms.commit(edit.putInt("controlVersion", 1).putLong("controlRevision", result)
            .putString("controlReceipts", receipts.toString()));
      } catch (IllegalStateException writeFailure) {
        RhythmAlarms.failClosed(c);
        throw writeFailure;
      }
      String reason = kind.equals("resume") ? "RESUMED" : kind.equals("snooze") ? "SNOOZE" :
          kind.equals("cancelSnooze") ? "CANCELLED" : "PAUSED";
      ReminderJournal.record(c, "control", reason, false);
      try {
        RhythmAlarms.withdraw(c);
        RhythmAlarms.schedule(c);
      } catch (RuntimeException | JSONException failure) {
        RhythmAlarms.failClosed(c);
        throw failure;
      }
      return result;
    }
  }
}
