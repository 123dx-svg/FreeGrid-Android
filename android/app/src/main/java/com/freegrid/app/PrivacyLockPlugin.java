package com.freegrid.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "PrivacyLock")
public class PrivacyLockPlugin extends Plugin {
    @PluginMethod public void ready(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        activity.runOnUiThread(() -> activity.gate.whenUnlocked(() ->
            call.resolve(new JSObject().put("enabled", PrivacyGate.enabled(activity)))));
    }

    @PluginMethod public void configure(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        Boolean value = call.getBoolean("enabled");
        if (value == null) {
            call.reject("未指定应用锁状态");
            return;
        }
        activity.runOnUiThread(() -> activity.gate.setEnabled(value, (enabled, error) -> {
            if (error != null) call.reject(error);
            else call.resolve(new JSObject().put("enabled", enabled));
        }));
    }
}
