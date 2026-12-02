package com.yjwwuwei.healthwater;

import android.Manifest;
import android.os.Build;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.time.LocalTime;

@CapacitorPlugin(name = "WaterReminders", permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) })
public class WaterRemindersPlugin extends Plugin {
    private volatile boolean waitingForSettings;
    @Override protected void handleOnResume() {
        super.handleOnResume();
        if (waitingForSettings) {
            waitingForSettings = false;
            notifyListeners("settingsReturned", new JSObject());
        }
    }
    @Override @PluginMethod public void requestPermissions(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33) { permissionResult(call); return; }
        try { RhythmAlarms.commit(ReminderReceiver.prefs(getContext()).edit().putBoolean("askedNotifications", true)); }
        catch (RuntimeException error) { call.reject("授权状态未能保存", error); return; }
        requestPermissionForAlias("notifications", call, "permissionResult");
    }
    @PermissionCallback private void permissionResult(PluginCall call) {
        JSObject result = new JSObject(); result.put("notifications", runtimeGranted() ? "granted" : "denied"); call.resolve(result);
    }
    private boolean runtimeGranted() {
        return Build.VERSION.SDK_INT < 33 || getContext().checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == android.content.pm.PackageManager.PERMISSION_GRANTED;
    }
    @PluginMethod public void invalidate(PluginCall call) {
        try { RhythmAlarms.invalidate(getContext()); call.resolve(); }
        catch (Exception e) { call.reject("未能暂停旧的执行摘要", e); }
    }
    @PluginMethod public void applyRhythm(PluginCall call) {
        try {
            RhythmAlarms.apply(getContext(),call.getObject("config"),call.getObject("facts"),
                call.getData().getLong("fence"),call.getString("profile","guest"),call.getString("goalMetDay",""));
            status(call);
        } catch (Exception e) { call.reject("系统提醒作息尚未确认",e); }
    }
    @PluginMethod public void configure(PluginCall call) {
        synchronized (RhythmAlarms.class) { configureLocked(call); }
    }
    private void configureLocked(PluginCall call) {
        try {
            if (RhythmAlarms.managed(getContext())) {
                if (call.getBoolean("enabled",false)) { call.reject("请通过新版作息协调系统提醒"); return; }
                RhythmAlarms.off(getContext()); status(call); return;
            }
            LocalTime start = LocalTime.parse(call.getString("start", "09:00")); LocalTime end = LocalTime.parse(call.getString("end", "21:00"));
            int interval = call.getInt("intervalMinutes", 90);
            if (!start.isBefore(end) || (interval != 30 && interval != 60 && interval != 90 && interval != 120)) { call.reject("提醒时段或间隔无效"); return; }
            SharedPreferences p = ReminderReceiver.prefs(getContext()); String profile = call.getString("profile", "guest");
            SharedPreferences.Editor editor = p.edit().putBoolean("enabled", call.getBoolean("enabled", false)).putInt("start", start.getHour() * 60 + start.getMinute()).putInt("end", end.getHour() * 60 + end.getMinute()).putInt("interval", interval).putString("profile", profile).putString("goalMetDay", call.getString("goalMetDay", ""));
            if (!profile.equals(p.getString("profile", "guest"))) editor.remove("snoozeAt");
            if (!editor.commit()) { call.reject("提醒设置未能保存，请重试"); return; }
            ReminderReceiver.schedule(getContext()); status(call);
        } catch (Exception error) { call.reject("无法配置提醒", error); }
    }
    @PluginMethod public void journal(PluginCall call) {
        synchronized (RhythmAlarms.class) {
            try { call.resolve(new JSObject(ReminderJournal.access(getContext(), call.getData()).toString())); }
            catch (Exception error) { call.reject("本机解释日志未确认", error); }
        }
    }
    @PluginMethod public void control(PluginCall call) {
        try {
            long revision = ReminderControls.execute(getContext(), call.getData());
            JSObject result = new JSObject(); result.put("revision", revision); call.resolve(result);
        } catch (Exception error) { call.reject("控制未确认，请刷新。" + error.getMessage(), error); }
    }
    @PluginMethod public void openSettings(PluginCall call) {
        try { waitingForSettings = true; NotificationDiagnostics.open(getContext(), call.getString("target", "")); call.resolve(); }
        catch (RuntimeException error) { waitingForSettings = false; call.reject("此设备无法打开该系统设置", error); }
    }
    @PluginMethod public void testFeedback(PluginCall call) {
        try { NotificationDiagnostics.feedback(getContext(),call.getData()); call.resolve(); }
        catch (Exception error) { call.reject("本机反馈未确认",error); }
    }
    @PluginMethod public void testNotification(PluginCall call) {
        try {
            String receipt = NotificationDiagnostics.postTest(getContext(), call.getData());
            JSObject result = new JSObject(); result.put("receipt", receipt); call.resolve(result);
        } catch (Exception error) { call.reject("测试提交未确认，请刷新状态", error); }
    }
    @PluginMethod public void status(PluginCall call) {
        synchronized (RhythmAlarms.class) {
            try { readStatus(call); }
            catch (Exception error) { call.reject("原生状态未知，请重试", error); }
        }
    }
    private void readStatus(PluginCall call) {
        SharedPreferences p = ReminderReceiver.prefs(getContext()); JSObject result = new JSObject();
        result.put("diagnostics", NotificationDiagnostics.read(getContext()));
        result.put("runtimeGranted", runtimeGranted());
        try {
            org.json.JSONObject days = new org.json.JSONObject(p.getString("rhythmFacts","{}")).optJSONObject("days");
            result.put("fresh", !p.getBoolean("dirty",false) && days != null && days.has(java.time.LocalDate.now().toString()));
        } catch (org.json.JSONException damaged) { result.put("fresh", false); }
        result.put("fence",p.getLong("fence",0)); result.put("dirty",p.getBoolean("dirty",false));
        result.put("generation",p.getLong("generation",0)); result.put("reason",p.getString("reason",""));
        result.put("scope",p.getString("rhythmScope",""));
        try { result.put("history",RhythmAlarms.history(getContext())); result.put("control",ReminderControls.projection(getContext())); }
        catch (Exception error) { call.reject("无法读取原生执行历史",error); return; }
        result.put("pendingAlarm", RhythmAlarms.managed(getContext()) ? RhythmAlarms.armed(getContext()) : ReminderReceiver.alarmIntent(getContext(), android.app.PendingIntent.FLAG_NO_CREATE) != null);
        JSObject config = new JSObject();
        config.put("enabled", p.getBoolean("enabled", false));
        config.put("start", LocalTime.ofSecondOfDay(60L * p.getInt("start", 540)).toString());
        config.put("end", LocalTime.ofSecondOfDay(60L * p.getInt("end", 1260)).toString());
        config.put("intervalMinutes", p.getInt("interval", 90));
        if (p.contains("rhythmConfig")) {
            try { config = new JSObject(p.getString("rhythmConfig","{}")); }
            catch (Exception error) { call.reject("原生作息配置无法读取",error); return; }
        }
        result.put("config", config);
        result.put("profile", p.getString("profile", "guest"));
        result.put("goalMetDay", p.getString("goalMetDay", ""));
        result.put("permission", ReminderReceiver.allowed(getContext()) ? "granted" : "denied"); result.put("enabled", p.getBoolean("enabled", false)); result.put("nextAt", p.getLong("nextAt", 0)); call.resolve(result);
    }
}
