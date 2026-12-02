package com.yjwwuwei.healthwater;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.UserManager;
import java.time.*;
import org.json.*;

/** The preference file is an execution cache. No drink entities or quantities are written here. */
final class RhythmAlarms {
  private RhythmAlarms() {}

  private static SharedPreferences prefs(Context c) {
    return ReminderReceiver.prefs(c);
  }

  static boolean managed(Context c) {
    return prefs(c).contains("rhythmConfig") || prefs(c).contains("controlVersion") || prefs(c).contains("controlRevision") || prefs(c).contains("pausedUntil") || prefs(c).getBoolean("dirty", false);
  }

  static boolean unlocked(Context c) {
    return c.getSystemService(UserManager.class).isUserUnlocked();
  }

  static boolean permission(Context c) {
    return Build.VERSION.SDK_INT < 33
        || c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
            == PackageManager.PERMISSION_GRANTED;
  }

  static void commit(SharedPreferences.Editor e) {
    if (!e.commit()) throw new IllegalStateException("本机提醒状态写入失败");
  }

  private static PendingIntent pending(Context c, String action, String id, int flags) {
    if (id.isEmpty()) return null;
    Intent intent =
        new Intent(c, ReminderReceiver.class)
            .setAction(action)
            .setData(
                new Uri.Builder().scheme("water-rhythm").authority("event").appendPath(id).build());
    return PendingIntent.getBroadcast(
        c,
        ReminderReceiver.FIRE.equals(action) ? 30 : 32,
        intent,
        flags | PendingIntent.FLAG_IMMUTABLE);
  }

  static boolean armed(Context c) {
    return pending(
            c,
            ReminderReceiver.FIRE,
            prefs(c).getString("nextId", ""),
            PendingIntent.FLAG_NO_CREATE)
        != null;
  }

  private static void cancel(Context c, String action, String key) {
    PendingIntent pi =
        pending(c, action, prefs(c).getString(key, ""), PendingIntent.FLAG_NO_CREATE);
    if (pi != null) {
      if (action.equals(ReminderReceiver.FIRE)) c.getSystemService(AlarmManager.class).cancel(pi);
      pi.cancel();
    }
  }

  static void withdraw(Context c) {
    cancel(c, ReminderReceiver.SNOOZE, "shownId");
    c.getSystemService(NotificationManager.class).cancel(30);
    commit(prefs(c).edit().remove("shownId"));
  }

  private static void disarm(Context c) {
    cancel(c, ReminderReceiver.FIRE, "nextId");
    PendingIntent old = ReminderReceiver.alarmIntent(c, PendingIntent.FLAG_NO_CREATE);
    if (old != null) {
      c.getSystemService(AlarmManager.class).cancel(old);
      old.cancel();
    }
    commit(prefs(c).edit().putLong("nextAt", 0).remove("nextId"));
  }

  static synchronized void invalidate(Context c) {
    SharedPreferences p = prefs(c);
    if (!managed(c) && !p.getBoolean("enabled", false)) return;
    commit(
        p.edit()
            .putBoolean("dirty", true)
            .putLong("fence", p.getLong("fence", 0) + 1)
            .putString("reason", "STALE"));
    disarm(c);
    withdraw(c);
  }

  static JSONObject history(Context c) throws JSONException {
    SharedPreferences p = prefs(c);
    return new JSONObject()
        .put("lastSentAt", p.getLong("lastSentAt", 0))
        .put("lastId", p.getString("lastId", ""))
        .put("countDay", p.getString("countDay", ""))
        .put("count", p.getInt("count", 0))
        .put("snoozeAt", p.getLong("snoozeAt", 0))
        .put("pausedUntil", ReminderControls.pausedUntil(c, System.currentTimeMillis()));
  }

  private static JSONObject daily(JSONObject config) throws JSONException {
    JSONArray days = new JSONArray();
    for (int d = 1; d <= 7; d++) days.put(d);
    JSONObject window =
        new JSONObject()
            .put("days", days)
            .put("start", config.getString("start"))
            .put("end", config.getString("end"));
    return new JSONObject()
        .put("version", 1)
        .put("awake", new JSONArray().put(window))
        .put("quiet", new JSONArray());
  }

