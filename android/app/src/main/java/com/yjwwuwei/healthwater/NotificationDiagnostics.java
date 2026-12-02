package com.yjwwuwei.healthwater;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;
import android.service.notification.StatusBarNotification;
import androidx.core.app.NotificationCompat;
import com.getcapacitor.JSObject;
import org.json.*;

/** Only the explicit test and production posting paths may create the production channel. */
final class NotificationDiagnostics {
  static final int TEST_ID = 34;
  static final long TEST_COOLDOWN = 60_000L;

  private NotificationDiagnostics() {}

  static String channel(Context c) {
    if (Build.VERSION.SDK_INT < 26) return "not-required";
    NotificationChannel ch = c.getSystemService(NotificationManager.class)
        .getNotificationChannel(ReminderReceiver.CHANNEL);
    if (ch == null) return "missing";
    return ch.getImportance() == NotificationManager.IMPORTANCE_NONE ? "blocked" : "enabled";
  }

  static String active(Context c, int id) {
    try {
      for (StatusBarNotification item : c.getSystemService(NotificationManager.class).getActiveNotifications())
        if (item.getId() == id && item.getTag() == null) return "visible";
      return "absent";
    } catch (RuntimeException unavailable) { return "unknown"; }
  }

  static JSObject read(Context c) {
    JSObject result = new JSObject();
    SharedPreferences p = ReminderReceiver.prefs(c);
    result.put("checkedAt", System.currentTimeMillis());
    result.put("runtime", Build.VERSION.SDK_INT < 33 ? "not-required" : RhythmAlarms.permission(c)
        ? "granted" : p.getBoolean("askedNotifications", false) ? "denied" : "ungranted");
    try {
      result.put("appSwitch", c.getSystemService(NotificationManager.class).areNotificationsEnabled()
          ? "enabled" : "blocked");
    } catch (RuntimeException error) { result.put("appSwitch", "unknown"); }
    try { result.put("channel", channel(c)); }
    catch (RuntimeException error) { result.put("channel", "unknown"); }
    result.put("ordinary", active(c, 30));
    result.put("test", active(c, TEST_ID));
    return result;
  }

  static void ensureProductionChannel(Context c) {
    if (Build.VERSION.SDK_INT >= 26 && "missing".equals(channel(c)))
      c.getSystemService(NotificationManager.class).createNotificationChannel(
          new NotificationChannel(ReminderReceiver.CHANNEL, "饮水提醒", NotificationManager.IMPORTANCE_DEFAULT));
  }

  static void open(Context c, String target) {
    Intent intent;
    if ("channel".equals(target)) {
      String state = channel(c);
      if (!"enabled".equals(state) && !"blocked".equals(state))
        throw new IllegalStateException("当前没有可打开的渠道设置");
      intent = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
          .putExtra(Settings.EXTRA_CHANNEL_ID, ReminderReceiver.CHANNEL);
    } else if ("app".equals(target)) {
      intent = Build.VERSION.SDK_INT >= 26 ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
          : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
              android.net.Uri.fromParts("package", c.getPackageName(), null));
    } else throw new IllegalArgumentException("未知设置入口");
    intent.putExtra(Settings.EXTRA_APP_PACKAGE, c.getPackageName()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    c.startActivity(intent);
  }

  static void feedback(Context c, JSONObject command) throws JSONException {
    synchronized (RhythmAlarms.class) {
      SharedPreferences p = ReminderReceiver.prefs(c);
      String value = command.getString("value");
      if (!p.getString("rhythmScope","").equals(command.getString("scope")) ||
          p.getLong("generation",0) != command.getLong("generation") ||
          p.getLong("controlRevision",0) != command.getLong("revision") ||
          !command.getString("testId").equals(p.getString("lastTestId","")) ||
          !(value.equals("SEEN") || value.equals("UNSEEN"))) throw new IllegalArgumentException("反馈已失效");
      if (p.contains("testFeedback")) {
        if (!value.equals(p.getString("testFeedback",""))) throw new IllegalArgumentException("反馈已记录");
        return;
      }
      RhythmAlarms.commit(p.edit().putString("testFeedback",value));
      ReminderJournal.record(c, "feedback", value, false);
    }
  }

