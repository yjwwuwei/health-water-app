package com.yjwwuwei.healthwater;

import static org.junit.Assert.*;
import org.junit.Test;

public class ControlClockTest {
  @Test public void journalRingDropsOldAndFutureRecords() throws Exception {
    long now = ReminderJournal.WEEK + 1000;
    org.json.JSONArray entries = new org.json.JSONArray();
    for (int i = 0; i < 250; i++) entries.put(new org.json.JSONObject().put("at", now - 500 + i));
    assertEquals(200, ReminderJournal.recent(entries, now).length());
    entries = new org.json.JSONArray().put(new org.json.JSONObject().put("at", now - ReminderJournal.WEEK))
        .put(new org.json.JSONObject().put("at", now - ReminderJournal.WEEK + 1))
        .put(new org.json.JSONObject().put("at", now + 1));
    assertEquals(1, ReminderJournal.recent(entries, now).length());
  }

  @Test public void durationUsesElapsedInSameBootAndBoundedWallFallbackAfterReboot() {
    assertEquals(61000, ReminderControls.effectiveUntil(70000, 120000, 4, 1000, 60000, 4));
    assertEquals(1000, ReminderControls.effectiveUntil(70000, 120000, 4, 1000, 130000, 4));
    assertEquals(70000, ReminderControls.effectiveUntil(70000, 120000, 4, 5000, 1000, 5));
    assertEquals(3605000, ReminderControls.effectiveUntil(9999999, 120000, 4, 5000, 1000, 5));
  }
}
