package com.yjwwuwei.healthwater;

import android.content.Context;
import android.content.SharedPreferences;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.json.*;

/** Disposable explanation copy. No method opens the execution preference file for writing. */
final class ReminderJournal {
  static final int LIMIT = 200;
  static final long WEEK = 7L * 86400000;
  private static boolean writeFailed;
  private ReminderJournal() {}

  private static SharedPreferences file(Context c) {
    return c.getSharedPreferences("water-reminder-explanations-v1", Context.MODE_PRIVATE);
  }

  private static String owner(String scope) {
    return UUID.nameUUIDFromBytes(scope.getBytes(StandardCharsets.UTF_8)).toString();
  }

  static JSONArray recent(JSONArray entries, long now) throws JSONException {
    JSONArray keep = new JSONArray();
    for (int i = Math.max(0, entries.length() - LIMIT); i < entries.length(); i++) {
      JSONObject row = entries.getJSONObject(i);
      long at = row.getLong("at");
      if (at <= now && at > now - WEEK) keep.put(row);
    }
    return keep;
  }

  private static String safeReason(String reason) {
    switch (reason) {
      case "MEDICAL": case "GOAL": case "UNKNOWN": return "PROTECTED";
      case "STALE": case "DISABLED": case "PERMISSION": case "CHANNEL": case "VERSION":
      case "OLD_EVENT": case "DUPLICATE": case "CLOCK": case "QUIET": case "ASLEEP":
      case "COOLDOWN": case "CAP": case "PAUSED": case "EXPIRED": case "WAIT": case "DUE":
      case "NO_SLOT": case "SAVED": case "SYNCED": case "SYSTEM": case "FAILED":
      case "SNOOZE": case "RESUMED": case "CANCELLED": case "SUBMITTED":
      case "SEEN": case "UNSEEN": return reason;
      default: return "UNKNOWN_STATE";
    }
  }

  static synchronized void record(Context c, String event, String reason, boolean sent) {
    try {
      SharedPreferences p = ReminderReceiver.prefs(c), log = file(c);
      String scope = p.getString("rhythmScope", "");
      if (scope.isEmpty()) return;
      String key = owner(scope);
      boolean same = key.equals(log.getString("owner", ""));
      if (same && !log.getBoolean("enabled", true)) return;
      long now = System.currentTimeMillis();
      JSONArray rows = same ? recent(new JSONArray(log.getString("entries","[]")), now) : new JSONArray();
      if (rows.length() == LIMIT) rows.remove(0);
      rows.put(new JSONObject().put("at",now).put("event",event).put("reason",safeReason(reason))
          .put("sent",sent).put("generation",p.getLong("generation",0)));
      SharedPreferences.Editor edit = log.edit();
      if (!same) edit.clear();
      writeFailed = !edit.putString("owner",key).putString("entries",rows.toString()).commit();
    } catch (RuntimeException | JSONException unavailable) { writeFailed = true; }
  }

  static synchronized JSONObject access(Context c, JSONObject request) throws JSONException {
    SharedPreferences state = ReminderReceiver.prefs(c), log = file(c);
    String scope = request.getString("scope"), op = request.getString("op");
    if (scope.isEmpty() || !scope.equals(state.getString("rhythmScope","")) ||
        request.getLong("generation") != state.getLong("generation",0)) throw new IllegalStateException("资料或代际已变化");
    String key = owner(scope);
    boolean same = key.equals(log.getString("owner",""));
    long revision = same ? log.getLong("revision",0) : 0;
    boolean enabled = !same || log.getBoolean("enabled",true);
    if (!op.equals("read")) {
      String id = request.getString("id");
      if (!id.matches("[A-Za-z0-9_-]{1,100}")) throw new IllegalArgumentException("无效日志命令");
      String signature = new JSONArray().put(op).put(request.getLong("revision")).put(request.getLong("generation")).toString();
      if (same && id.equals(log.getString("lastCommand",""))) {
        if (!signature.equals(log.getString("signature",""))) throw new IllegalArgumentException("日志命令标识重复");
      } else {
        if (request.getLong("revision") != revision) throw new IllegalStateException("日志设置已变化，请重读");
        SharedPreferences.Editor edit = log.edit();
        if (!same) edit.clear();
        switch (op) {
          case "clear": edit.remove("entries"); break;
          case "enable": enabled = true; break;
          case "disable": enabled = false; break;
          default: throw new IllegalArgumentException("未知日志操作");
        }
        if (!edit.putString("owner",key).putBoolean("enabled",enabled).putLong("revision",++revision)
            .putString("lastCommand",id).putString("signature",signature).commit())
          throw new IllegalStateException("日志变更未确认");
        same = true; writeFailed = false;
      }
    }
    JSONArray rows = new JSONArray();
    try {
      JSONArray raw = same ? new JSONArray(log.getString("entries","[]")) : new JSONArray();
      rows = recent(raw, System.currentTimeMillis());
      if (raw.length() != rows.length()) writeFailed = !log.edit().putString("entries",rows.toString()).commit();
    } catch (RuntimeException | JSONException damaged) { writeFailed = true; }
    return new JSONObject().put("rows",rows).put("enabled",enabled).put("revision",revision).put("degraded",writeFailed);
  }
}
