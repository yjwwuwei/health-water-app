package com.yjwwuwei.healthwater;

import static org.junit.Assert.*;
import org.junit.Test;

public class ControlClockTest {
  @Test public void durationUsesElapsedInSameBootAndBoundedWallFallbackAfterReboot() {
    assertEquals(61000, ReminderControls.effectiveUntil(70000, 120000, 4, 1000, 60000, 4));
    assertEquals(1000, ReminderControls.effectiveUntil(70000, 120000, 4, 1000, 130000, 4));
    assertEquals(70000, ReminderControls.effectiveUntil(70000, 120000, 4, 5000, 1000, 5));
    assertEquals(3605000, ReminderControls.effectiveUntil(9999999, 120000, 4, 5000, 1000, 5));
  }
}