  // Serialized with profile changes, notification commands and safety-state transitions.
  static String postTest(Context c, JSONObject command) throws JSONException {
    synchronized (RhythmAlarms.class) {
      SharedPreferences p = ReminderReceiver.prefs(c);
      String id = command.getString("id"), scope = command.getString("scope");
      long generation = command.getLong("generation"), revision = command.getLong("revision");
      if (!id.matches("[A-Za-z0-9_-]{1,100}")) throw new IllegalArgumentException("测试标识无效");
      if (scope.isEmpty() || !scope.equals(p.getString("rhythmScope", "")) ||
          generation != p.getLong("generation", 0) || p.getBoolean("dirty", false))
        throw new IllegalStateException("资料或代际已变化，请刷新");
      JSONArray receipts = new JSONArray(p.getString("controlReceipts", "[]"));
      String signature = new JSONArray().put("test").put(generation).put(revision).toString();
      for (int i = 0; i < receipts.length(); i++) {
        JSONObject old = receipts.getJSONObject(i);
        if (!id.equals(old.getString("id"))) continue;
        if (!signature.equals(old.getString("signature"))) throw new IllegalArgumentException("测试标识内容冲突");
        return old.getString("result");
      }
      if (revision != p.getLong("controlRevision", 0)) throw new IllegalStateException("控制已变化，请刷新");
      String result = !RhythmAlarms.permission(c) ? "permission" : !ReminderReceiver.allowed(c) ? "blocked" : "unknown";
      long now = System.currentTimeMillis(), elapsed = SystemClock.elapsedRealtime();
      int boot = Settings.Global.getInt(c.getContentResolver(), Settings.Global.BOOT_COUNT, -1);
      if (result.equals("unknown") && p.contains("testWall") && (boot >= 0 && p.getInt("testBoot", -2) == boot
          ? elapsed - p.getLong("testElapsed", elapsed) : now - p.getLong("testWall", now)) < TEST_COOLDOWN)
        result = "cooldown";
      while (receipts.length() >= 32) receipts.remove(0);
      JSONObject item = new JSONObject().put("id", id).put("signature", signature).put("result", result);
      receipts.put(item);
      SharedPreferences.Editor reserve = p.edit();
      if ("unknown".equals(result)) reserve.putLong("testWall", now).putLong("testElapsed", elapsed).putInt("testBoot", boot);
      RhythmAlarms.commit(reserve.putString("controlReceipts", receipts.toString()));
      if (!"unknown".equals(result)) {
        ReminderJournal.record(c, "test", result.equals("permission") ? "PERMISSION" :
            result.equals("blocked") ? "CHANNEL" : "COOLDOWN", false);
        return result;
      }
      ensureProductionChannel(c);
      if (!ReminderReceiver.allowed(c)) {
        item.put("result","blocked");
        RhythmAlarms.commit(p.edit().putString("controlReceipts",receipts.toString()));
        ReminderJournal.record(c, "test", "CHANNEL", false);
        return "blocked";
      }
      c.getSystemService(NotificationManager.class).notify(TEST_ID,
          new NotificationCompat.Builder(c, ReminderReceiver.CHANNEL)
              .setSmallIcon(R.drawable.ic_water_notification).setContentTitle("提醒通道测试")
              .setContentText("这是一条由你主动发送的测试通知。").setAutoCancel(true).build());
      item.put("result","submitted");
      RhythmAlarms.commit(p.edit().putString("controlReceipts",receipts.toString()).putString("lastTestId",id)
          .remove("testFeedback"));
      ReminderJournal.record(c, "test", "SUBMITTED", true);
      return "submitted";
    }
  }
}
