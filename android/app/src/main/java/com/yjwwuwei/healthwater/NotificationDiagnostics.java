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

  // Serialized with profile changes, notification commands and safety-state transitions.
  static String postTest(Context c, String scope, long generation) {
    synchronized (RhythmAlarms.class) {
      SharedPreferences p = ReminderReceiver.prefs(c);
      if (scope.isEmpty() || !scope.equals(p.getString("rhythmScope", "")) ||
          generation != p.getLong("generation", 0) || p.getBoolean("dirty", false))
        throw new IllegalStateException("资料或代际已变化，请刷新");
      if (!RhythmAlarms.permission(c)) return "permission";
      if (!ReminderReceiver.allowed(c)) return "blocked";
      long now = System.currentTimeMillis(), elapsed = SystemClock.elapsedRealtime();
      int boot = Settings.Global.getInt(c.getContentResolver(), Settings.Global.BOOT_COUNT, -1);
      if (p.contains("testWall") && (boot >= 0 && p.getInt("testBoot", -2) == boot
          ? elapsed - p.getLong("testElapsed", elapsed) : now - p.getLong("testWall", now)) < TEST_COOLDOWN)
        return "cooldown";
      ensureProductionChannel(c);
      if (!ReminderReceiver.allowed(c)) return "blocked";
      RhythmAlarms.commit(p.edit().putLong("testWall", now).putLong("testElapsed", elapsed).putInt("testBoot", boot));
      c.getSystemService(NotificationManager.class).notify(TEST_ID,
          new NotificationCompat.Builder(c, ReminderReceiver.CHANNEL)
              .setSmallIcon(R.drawable.ic_water_notification).setContentTitle("提醒通道测试")
              .setContentText("这是一条由你主动发送的测试通知。").setAutoCancel(true).build());
      return "submitted";
    }
  }
}