  static synchronized void apply(
      Context c, JSONObject config, JSONObject facts, long fence, String profile, String goalDay)
      throws JSONException {
    SharedPreferences p = prefs(c);
    if (!unlocked(c) || fence != p.getLong("fence", 0))
      throw new IllegalStateException("执行摘要已失效，请重读");
    if (facts.getInt("revision") != 1 || facts.getString("scope").isEmpty())
      throw new IllegalArgumentException("未知摘要版本");
    String raw = config.toString(), scope = facts.getString("scope");
    boolean newScope = !scope.equals(p.getString("rhythmScope", ""));
    boolean sameLegacyProfile = p.getString("rhythmScope", "").isEmpty()
        && profile.equals(p.getString("profile", "guest"));
    boolean resetControls = newScope && !sameLegacyProfile;
    boolean wasDirty = p.getBoolean("dirty", false);
    boolean changed = newScope || !raw.equals(p.getString("rhythmConfig", ""));
    SharedPreferences.Editor e = p.edit();
    if (changed) {
      disarm(c);
      withdraw(c);
      e.putLong("generation", p.getLong("generation", 0) + 1);
      if (resetControls || !config.getBoolean("enabled") || facts.getBoolean("hold")) e.remove("snoozeAt");
    }
    if (resetControls)
      ReminderControls.clearPause(e).remove("controlReceipts").remove("lastTestId").remove("testFeedback").remove("controlRevision").remove("controlVersion").remove("shownRevision").remove("lastSentAt")
          .remove("lastId")
          .remove("count")
          .remove("countDay")
          .remove("pausedUntil");
    commit(
        e.putString("rhythmConfig", raw)
            .putString("rhythmFacts", facts.toString())
            .putString("rhythmScope", scope)
            .putString("profile", profile)
            .putString("goalMetDay", goalDay)
            .putBoolean("enabled", config.getBoolean("enabled"))
            .putBoolean("dirty", false));
    if (changed) ReminderJournal.record(c, "config", "SAVED", false);
    schedule(c);
    if (changed || wasDirty) ReminderJournal.record(c, "sync", "SYNCED", false);
  }

  static synchronized void off(Context c) throws JSONException {
    SharedPreferences p = prefs(c);
    SharedPreferences.Editor e = p.edit();
    if (p.contains("rhythmConfig")) {
      JSONObject config = new JSONObject(p.getString("rhythmConfig", "{}"));
      e.putString("rhythmConfig", config.put("enabled", false).toString());
    }
    commit(
        e.putBoolean("enabled", false)
            .putBoolean("dirty", false)
            .putString("reason", "DISABLED")
            .putLong("fence", p.getLong("fence", 0) + 1)
            .putLong("generation", p.getLong("generation", 0) + 1)
            .remove("snoozeAt"));
    disarm(c);
    withdraw(c);
  }

  private static JSONObject decide(Context c, long now, JSONObject event) throws JSONException {
    SharedPreferences p = prefs(c);
    JSONObject config = new JSONObject(p.getString("rhythmConfig", "{}"));
    JSONObject facts = new JSONObject(p.getString("rhythmFacts", "{}"));
    JSONObject rhythm = config.has("rhythm") ? config.getJSONObject("rhythm") : daily(config);
    JSONObject in =
        new JSONObject()
            .put("now", now)
            .put("zone", ZoneId.systemDefault().getId())
            .put("generation", p.getLong("generation", 0))
            .put("enabled", p.getBoolean("enabled", false))
            .put("permission", permission(c))
            .put("channel", ReminderReceiver.allowed(c))
            .put("guard", config.has("guard") ? config.get("guard") : null)
            .put("interval", config.getInt("intervalMinutes"))
            .put("rhythm", rhythm)
            .put("facts", facts)
            .put("history", history(c));
    if (event != null) in.put("event", event);
    return new RhythmRule(in).decide();
  }

