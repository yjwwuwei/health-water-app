package com.yjwwuwei.healthwater;

import java.io.InputStream;
import java.util.Iterator;
import java.util.Scanner;
import org.json.*;
import org.junit.Test;
import static org.junit.Assert.*;

public class RhythmContractTest {
    private static void overlay(JSONObject object, JSONObject changes) throws Exception {
        for (Iterator<String> it = changes.keys(); it.hasNext();) {
            String key = it.next();
            if (key.equals("facts") || key.equals("history")) overlay(object.getJSONObject(key), changes.getJSONObject(key));
            else object.put(key, changes.get(key));
        }
    }
    @Test public void sharedCalendarAndDecisionVectors() throws Exception {
        try (InputStream stream = getClass().getResourceAsStream("/reminder-rhythm.json")) {
            assertNotNull(stream);
            JSONObject fixture = new JSONObject(new Scanner(stream,"UTF-8").useDelimiter("\\A").next());
            JSONArray cases = fixture.getJSONArray("cases");
            for (int i = 0; i < cases.length(); i++) {
                JSONObject item = cases.getJSONObject(i);
                JSONObject input = new JSONObject(fixture.getJSONObject("base").toString());
                overlay(input,item.getJSONObject("override"));
                JSONObject expected = item.getJSONObject("expected"), actual = new RhythmRule(input).decide();
                for (Iterator<String> it = expected.keys(); it.hasNext();) {
                    String key = it.next();
                    assertEquals(item.getString("name") + " " + key, expected.get(key).toString(), actual.get(key).toString());
                }
            }
        }
    }
}
