package com.yjwwuwei.healthwater;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "WaterFiles")
public class WaterFilesPlugin extends Plugin {
    @PluginMethod public void save(PluginCall call) {
        String mime = call.getString("mime", "application/json");
        String name = call.getString("name", "water-backup.json");
        boolean json = "application/json".equals(mime) && name.endsWith(".json");
        boolean csv = "text/csv".equals(mime) && name.endsWith(".csv");
        if ((!json && !csv) || name.contains("/") || name.contains("\\") || name.length() > 160) {
            call.reject("文件名或类型无效");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(mime).putExtra(Intent.EXTRA_TITLE, name);
        try {
            startActivityForResult(call, intent, "fileSaved");
        } catch (ActivityNotFoundException | SecurityException error) {
            call.reject("无法打开系统文件保存器", error);
        }
    }
    @ActivityCallback private void fileSaved(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject response = new JSObject();
        if (result.getResultCode() == Activity.RESULT_CANCELED) {
            response.put("saved", false);
            call.resolve(response);
            return;
        }
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("系统未返回保存位置");
            return;
        }
        Uri uri = result.getData().getData();
        if (uri == null) { call.reject("未获得备份文件位置"); return; }
        try (OutputStream output = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            if (output == null) { call.reject("无法写入备份文件"); return; }
            output.write(call.getString("contents", "").getBytes(StandardCharsets.UTF_8));
            output.flush();
        } catch (Exception error) {
            call.reject("文件写入失败，应用内数据仍保留", error);
            return;
        }
        response.put("saved", true);
        call.resolve(response);
    }
}