  static synchronized void schedule(Context c) throws JSONException {
    SharedPreferences p = prefs(c);
    if (p.getBoolean("dirty", false) || !unlocked(c)) {
      disarm(c);
      withdraw(c);
      commit(p.edit().putString("reason", "STALE"));
      return;
    }
    long priorAt = p.getLong("nextAt", 0);
    String priorReason = p.getString("reason", "");
    ReminderControls.settleClock(c, System.currentTimeMillis());
    JSONObject decision = decide(c, System.currentTimeMillis(), null);
    String reason = decision.getString("reason");
    if (!reason.equals("WAIT") && !reason.equals("CAP")) withdraw(c);
    String id = decision.isNull("eventId") ? "" : decision.getString("eventId");
    long at = decision.optLong("nextAt", 0);
    if (id.isEmpty() || !id.equals(p.getString("nextId", "")) || !armed(c)) {
      disarm(c);
      if (at > 0) {
        PendingIntent pi = pending(c, ReminderReceiver.FIRE, id, PendingIntent.FLAG_UPDATE_CURRENT);
        try {
          c.getSystemService(AlarmManager.class)
              .setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
          commit(p.edit().putLong("nextAt", at).putString("nextId", id));
        } catch (RuntimeException error) {
          pi.cancel();
          throw error;
        }
      }
    }
    commit(p.edit().putString("reason", reason));
    if (priorAt != at || !priorReason.equals(reason))
      ReminderJournal.record(c, at > 0 ? "schedule" : "suppress", reason, false);
  }

  private static void rejectedEvent(Context c, String id) {
    String scope = prefs(c).getString("rhythmScope", "");
    if (!scope.isEmpty() && id != null && id.startsWith(scope + "|"))
      ReminderJournal.record(c, "reject", "OLD_EVENT", false);
  }

  static synchronized void receive(Context c, Intent intent) throws JSONException {
    if (!unlocked(c)) return;
    String action = intent.getAction();
    SharedPreferences p = prefs(c);
    String id = intent.getData() == null ? null : intent.getData().getLastPathSegment();
    long now = System.currentTimeMillis();
    if (ReminderReceiver.FIRE.equals(action)) {
      if (id == null || !id.equals(p.getString("nextId", ""))) { rejectedEvent(c, id); return; }
      long at = p.getLong("nextAt", 0);
      disarm(c);
      if (!p.getBoolean("dirty", false)) {
        JSONObject event = new JSONObject().put("id", id).put("at", at);
        JSONObject decision = decide(c, now, event);
        if (decision.getString("action").equals("send")) {
          String day =
              Instant.ofEpochMilli(now).atZone(ZoneId.systemDefault()).toLocalDate().toString();
          int count = day.equals(p.getString("countDay", "")) ? p.getInt("count", 0) : 0;
          withdraw(c);
          commit(
              p.edit()
                  .putString("lastId", id)
                  .putLong("lastSentAt", now)
                  .putInt("count", count + 1)
                  .putString("countDay", day)
                  .putLong("shownRevision", p.getLong("controlRevision", 0))
                  .putString("shownId", id)
                  .remove("snoozeAt"));
          boolean submitted = ReminderReceiver.show(
              c, pending(c, ReminderReceiver.SNOOZE, id, PendingIntent.FLAG_UPDATE_CURRENT));
          ReminderJournal.record(c, "delivery", submitted ? "SUBMITTED" : "FAILED", submitted);
        } else ReminderJournal.record(c, "suppress", decision.getString("reason"), false);
      }
    } else if (ReminderReceiver.SNOOZE.equals(action)) {
      if (id == null || !id.equals(p.getString("shownId", ""))) { rejectedEvent(c, id); return; }
      try { ReminderControls.execute(c, ReminderControls.snoozeFromNotification(p, id)); }
      catch (IllegalStateException | IllegalArgumentException rejected) { withdraw(c); }
      return;
    } else {
      ReminderJournal.record(c, "system", "SYSTEM", false);
      // The OS may have dropped the actual alarm while its PendingIntent still exists.
      disarm(c);
      withdraw(c);
      commit(p.edit().putLong("generation", p.getLong("generation", 0) + 1));
    }
    schedule(c);
  }

  static synchronized void failClosed(Context c) {
    ReminderJournal.record(c, "fault", "FAILED", false);
    try { invalidate(c); }
    finally {
      try { disarm(c); } finally { withdraw(c); }
    }
  }
}
