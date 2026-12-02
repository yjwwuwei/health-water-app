package com.yjwwuwei.healthwater;

import static org.junit.Assert.*;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.SystemClock;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.time.*;
import org.json.*;
import org.junit.*;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class RhythmReceiverTest {
  private Context context;
  private SharedPreferences prefs;
  private JSONObject config, facts;

  @Before
  public void setup() throws Exception {
    context = InstrumentationRegistry.getInstrumentation().getTargetContext();
    assertEquals("com.yjwwuwei.healthwater.dev", context.getPackageName());
    InstrumentationRegistry.getInstrumentation()
        .getUiAutomation()
        .grantRuntimePermission(context.getPackageName(), Manifest.permission.POST_NOTIFICATIONS);
    prefs = ReminderReceiver.prefs(context);
    prefs.edit().clear().commit();
    JSONArray all = new JSONArray("[1,2,3,4,5,6,7]");
    JSONArray awake =
        new JSONArray()
            .put(new JSONObject().put("days", all).put("start", "00:00").put("end", "12:00"))
            .put(new JSONObject().put("days", all).put("start", "12:00").put("end", "00:00"));
    config =
        new JSONObject()
            .put("enabled", true)
            .put("intervalMinutes", 30)
            .put("start", "09:00")
            .put("end", "21:00")
            .put("revision", 1)
            .put(
                "rhythm",
                new JSONObject()
                    .put("version", 1)
                    .put("awake", awake)
                    .put("quiet", new JSONArray()));
    JSONObject days = new JSONObject();
    for (int d = 0; d < 7; d++) days.put(LocalDate.now().plusDays(d).toString(), "open");
    facts =
        new JSONObject()
            .put("revision", 1)
            .put("scope", "synthetic/guest/1")
            .put("hold", false)
            .put("lastRecordAt", 0)
            .put("days", days);
    apply();
  }

  @Test public void testNotificationUsesProductionChannelWithoutChangingExecution() throws Exception {
    NotificationManager manager = context.getSystemService(NotificationManager.class);
    manager.cancel(NotificationDiagnostics.TEST_ID);
    config.put("enabled", false); facts.put("hold", true); apply();
    prefs.edit().putLong("pausedUntil", System.currentTimeMillis() + 3600000)
        .putInt("count", 4).putLong("snoozeAt", 123).commit();
    String history = RhythmAlarms.history(context).toString();
    NotificationDiagnostics.read(context);
    assertFalse(prefs.contains("askedNotifications"));
    try {
      JSONObject testCommand = command("first-test","test");
      assertEquals("submitted", NotificationDiagnostics.postTest(context, testCommand));
      assertEquals("submitted", NotificationDiagnostics.postTest(context, testCommand));
      long deadline = SystemClock.elapsedRealtime() + 5000;
      while (!"visible".equals(NotificationDiagnostics.active(context, NotificationDiagnostics.TEST_ID))
          && SystemClock.elapsedRealtime() < deadline) SystemClock.sleep(50);
      assertEquals("visible", NotificationDiagnostics.active(context, NotificationDiagnostics.TEST_ID));
      android.service.notification.StatusBarNotification test = java.util.Arrays.stream(manager.getActiveNotifications())
          .filter(n -> n.getId() == NotificationDiagnostics.TEST_ID).findFirst().get();
      assertEquals(ReminderReceiver.CHANNEL, test.getNotification().getChannelId());
      assertEquals("提醒通道测试", test.getNotification().extras.getString(Notification.EXTRA_TITLE));
      assertEquals("cooldown", NotificationDiagnostics.postTest(context, command("second-test","test")));
      assertEquals(history, RhythmAlarms.history(context).toString());
      assertFalse(prefs.getBoolean("enabled", true)); assertFalse(RhythmAlarms.armed(context));
    } finally { manager.cancel(NotificationDiagnostics.TEST_ID); }
  }

  @Test public void wallTimePreviewAcceptsAliasesAndRejectsDistinctLocalZones() {
    assertEquals(ReminderControls.canonicalZone(ZoneId.of("UTC")),
        ReminderControls.canonicalZone(ZoneId.of("Etc/UTC")));
    assertEquals(ReminderControls.canonicalZone(ZoneId.of("GMT")),
        ReminderControls.canonicalZone(ZoneId.of("UTC")));
    assertEquals(ReminderControls.canonicalZone(ZoneId.of("US/Eastern")),
        ReminderControls.canonicalZone(ZoneId.of("America/New_York")));
    assertNotEquals(ReminderControls.canonicalZone(ZoneId.of("America/New_York")),
        ReminderControls.canonicalZone(ZoneId.of("America/Lima")));
  }

  private void apply() throws Exception {
    RhythmAlarms.apply(context, config, facts, prefs.getLong("fence", 0), "guest", "");
  }

  private JSONObject command(String id, String kind) throws JSONException {
    return new JSONObject().put("id", id).put("scope", facts.getString("scope")).put("kind", kind)
        .put("generation", prefs.getLong("generation", 0)).put("revision", prefs.getLong("controlRevision", 0));
  }

  @Test public void appAndNotificationShareControlRevisionAndPauseSurvivesReplan() throws Exception {
    String event = prefs.getString("nextId", "");
    prefs.edit().putString("shownId", event).commit();
    JSONObject old = ReminderControls.snoozeFromNotification(prefs, event);
    JSONObject pause = command("one", "hour").put("zone", ZoneId.systemDefault().getId());
    long revision = ReminderControls.execute(context, pause);
    long end = prefs.getLong("pausedUntil", 0);
    assertTrue(end > System.currentTimeMillis());
    assertEquals(revision, ReminderControls.execute(context, pause));
    try { ReminderControls.execute(context, new JSONObject(pause.toString()).put("kind","resume")); fail(); }
    catch (IllegalArgumentException expected) {}
    try { ReminderControls.execute(context, old); fail(); } catch (IllegalStateException expected) {}
    new ReminderReceiver().onReceive(context, fire(event));
    new ReminderReceiver().onReceive(context, new Intent(Intent.ACTION_TIMEZONE_CHANGED));
    assertTrue(prefs.getLong("nextAt", 0) >= end - 1000);
    assertEquals(0, prefs.getInt("count", 0)); assertEquals(0, prefs.getLong("snoozeAt", 0));
    ReminderControls.execute(context, command("two", "resume"));
    String next = prefs.getString("nextId", "");
    JSONObject snooze = command("three", "snooze").put("event", next);
    long result = ReminderControls.execute(context, snooze);
    long at = prefs.getLong("snoozeAt", 0);
    assertTrue(at > System.currentTimeMillis()); assertEquals(result, ReminderControls.execute(context, snooze));
    assertEquals(at, prefs.getLong("snoozeAt", 0));
    ReminderControls.execute(context, command("four", "cancelSnooze"));
    ReminderControls.execute(context, command("five", "hour").put("zone", ZoneId.systemDefault().getId()));
    facts.put("hold", true); config.put("enabled", false); apply();
    ReminderControls.execute(context, command("six", "resume"));
    assertFalse(prefs.getBoolean("enabled", true)); assertFalse(RhythmAlarms.armed(context));
  }

  @Test public void journalClearAndFailureCannotEraseLimitsOrCommandReceipts() throws Exception {
    JSONObject pause = command("persistent-pause","hour").put("zone",ZoneId.systemDefault().getId());
    long result = ReminderControls.execute(context, pause);
    prefs.edit().putInt("count",4).putString("countDay",LocalDate.now().toString()).putString("lastId","synthetic-event").commit();
    java.util.Map<String,?> safety = prefs.getAll();
    JSONObject request = command("clear-log","log").put("op","read");
    long logRevision = ReminderJournal.access(context,request).getLong("revision");
    request.put("op","clear").put("revision",logRevision);
    assertEquals(0,ReminderJournal.access(context,request).getJSONArray("rows").length());
    assertEquals(safety,prefs.getAll());
    assertEquals(result,ReminderControls.execute(context,pause));
    JSONObject disabled = command("disable-log","log").put("op","disable").put("revision",logRevision+1);
    ReminderJournal.access(context,disabled);
    ReminderJournal.record(context,"fault","FAILED",false);
    request.put("op","read");
    assertEquals(0,ReminderJournal.access(context,request).getJSONArray("rows").length());
    assertEquals(safety,prefs.getAll());
    ReminderJournal.access(context,command("enable-log","log").put("op","enable").put("revision",logRevision+2));
    context.getSharedPreferences("water-reminder-explanations-v1",Context.MODE_PRIVATE)
        .edit().putString("entries","broken").commit();
    ReminderControls.execute(context,command("still-works","resume"));
    assertTrue(ReminderJournal.access(context,request).getBoolean("degraded"));
    assertEquals(4,prefs.getInt("count",0)); assertEquals("synthetic-event",prefs.getString("lastId",""));
    ReminderJournal.access(context,command("repair-log","log").put("op","clear").put("revision",logRevision+3));
  }

  private PendingIntent postDueAction() throws Exception {
    long due = System.currentTimeMillis() - 1;
    prefs.edit().putLong("snoozeAt", due).commit();
    injectRememberedCallback(due);
    long deadline = SystemClock.elapsedRealtime() + 5000;
    while (!"visible".equals(NotificationDiagnostics.active(context,30)) && SystemClock.elapsedRealtime()<deadline)
      SystemClock.sleep(30);
    return java.util.Arrays.stream(notifications().getActiveNotifications()).filter(n -> n.getId()==30)
        .findFirst().get().getNotification().actions[1].actionIntent;
  }

  @Test public void subsequentRealSnoozeActionsRemainUsableButAHandedOffActionCannotUndoPause() throws Exception {
    for (int i = 1; i <= 2; i++) {
      PendingIntent action = postDueAction();
      long before = System.currentTimeMillis();
      action.send();
      long deadline = SystemClock.elapsedRealtime() + 5000;
      while (prefs.getLong("snoozeAt",0) < before && SystemClock.elapsedRealtime()<deadline) SystemClock.sleep(30);
      long target = prefs.getLong("snoozeAt", 0);
      assertTrue(target >= before + 15 * 60000L);
      try { action.send(); } catch (PendingIntent.CanceledException expected) {}
      InstrumentationRegistry.getInstrumentation().waitForIdleSync();
      assertEquals(target,prefs.getLong("snoozeAt",0)); assertEquals(i,prefs.getInt("count",0));
      ReminderControls.execute(context,command("cancel-"+i,"cancelSnooze"));
    }
    PendingIntent late = postDueAction();
    ReminderControls.execute(context, command("replace","hour").put("zone",ZoneId.systemDefault().getId()));
    try { late.send(); } catch (PendingIntent.CanceledException expected) {}
    InstrumentationRegistry.getInstrumentation().waitForIdleSync();
    assertEquals(0,prefs.getLong("snoozeAt",0)); assertTrue(prefs.getLong("pausedUntil",0)>System.currentTimeMillis());
  }

  private Intent fire(String id) {
    return new Intent(ReminderReceiver.FIRE)
        .setData(
            new Uri.Builder().scheme("water-rhythm").authority("event").appendPath(id).build());
  }

  private NotificationManager notifications() {
    return context.getSystemService(NotificationManager.class);
  }

  @After
  public void finish() throws Exception {
    RhythmAlarms.off(context);
    prefs.edit().clear().commit();
  }

  @Test
  public void pendingSnapshotAndGenerationRejectOldDelivery() throws Exception {
    assertTrue(RhythmAlarms.armed(context));
    String old = prefs.getString("nextId", "");
    RhythmAlarms.invalidate(context);
    assertFalse(RhythmAlarms.armed(context));
    try {
      RhythmAlarms.apply(context, config, facts, 0, "guest", "");
      fail("accepted stale fence");
    } catch (IllegalStateException expected) {
      assertTrue(prefs.getBoolean("dirty", false));
    }
    config.put("revision", 2);
    apply();
    String next = prefs.getString("nextId", "");
    assertNotEquals(old, next);
    new ReminderReceiver().onReceive(context, fire(old));
    assertEquals(next, prefs.getString("nextId", ""));
    assertEquals(0, notifications().getActiveNotifications().length);
    config.getJSONObject("rhythm").put("version", 99);
    apply();
    assertFalse(RhythmAlarms.armed(context));
    assertEquals("VERSION", prefs.getString("reason", ""));
  }

  @Test
  public void receiverDropsQuietAndExpiredCallbacksWithoutUpdatingSendHistory() throws Exception {
    JSONObject rhythm = config.getJSONObject("rhythm");
    rhythm.put("quiet", rhythm.getJSONArray("awake"));
    apply();
    assertFalse(RhythmAlarms.armed(context));
    injectRememberedCallback(System.currentTimeMillis() - 1000);
    assertEquals("NO_SLOT", prefs.getString("reason", ""));
    assertFalse(RhythmAlarms.armed(context));
    rhythm.put("quiet", new JSONArray());
    apply();
    injectRememberedCallback(System.currentTimeMillis() - 11 * 60000L);
    assertTrue(RhythmAlarms.armed(context));
    assertTrue(prefs.getLong("nextAt", 0) > System.currentTimeMillis());
    assertEquals(0, prefs.getInt("count", 0));
    assertEquals(0, prefs.getLong("lastSentAt", 0));
    assertEquals(0, notifications().getActiveNotifications().length);
    long lastSend = System.currentTimeMillis() + 3600000L;
    prefs.edit().putLong("lastSentAt", lastSend).commit();
    new ReminderReceiver().onReceive(context, new Intent(Intent.ACTION_TIME_CHANGED));
    assertEquals("CLOCK", prefs.getString("reason", ""));
    assertTrue(prefs.getLong("nextAt", 0) > lastSend);
    assertTrue(RhythmAlarms.armed(context));
  }

  // Model the already handed-off alarm. The receiver must consult its current snapshot.
  private void injectRememberedCallback(long at) throws Exception {
    String id =
        facts.getString("scope")
            + "|"
            + prefs.getLong("generation", 0)
            + "|"
            + ZoneId.systemDefault().getId()
            + "|"
            + at;
    prefs.edit().putString("nextId", id).putLong("nextAt", at).commit();
    new ReminderReceiver().onReceive(context, fire(id));
  }

  @Test
  public void actualNotificationActionIsInvalidAfterSaveAndRepeatIsSilent() throws Exception {
    // Inject a due snooze callback into the real receiver; this is not an OS delivery timing
    // measurement.
    long due = System.currentTimeMillis() + 2500;
    prefs.edit().putLong("snoozeAt", due).commit();
    RhythmAlarms.schedule(context);
    assertEquals(due, prefs.getLong("nextAt", 0));
    String id = prefs.getString("nextId", "");
    SystemClock.sleep(Math.max(0, due - System.currentTimeMillis()) + 30);
    ReminderReceiver receiver = new ReminderReceiver();
    receiver.onReceive(context, fire(id));
    receiver.onReceive(context, fire(id));
    assertEquals(1, prefs.getInt("count", 0));
    assertEquals(id, prefs.getString("lastId", ""));
    long limit = SystemClock.elapsedRealtime() + 5000;
    while (notifications().getActiveNotifications().length == 0
        && SystemClock.elapsedRealtime() < limit) SystemClock.sleep(50);
    assertEquals(1, notifications().getActiveNotifications().length);
    PendingIntent oldAction =
        notifications().getActiveNotifications()[0].getNotification().actions[1].actionIntent;
    config.put("revision", 2);
    apply();
    try {
      oldAction.send();
    } catch (PendingIntent.CanceledException expected) {
      /* OS canceled the old token. */
    }
    InstrumentationRegistry.getInstrumentation().waitForIdleSync();
    assertEquals(0, prefs.getLong("snoozeAt", 0));
    facts.put("hold", true);
    config.put("enabled", false);
    apply();
    receiver.onReceive(context, new Intent(Intent.ACTION_BOOT_COMPLETED));
    assertFalse(RhythmAlarms.armed(context));
    assertEquals(0, prefs.getLong("nextAt", -1));
  }
}
